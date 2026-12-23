/**
 * Academic bookings: any facility for one period on one date (docs/DECISIONS.md), and who uses what on a date.
 * Events are in requests.js, weekly classes in timetable.js.
 */
const Facility = require('../models/Facility');
const FacilityRequest = require('../models/FacilityRequest');
const Reservation = require('../models/Reservation');
const User = require('../models/User');
const AppError = require('../lib/AppError');
const time = require('../lib/campusTime');
const { facilityLock } = require('../lib/lock');
const { KINDS } = require('../constants/facilityTypes');
const { PERIOD_TIMES, timesOverlap } = require('../constants/periods');
const { ROLES } = require('../constants/roles');
const { classFromKey, classLabeller } = require('./classes');
const { getType, listTypes } = require('./facilityTypes');
const { recordHistory } = require('./history');
const { pendingOn, rejectBlocked } = require('./pending');
const { namesOf } = require('./people');
const schedule = require('./schedule');
const { checkCourse, checkCourseAndFaculty, choiceLists, describeEntries, mayFree } = require('./timetable');

/** How many days ahead each role may book or request (Q4). Today counts as day 0. */
const BOOKING_WINDOW_DAYS = { [ROLES.STUDENT_REP]: 6, [ROLES.ADMIN]: Infinity };
const DEFAULT_WINDOW_DAYS = 60;
/** Bookings close this many minutes before the start. Freeing stays possible until the start. */
const BOOKING_CUTOFF_MINUTES = 5;

function windowDays(role) {
  return BOOKING_WINDOW_DAYS[role] ?? DEFAULT_WINDOW_DAYS;
}

/**
 * Bookings and requests close shortly before the start (Q4b) and are limited to the role's window (Q4).
 * startTime is the period's or event's start time on `date`.
 */
function assertBookable(role, date, startTime, now = new Date()) {
  if (time.daysFromToday(date, now) < 0) throw AppError.badRequest('This date is in the past');
  const minutesLeft = time.minutesUntil(date, startTime, now);
  if (minutesLeft < BOOKING_CUTOFF_MINUTES) {
    // The server's time is part of the message, so a server clock that is wrong is easy to recognise.
    throw AppError.badRequest(
      `${minutesLeft <= 0 ? `The ${startTime} slot has already started` : `Bookings close ${BOOKING_CUTOFF_MINUTES} minutes before the start (${startTime})`}. The server's time is ${time.clockTime(now)}.`,
    );
  }
  const limit = windowDays(role);
  if (time.daysFromToday(date, now) > limit) {
    throw AppError.badRequest(
      role === ROLES.STUDENT_REP
        ? 'Student reps can book only for today and the next 6 days'
        : `Bookings can be made at most ${limit} days ahead`,
    );
  }
}

/** 400 unless the date is a working day (weekday or special Saturday, not a holiday). */
async function assertWorkingDay(date) {
  const { holiday, patternDay } = await schedule.describeDate(date);
  if (holiday) throw AppError.badRequest(`${date} is a holiday${holiday.label ? `: ${holiday.label}` : ''}`);
  if (patternDay === null) throw AppError.badRequest(`${date} is not a working day`);
}

/** Bookings a user takes part in: made by them, for the class they represent, or for a class they teach. */
function sharedBookings(user) {
  const mine = [{ bookedBy: user.userId }];
  if (user.classKey) mine.push({ classKey: user.classKey });
  if (user.role === ROLES.FACULTY) mine.push({ facultyId: user.userId });
  return { $or: mine };
}

/** The classes a user takes part in: those they teach, or those of the class they represent. */
function ownClasses(user) {
  if (user.role === ROLES.FACULTY) return { facultyId: user.userId };
  if (user.role === ROLES.STUDENT_REP && user.classKey) return { classKey: user.classKey };
  return null;
}

/** The types someone can only be in one of at a time: everything but equipment. */
const roomTypeKeys = async () => new Set((await listTypes()).filter((t) => t.kind !== KINDS.EQUIPMENT).map((t) => t.key));

/** Whether a user already has a room, hall or class in a period. */
async function hasRoom(user, { date, periodNo }) {
  const [bookings, rooms] = await Promise.all([Reservation.find({ date, periodNo, ...sharedBookings(user) }).lean(), roomTypeKeys()]);
  if (bookings.some((b) => rooms.has(b.type))) return true;
  const classes = ownClasses(user);
  return Boolean(classes) && (await schedule.activeClassesOn(date, { ...classes, periodNo })).length > 0;
}

/**
 * One room, and one of each type of equipment, per person (or class) and period. Admins have no such limit.
 * A faculty member a student rep names must be free too, unless it is only equipment for a class they already have.
 */
async function assertNotBusy(user, slot, type) {
  if (user.role === ROLES.ADMIN) return;
  const { date, periodNo, facultyId } = slot;
  if (type.kind === KINDS.EQUIPMENT) {
    if (await Reservation.exists({ date, periodNo, type: type.key, ...sharedBookings(user) })) {
      throw AppError.conflict(`You already have a ${type.name.toLowerCase()} in this period`);
    }
    return;
  }
  if (await hasRoom(user, slot)) {
    throw AppError.conflict(user.role === ROLES.STUDENT_REP ? 'Your class already has a room in this period' : 'You already have a room or class in this period');
  }
  if (facultyId && (await hasRoom({ role: ROLES.FACULTY, userId: facultyId }, { date, periodNo }))) {
    throw AppError.conflict('This faculty member already has a class or booking in this period');
  }
}

/** Checks everything about an academic booking except whether the facility is free. Returns the facility. */
async function checkSlot(user, slot) {
  const { date, periodNo, facilityName, courseCode, facultyId } = slot;
  const facility = await Facility.findOne({ name: facilityName, bookable: true }).lean();
  if (!facility) throw AppError.notFound(`No bookable facility named "${facilityName}"`);
  await assertWorkingDay(date);
  assertBookable(user.role, date, PERIOD_TIMES[periodNo - 1].startTime);
  if (user.role === ROLES.STUDENT_REP) {
    if (!user.classKey) throw AppError.badRequest('Your account has no class yet. Ask the administrator to set it.');
    if (!courseCode || !facultyId) throw AppError.badRequest('Choose the course and the faculty member');
    await checkCourseAndFaculty(slot);
  } else {
    if (courseCode) await checkCourse(courseCode);
    if (slot.classKey) await classFromKey(slot.classKey);
  }
  await assertNotBusy(user, slot, await getType(facility.type));
  return facility;
}

const taken = (facilityName) => AppError.conflict(`${facilityName} is already booked for this period`);

/** Stores a booking checked by checkSlot(), under the facility's lock; the unique index is the last line of defence. */
async function reserve(user, { date, periodNo, courseCode = '', facultyId = '', classKey = user.classKey || '' }, facility) {
  const { name, type } = facility;
  const result = await facilityLock(name, async () => {
    await schedule.assertOpen(name, date);
    if (await schedule.isTaken(name, date, PERIOD_TIMES[periodNo - 1])) throw taken(name);
    try {
      const reservation = await Reservation.create({ facilityName: name, type, date, periodNo, bookedBy: user.userId, classKey, courseCode, facultyId });
      return { reservation, rejected: await rejectBlocked([name]) };
    } catch (err) {
      if (err.code === 11000) throw taken(name);
      throw err;
    }
  });
  await recordHistory(user, { date, periodNo, name, type, free: false });
  return result;
}

/**
 * Book a facility for a class. Returns { reservation, rejected }: rejected are the pending requests it overrode.
 * Student reps name the course and faculty member, always book for their own class, and send a request for a hall
 * instead (requests.js). Faculty and admins may name a course and a class; the class's reps then see the booking.
 */
async function book(user, { date, periodNo, facilityName, courseCode, facultyId, classKey }) {
  const slot = { date, periodNo, facilityName, courseCode, ...(user.role === ROLES.STUDENT_REP ? { facultyId } : { classKey }) };
  const facility = await checkSlot(user, slot);
  if (user.role === ROLES.STUDENT_REP && (await getType(facility.type)).kind === KINDS.HALL) {
    throw AppError.forbidden(`${facilityName} needs the administrator's approval. Send a request instead.`);
  }
  return reserve(user, slot, facility);
}

const isUpcoming = (date, periodNo) => !time.hasStarted(date, PERIOD_TIMES[periodNo - 1].startTime);
const mayRelease = (user, booking) => user.role === ROLES.ADMIN || [booking.bookedBy, booking.facultyId].includes(user.userId);

/**
 * Release a booking before its period starts: the person who made it, the faculty member of that extra class,
 * or an admin. History is logged for the booker.
 */
async function release(user, id) {
  const booking = await Reservation.findById(id).lean();
  if (!booking) throw AppError.notFound('This booking no longer exists');
  if (!mayRelease(user, booking)) throw AppError.forbidden('You can only free bookings you made yourself');
  if (!isUpcoming(booking.date, booking.periodNo)) throw AppError.badRequest('This period has already started and can no longer be freed');
  await Reservation.deleteOne({ _id: id });
  const owner = await User.findOne({ userId: booking.bookedBy }).select('userId').lean();
  if (owner) {
    const { date, periodNo, facilityName: name, type } = booking;
    await recordHistory({ id: owner._id, userId: owner.userId }, { date, periodNo, name, type, free: true });
  }
  return booking;
}

// ── Who uses what ───────────────────────────────────────────────────────────

function classUsage(user, c) {
  const upcoming = isUpcoming(c.date, c.periodNo);
  return {
    kind: 'class',
    id: c._id,
    facilityName: c.facilityName,
    type: c.facilityType,
    equipment: c.equipment || [],
    periodNo: c.periodNo,
    ...PERIOD_TIMES[c.periodNo - 1],
    bookedBy: c.facultyId,
    bookedByName: c.facultyName,
    courseCode: c.courseCode,
    courseName: c.courseName,
    classLabel: c.classLabel,
    status: c.status,
    closed: c.closed,
    canFree: c.status === 'on' && upcoming && mayFree(user, c),
    canRestore: c.status === 'freed' && !c.closed.some((x) => x.name === c.facilityName) && upcoming && mayFree(user, c),
  };
}

/** Reservations as shown to people, with names instead of ids. */
async function describeBookings(user, bookings) {
  const [nameOf, labelFor, described] = await Promise.all([
    namesOf(bookings.map((b) => b.bookedBy)),
    classLabeller(),
    describeEntries(bookings),
  ]);
  return described.map((b) => ({
    kind: 'booking',
    id: b._id,
    facilityName: b.facilityName,
    type: b.type,
    date: b.date,
    periodNo: b.periodNo,
    ...PERIOD_TIMES[b.periodNo - 1],
    bookedBy: b.bookedBy,
    bookedByName: nameOf(b.bookedBy),
    courseCode: b.courseCode || '',
    courseName: b.courseName,
    facultyName: b.facultyName,
    classLabel: labelFor(b.classKey),
    status: 'on',
    mine: b.bookedBy === user.userId,
    canFree: isUpcoming(b.date, b.periodNo) && mayRelease(user, b),
    canRestore: false,
  }));
}

/** Accepted events as shown to people. canFree: the signed-in user may withdraw it. */
async function describeEvents(user, events) {
  const nameOf = await namesOf(events.map((e) => e.userId));
  return events.map((e) => ({
    kind: 'event',
    id: e._id,
    facilityName: e.facilityName,
    type: e.facilityType,
    date: e.date,
    startTime: e.startTime,
    endTime: e.endTime,
    eventName: e.eventName,
    bookedBy: e.userId,
    bookedByName: nameOf(e.userId),
    status: 'on',
    mine: e.userId === user.userId,
    canFree: !time.hasStarted(e.date, e.startTime) && (user.role === ROLES.ADMIN || e.userId === user.userId),
    canRestore: false,
  }));
}

const eventsWhere = (filter) => FacilityRequest.find({ ...filter, ...schedule.ACCEPTED_EVENTS }).select('-pdf').sort({ startTime: 1 }).lean();
const dated = (classes, date) => classes.map((c) => ({ ...c, date }));

/**
 * Who uses which facility on a date, by facility name: { [name]: { name, usage: [...], pending: [{ startTime, endTime }] } }.
 * Freed classes are left out. canFree says whether the signed-in user may release the entry. pending are the
 * requests waiting for the admin; who sent them isn't said.
 */
async function usageOn(user, date) {
  const [events, bookings, classes, pending] = await Promise.all([
    eventsWhere({ date }).then((list) => describeEvents(user, list)),
    Reservation.find({ date }).lean().then((list) => describeBookings(user, list)),
    schedule.classesOn(date).then(describeEntries),
    pendingOn(date),
  ]);
  const usage = {};
  const at = (name) => {
    usage[name] ??= { name, usage: [], pending: [] };
    return usage[name];
  };
  for (const c of dated(classes, date)) for (const name of c.holds) at(name).usage.push(classUsage(user, c));
  for (const row of [...bookings, ...events]) at(row.facilityName).usage.push(row);
  for (const { facilityName, ...range } of pending) at(facilityName).pending.push(range);
  for (const { usage: rows } of Object.values(usage)) rows.sort((a, b) => a.startTime.localeCompare(b.startTime));
  return usage;
}

/**
 * The signed-in user's day: the classes they take part in (including freed ones), the bookings made by them or
 * for their class, and their events.
 */
async function myDay(user, date) {
  const { holiday, patternDay } = await schedule.describeDate(date);
  const filter = ownClasses(user);
  const [classes, bookings, events] = await Promise.all([
    filter ? schedule.classesOn(date, filter).then(describeEntries) : [],
    Reservation.find({ date, ...sharedBookings(user) }).sort({ periodNo: 1 }).lean(),
    eventsWhere({ date, userId: user.userId }),
  ]);
  return {
    date,
    holiday: holiday ? { label: holiday.label } : null,
    workingDay: patternDay !== null,
    items: [...dated(classes, date).map((c) => classUsage(user, c)), ...(await describeBookings(user, bookings)), ...(await describeEvents(user, events))],
  };
}

/** The bookings from today on that a user takes part in, soonest first. */
async function upcomingBookings(user) {
  const list = await Reservation.find({ date: { $gte: time.todayStr() }, ...sharedBookings(user) }).sort({ date: 1, periodNo: 1 }).lean();
  return (await describeBookings(user, list)).filter((b) => isUpcoming(b.date, b.periodNo));
}

/** The dropdown choices for an extra class on one date, in the same form as timetable.getOptions(). */
async function optionsOn(user, { date, periodNo }) {
  const range = PERIOD_TIMES[periodNo - 1];
  const rooms = await roomTypeKeys();
  const [usage, classes, bookings] = await Promise.all([
    usageOn(user, date),
    schedule.activeClassesOn(date, { periodNo }),
    Reservation.find({ date, periodNo }).lean(),
  ]);
  const busyFaculty = new Set([
    ...classes.map((c) => c.facultyId),
    ...bookings.filter((b) => rooms.has(b.type)).flatMap((b) => [b.bookedBy, b.facultyId]),
  ]);
  const during = (rows = []) => rows.filter((r) => timesOverlap(r, range));
  return choiceLists({
    date,
    facultyUsedBy: (id) => (busyFaculty.has(id) ? 'busy in this period' : null),
    facilityUsedBy: (name) => {
      const [use] = during(usage[name]?.usage);
      return use ? use.classLabel || use.eventName || use.bookedByName : null;
    },
    pendingFor: (name) => during(usage[name]?.pending).length,
  });
}

module.exports = { BOOKING_WINDOW_DAYS, BOOKING_CUTOFF_MINUTES, DEFAULT_WINDOW_DAYS, windowDays, assertBookable, checkSlot, reserve, book, release, usageOn, myDay, upcomingBookings, optionsOn };
