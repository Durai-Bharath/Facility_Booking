/**
 * Booking rules for facilities booked by period (docs/DECISIONS.md Q3, Q4), and who uses what on a date.
 */
const Facility = require('../models/Facility');
const HallRequest = require('../models/HallRequest');
const Reservation = require('../models/Reservation');
const User = require('../models/User');
const AppError = require('../lib/AppError');
const time = require('../lib/campusTime');
const { KINDS } = require('../constants/facilityTypes');
const { PERIOD_TIMES } = require('../constants/periods');
const { ROLES } = require('../constants/roles');
const { classLabeller } = require('./classes');
const { getType, listTypes } = require('./facilityTypes');
const { recordHistory } = require('./history');
const { namesOf } = require('./people');
const schedule = require('./schedule');
const { describeEntries, facilityLock, mayFree } = require('./timetable');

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

/** Bookings a user made, or that a fellow rep made for the same class. */
function sharedBookings(user) {
  return user.classKey ? { $or: [{ bookedBy: user.userId }, { classKey: user.classKey }] } : { bookedBy: user.userId };
}

/** The classes a user takes part in: those they teach, or those of the class they represent. */
function ownClasses(user) {
  if (user.role === ROLES.FACULTY) return { facultyId: user.userId };
  if (user.role === ROLES.STUDENT_REP && user.classKey) return { classKey: user.classKey };
  return null;
}

/** One place, and one of each type of equipment, per person (or class) and period. Admins have no such limit. */
async function assertNotBusy(user, { date, periodNo }, type) {
  if (user.role === ROLES.ADMIN) return;
  const mine = await Reservation.find({ date, periodNo, ...sharedBookings(user) }).lean();
  if (type.kind === KINDS.EQUIPMENT) {
    if (mine.some((b) => b.type === type.key)) throw AppError.conflict(`You already have a ${type.name.toLowerCase()} in this period`);
    return;
  }
  const classes = ownClasses(user);
  const places = new Set((await listTypes()).filter((t) => t.kind === KINDS.PLACE).map((t) => t.key));
  const busy = mine.some((b) => places.has(b.type))
    || (classes && (await schedule.activeClassesOn(date, { ...classes, periodNo })).length > 0);
  if (busy) throw AppError.conflict('You already have a room or lab in this period');
}

/**
 * Book a facility for the signed-in user. Checks and the write run under the facility's lock, shared with
 * timetable changes; the unique index is the last line of defence against a double booking.
 */
async function book(user, { date, periodNo, facilityName, type }) {
  const facilityType = await getType(type);
  if (facilityType.kind === KINDS.HALL) throw AppError.badRequest(`A ${facilityType.name.toLowerCase()} is booked for a time range, not a period`);
  await assertWorkingDay(date);
  assertBookable(user.role, date, PERIOD_TIMES[periodNo - 1].startTime);
  if (!(await Facility.exists({ name: facilityName, type, bookable: true }))) {
    throw AppError.notFound(`No bookable ${facilityType.name.toLowerCase()} named "${facilityName}"`);
  }
  await assertNotBusy(user, { date, periodNo }, facilityType);

  const taken = () => AppError.conflict(`${facilityName} is already booked for this period`);
  const reservation = await facilityLock(facilityName, async () => {
    if ((await schedule.activeClassesOn(date, { facilityName, periodNo })).length) throw taken();
    try {
      return await Reservation.create({ facilityName, type, date, periodNo, bookedBy: user.userId, classKey: user.classKey || '' });
    } catch (err) {
      if (err.code === 11000) throw taken();
      throw err;
    }
  });
  await recordHistory(user, { date, periodNo, name: facilityName, type, free: false });
  return reservation;
}

const isUpcoming = (date, periodNo) => !time.hasStarted(date, PERIOD_TIMES[periodNo - 1].startTime);
const mayRelease = (user, booking) => user.role === ROLES.ADMIN || booking.bookedBy === user.userId;

/** Release a booking before its period starts: the person who made it, or an admin. History is logged for the booker. */
async function release(user, id) {
  const booking = await Reservation.findById(id).lean();
  if (!booking) throw AppError.notFound('This booking no longer exists');
  if (!mayRelease(user, booking)) throw AppError.forbidden('You can only free bookings you made yourself');
  if (!isUpcoming(booking.date, booking.periodNo)) throw AppError.badRequest('This period has already started and can no longer be freed');
  await Reservation.deleteOne({ _id: id });
  await schedule.returnRoomToClass(booking);
  const owner = await User.findOne({ userId: booking.bookedBy }).select('userId').lean();
  if (owner) {
    const { date, periodNo, facilityName: name, type } = booking;
    await recordHistory({ id: owner._id, userId: owner.userId }, { date, periodNo, name, type, free: true });
  }
  return booking;
}

function classUsage(user, date, c) {
  const upcoming = isUpcoming(date, c.periodNo);
  return {
    kind: 'class',
    id: c._id,
    facilityName: c.facilityName,
    type: c.facilityType,
    periodNo: c.periodNo,
    ...PERIOD_TIMES[c.periodNo - 1],
    bookedBy: c.facultyId,
    bookedByName: c.facultyName,
    courseCode: c.courseCode,
    courseName: c.courseName,
    classLabel: c.classLabel,
    status: c.cancellation?.reason || 'on',
    canFree: !c.cancellation && upcoming && mayFree(user, c),
    canRestore: Boolean(c.cancellation) && upcoming && mayFree(user, c),
  };
}

async function describeBookings(user, date, bookings) {
  const [nameOf, labelFor] = await Promise.all([namesOf(bookings.map((b) => b.bookedBy)), classLabeller()]);
  return bookings.map((b) => ({
    kind: 'booking',
    id: b._id,
    facilityName: b.facilityName,
    type: b.type,
    periodNo: b.periodNo,
    ...PERIOD_TIMES[b.periodNo - 1],
    bookedBy: b.bookedBy,
    bookedByName: nameOf(b.bookedBy),
    classLabel: labelFor(b.classKey),
    status: 'on',
    mine: b.bookedBy === user.userId,
    canFree: isUpcoming(date, b.periodNo) && mayRelease(user, b),
    canRestore: false,
  }));
}

/**
 * Who uses which facility on a date, by facility name: { [name]: { name, type, usage: [...] } }.
 * Freed classes are left out. canFree says whether the signed-in user may release the entry.
 */
async function usageOn(user, date) {
  const [halls, bookings, classes] = await Promise.all([
    HallRequest.find({ date, status: 'accepted' }).select('-pdf').lean(),
    Reservation.find({ date }).lean(),
    schedule.activeClassesOn(date).then(describeEntries),
  ]);
  const [nameOf, hallFacilities] = await Promise.all([
    namesOf(halls.map((h) => h.userId)),
    Facility.find({ name: { $in: halls.map((h) => h.hallName) } }).select('name type').lean(),
  ]);
  const hallTypes = new Map(hallFacilities.map((f) => [f.name, f.type]));
  const usage = {};
  const add = (name, type, entry) => {
    if (!usage[name]) usage[name] = { name, type, usage: [] };
    usage[name].usage.push(entry);
  };
  for (const h of halls) {
    add(h.hallName, hallTypes.get(h.hallName) || 'hall', { kind: 'hall', id: h._id, startTime: h.startTime, endTime: h.endTime, bookedBy: h.userId, bookedByName: nameOf(h.userId), eventName: h.eventName });
  }
  const rows = [...classes.map((c) => classUsage(user, date, c)), ...(await describeBookings(user, date, bookings))];
  rows.sort((a, b) => a.periodNo - b.periodNo).forEach((r) => add(r.facilityName, r.type, r));
  return usage;
}

/**
 * The signed-in user's day: the classes they take part in (including freed ones) and the bookings made by
 * them or for their class.
 */
async function myDay(user, date) {
  const { holiday, patternDay } = await schedule.describeDate(date);
  const filter = ownClasses(user);
  const [classes, bookings] = await Promise.all([
    filter ? schedule.classesOn(date, filter).then(describeEntries) : [],
    Reservation.find({ date, ...sharedBookings(user) }).sort({ periodNo: 1 }).lean(),
  ]);
  return {
    date,
    holiday: holiday ? { label: holiday.label } : null,
    workingDay: patternDay !== null,
    items: [...classes.map((c) => classUsage(user, date, c)), ...(await describeBookings(user, date, bookings))],
  };
}

module.exports = { BOOKING_WINDOW_DAYS, BOOKING_CUTOFF_MINUTES, DEFAULT_WINDOW_DAYS, windowDays, assertBookable, assertWorkingDay, book, release, usageOn, myDay };
