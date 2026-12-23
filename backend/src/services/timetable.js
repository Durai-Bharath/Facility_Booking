/**
 * Class timetables. Admins edit every class; a student rep edits the class they represent, together
 * with its other reps. An entry holds its room for the whole semester; "freeing" releases one date.
 */
const Course = require('../models/Course');
const Facility = require('../models/Facility');
const Reservation = require('../models/Reservation');
const Semester = require('../models/Semester');
const TimetableEntry = require('../models/TimetableEntry');
const ClassCancellation = require('../models/ClassCancellation');
const User = require('../models/User');
const AppError = require('../lib/AppError');
const time = require('../lib/campusTime');
const { withLock } = require('../lib/lock');
const { PERIOD_TIMES } = require('../constants/periods');
const { KINDS } = require('../constants/facilityTypes');
const { ROLES } = require('../constants/roles');
const { classFromKey, classLabeller } = require('./classes');
const schedule = require('./schedule');
const { keysOfKind } = require('./facilityTypes');
const { recordHistory } = require('./history');
const { displayName } = require('./people');

/** Bookings and timetable changes for one facility take turns, so neither can slip past the other's check. */
const facilityLock = (name, fn) => withLock(`facility:${name}`, fn);

/** The class a user may work on: their own for a rep, the requested one for an admin. */
async function classFor(user, requestedKey) {
  if (user.role === ROLES.STUDENT_REP) {
    if (!user.classKey) throw AppError.badRequest('Your account has no class yet. Ask the administrator to set it.');
    if (requestedKey && requestedKey !== user.classKey) throw AppError.forbidden('You can only work on the timetable of your own class');
    return classFromKey(user.classKey);
  }
  if (!requestedKey) throw AppError.badRequest('Choose a class');
  return classFromKey(requestedKey);
}

async function entryFor(user, id) {
  const entry = await TimetableEntry.findById(id).lean();
  if (!entry) throw AppError.notFound('This class is no longer in the timetable');
  if (user.role === ROLES.STUDENT_REP && entry.classKey !== user.classKey) {
    throw AppError.forbidden('You can only work on the timetable of your own class');
  }
  return entry;
}

/** Who may free or restore a date of a class: its reps, the faculty member who teaches it, an admin. */
function mayFree(user, entry) {
  if (user.role === ROLES.ADMIN) return true;
  if (user.role === ROLES.FACULTY) return entry.facultyId === user.userId;
  return user.role === ROLES.STUDENT_REP && Boolean(user.classKey) && entry.classKey === user.classKey;
}

/** Adds the course name, faculty name and class label shown to people. */
async function describeEntries(entries) {
  if (!entries.length) return [];
  const [courses, faculty, labelFor] = await Promise.all([
    Course.find({ code: { $in: entries.map((e) => e.courseCode) } }).lean(),
    User.find({ userId: { $in: entries.map((e) => e.facultyId) } }).select('userId name').lean(),
    classLabeller(),
  ]);
  const courseNames = new Map(courses.map((c) => [c.code, c.name]));
  const facultyNames = new Map(faculty.map((f) => [f.userId, displayName(f)]));
  return entries.map((e) => ({
    ...e,
    courseName: courseNames.get(e.courseCode) || '',
    facultyName: facultyNames.get(e.facultyId) || e.facultyId,
    classLabel: labelFor(e.classKey),
  }));
}

async function openSemester(id) {
  const semester = await Semester.findById(id).lean();
  if (!semester) throw AppError.badRequest('Choose a semester');
  if (semester.endDate < time.todayStr()) throw AppError.badRequest(`${semester.name} has ended; its timetables can't be changed`);
  return semester;
}

async function getTimetable(user, { semesterId, classKey }) {
  const cls = await classFor(user, classKey);
  const entries = await TimetableEntry.find({ semesterId, classKey: cls.classKey }).sort({ day: 1, periodNo: 1 }).lean();
  return { classKey: cls.classKey, classLabel: cls.label, entries: await describeEntries(entries) };
}

/**
 * The dropdown choices for one weekly period: every course, faculty member and bookable place (rooms, labs and other place types).
 * `usedBy` names the class that already has that faculty member or place in the period.
 */
async function getOptions({ semesterId, day, periodNo, excludeId }) {
  const placeTypes = await keysOfKind(KINDS.PLACE);
  const [courses, faculty, places, taken] = await Promise.all([
    Course.find({}).sort({ code: 1 }).lean(),
    User.find({ role: ROLES.FACULTY }).select('userId name').lean(),
    Facility.find({ type: { $in: placeTypes }, bookable: true }).sort({ name: 1 }).lean(),
    TimetableEntry.find({ semesterId, day, periodNo, ...(excludeId && { _id: { $ne: excludeId } }) }).lean(),
  ]);
  const labelFor = await classLabeller();
  const usedBy = (field, value) => {
    const entry = taken.find((t) => t[field] === value);
    return entry ? labelFor(entry.classKey) : null;
  };
  return {
    courses: courses.map((c) => ({ code: c.code, name: c.name })),
    faculty: faculty
      .map((f) => ({ userId: f.userId, name: displayName(f), usedBy: usedBy('facultyId', f.userId) }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    places: places.map((p) => ({ name: p.name, type: p.type, capacity: p.capacity ?? null, usedBy: usedBy('facilityName', p.name) })),
  };
}

/** Checks the chosen course, faculty member and place, and that neither of the last two is in use. */
async function checkChoices({ semesterId, day, periodNo, courseCode, facultyId, facilityName }, excludeId = null) {
  const placeTypes = await keysOfKind(KINDS.PLACE);
  const [course, faculty, place] = await Promise.all([
    Course.exists({ code: courseCode }),
    User.findOne({ userId: facultyId, role: ROLES.FACULTY }).select('userId name').lean(),
    Facility.findOne({ name: facilityName, type: { $in: placeTypes }, bookable: true }).lean(),
  ]);
  if (!course) throw AppError.badRequest(`Course ${courseCode} is not in the course list`);
  if (!faculty) throw AppError.badRequest(`${facultyId} is not a registered faculty member`);
  if (!place) throw AppError.badRequest(`${facilityName} is not a room or lab that can be booked`);

  const clashes = await TimetableEntry.find({
    _id: { $ne: excludeId }, semesterId, day, periodNo, $or: [{ facilityName }, { facultyId }],
  }).lean();
  if (clashes.length) {
    const labelFor = await classLabeller();
    const [clash] = clashes;
    const what = clash.facilityName === facilityName ? facilityName : displayName(faculty);
    throw new AppError(409, `${what} is already taken in this period by ${labelFor(clash.classKey)} (${clash.courseCode})`, { code: 'TIMETABLE_CLASH' });
  }
  return place;
}

/** The unique indexes caught a clash that appeared after checkChoices. */
function asClash(err) {
  if (err.code !== 11000) return err;
  return new AppError(409, 'This room or faculty member was just taken for this period. Choose another.', { code: 'TIMETABLE_CLASH' });
}

async function saved(entry) {
  const keptBookings = await schedule.yieldToBookings({ _id: entry._id });
  const [described] = await describeEntries([entry]);
  return { entry: described, keptBookings };
}

/** Adds a weekly class. Existing bookings of its room are kept and returned as `keptBookings`. */
async function addEntry(user, fields) {
  const cls = await classFor(user, fields.classKey);
  await openSemester(fields.semesterId);
  return facilityLock(fields.facilityName, async () => {
    const place = await checkChoices(fields);
    const entry = await TimetableEntry.create({ ...fields, classKey: cls.classKey, facilityType: place.type })
      .catch((err) => { throw asClash(err); });
    return saved(entry.toObject());
  });
}

/** Changes the course, faculty member or place of a weekly class. Dates already freed stay freed. */
async function updateEntry(user, id, changes) {
  const current = await entryFor(user, id);
  await openSemester(current.semesterId);
  return facilityLock(changes.facilityName, async () => {
    const place = await checkChoices({ ...current, ...changes }, current._id);
    const entry = await TimetableEntry.findByIdAndUpdate(id, { ...changes, facilityType: place.type }, { returnDocument: 'after' })
      .lean()
      .catch((err) => { throw asClash(err); });
    if (!entry) throw AppError.notFound('This class is no longer in the timetable');
    if (entry.facilityName !== current.facilityName) await ClassCancellation.deleteMany({ entryId: id, reason: 'booked' });
    return saved(entry);
  });
}

/** Removes a weekly class for the whole semester. */
async function removeEntry(user, id) {
  const entry = await entryFor(user, id);
  await openSemester(entry.semesterId);
  await TimetableEntry.deleteOne({ _id: id });
  await ClassCancellation.deleteMany({ entryId: id });
}

/** The class on a date, checked for permission; a 400 when it doesn't take place or has started. */
async function upcomingClass(user, id, date) {
  const entry = await TimetableEntry.findById(id).lean();
  if (!entry) throw AppError.notFound('This class is no longer in the timetable');
  if (!mayFree(user, entry)) {
    throw AppError.forbidden('Only the class\'s student reps, its faculty member or an admin can do this');
  }
  const cls = (await schedule.classesOn(date, { _id: entry._id }))[0];
  if (!cls) throw AppError.badRequest(`This class does not take place on ${date}`);
  if (time.hasStarted(date, PERIOD_TIMES[entry.periodNo - 1].startTime)) throw AppError.badRequest('This class has already started');
  return cls;
}

const historyOf = (cls, date, free) => ({ date, periodNo: cls.periodNo, name: cls.facilityName, type: cls.facilityType, free });

/** Releases the room of a class on one date only. */
async function freeClass(user, id, date) {
  const cls = await upcomingClass(user, id, date);
  if (cls.cancellation) throw AppError.conflict('This class is already freed on that date');
  try {
    await ClassCancellation.create({ entryId: id, date, reason: 'freed', by: user.userId });
  } catch (err) {
    if (err.code === 11000) throw AppError.conflict('This class is already freed on that date');
    throw err;
  }
  await recordHistory(user, historyOf(cls, date, true));
  return (await describeEntries([cls]))[0];
}

/** Takes the room back for a class freed on one date, unless someone has booked it since. */
async function restoreClass(user, id, date) {
  const cls = await upcomingClass(user, id, date);
  if (!cls.cancellation) throw AppError.conflict('This class is not freed on that date');
  await facilityLock(cls.facilityName, async () => {
    if (await Reservation.exists({ facilityName: cls.facilityName, date, periodNo: cls.periodNo })) {
      throw AppError.conflict(`${cls.facilityName} has been booked by someone else for that date`);
    }
    await ClassCancellation.deleteOne({ entryId: id, date });
  });
  await recordHistory(user, historyOf(cls, date, false));
  return (await describeEntries([cls]))[0];
}

/** Upcoming dates of a weekly class, each 'on', 'freed' or 'booked', for the "free a date" list. */
async function getEntryDates(user, id) {
  const entry = await entryFor(user, id);
  const [dates, cancellations] = await Promise.all([schedule.datesOfEntry(entry), ClassCancellation.find({ entryId: id }).lean()]);
  const reasons = new Map(cancellations.map((c) => [c.date, c.reason]));
  const { startTime } = PERIOD_TIMES[entry.periodNo - 1];
  return dates.filter((d) => !time.hasStarted(d, startTime)).map((date) => ({ date, status: reasons.get(date) || 'on' }));
}

module.exports = {
  facilityLock,
  mayFree,
  describeEntries,
  getTimetable,
  getOptions,
  addEntry,
  updateEntry,
  removeEntry,
  freeClass,
  restoreClass,
  getEntryDates,
};
