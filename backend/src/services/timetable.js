/**
 * Class timetables. Admins edit every class; a student rep edits the class they represent, together
 * with its other reps. An entry holds its room for the whole semester; "freeing" releases one date.
 */
const Course = require('../models/Course');
const Facility = require('../models/Facility');
const FacilityRequest = require('../models/FacilityRequest');
const Semester = require('../models/Semester');
const TimetableEntry = require('../models/TimetableEntry');
const ClassCancellation = require('../models/ClassCancellation');
const User = require('../models/User');
const AppError = require('../lib/AppError');
const time = require('../lib/campusTime');
const { facilityLock } = require('../lib/lock');
const { PERIOD_TIMES } = require('../constants/periods');
const { KINDS } = require('../constants/facilityTypes');
const { ROLES } = require('../constants/roles');
const { classFromKey, classLabeller } = require('./classes');
const schedule = require('./schedule');
const { getType, listTypes } = require('./facilityTypes');
const { recordHistory } = require('./history');
const { pendingInWeek, rejectBlocked } = require('./pending');
const { displayName } = require('./people');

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
    facultyName: facultyNames.get(e.facultyId) || e.facultyId || '',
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
 * The dropdown choices for one period: every course, faculty member and bookable facility. Rooms and halls are
 * `places`, everything else is `equipment`. usedBy says why a choice can't be taken (null when it can), and
 * pending how many requests for the facility are waiting for the admin. With a date, closed is the reason a facility
 * is under maintenance then.
 */
async function choiceLists({ date = null, facultyUsedBy, facilityUsedBy, pendingFor }) {
  const [courses, faculty, facilities, types] = await Promise.all([
    Course.find({}).sort({ code: 1 }).lean(),
    User.find({ role: ROLES.FACULTY }).select('userId name').lean(),
    Facility.find({ bookable: true }).sort({ name: 1 }).lean(),
    listTypes(),
  ]);
  const typeOf = new Map(types.map((t) => [t.key, t]));
  const described = facilities.filter((f) => typeOf.has(f.type)).map(({ name, type, capacity, maintenance }) => ({
    name, type, typeName: typeOf.get(type).name, kind: typeOf.get(type).kind, capacity: capacity ?? null, usedBy: facilityUsedBy(name), pending: pendingFor(name),
    closed: date && (schedule.closureOn({ maintenance }, date)?.reason ?? null),
  }));
  return {
    courses: courses.map((c) => ({ code: c.code, name: c.name })),
    faculty: faculty
      .map((f) => ({ userId: f.userId, name: displayName(f), usedBy: facultyUsedBy(f.userId) }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    places: described.filter((f) => f.kind !== KINDS.EQUIPMENT),
    equipment: described.filter((f) => f.kind === KINDS.EQUIPMENT),
  };
}

/** The dropdown choices for one weekly period. usedBy names the class that already has the choice. */
async function getOptions({ semesterId, day, periodNo, excludeId }) {
  const [taken, pending, labelFor] = await Promise.all([
    TimetableEntry.find({ semesterId, day, periodNo, ...(excludeId && { _id: { $ne: excludeId } }) }).lean(),
    pendingInWeek({ semesterId, day, periodNo }),
    classLabeller(),
  ]);
  const classWith = (matches) => {
    const entry = taken.find(matches);
    return entry ? labelFor(entry.classKey) : null;
  };
  return choiceLists({
    facultyUsedBy: (id) => classWith((e) => e.facultyId === id),
    facilityUsedBy: (name) => classWith((e) => e.facilityName === name || e.equipment?.includes(name)),
    pendingFor: (name) => pending.filter((r) => r.facilityName === name).length,
  });
}

/** 400 unless the course is in the course list. */
async function checkCourse(code) {
  if (!(await Course.exists({ code }))) throw AppError.badRequest(`Course ${code} is not in the course list`);
}

/** 400 unless the course is in the course list and the faculty member is registered. */
async function checkCourseAndFaculty({ courseCode, facultyId }) {
  const [faculty] = await Promise.all([
    User.findOne({ userId: facultyId, role: ROLES.FACULTY }).select('userId name').lean(),
    checkCourse(courseCode),
  ]);
  if (!faculty) throw AppError.badRequest(`${facultyId} is not a registered faculty member`);
  return faculty;
}

/** The bookable facility with this name and its kind, or a 400. */
async function facilityWithKind(name) {
  const facility = await Facility.findOne({ name, bookable: true }).lean();
  if (!facility) throw AppError.badRequest(`${name} is not a facility that can be booked`);
  return { ...facility, kind: (await getType(facility.type)).kind };
}

/** Checks everything chosen for a weekly class, and that no other class has it. Returns the place. */
async function checkChoices({ semesterId, day, periodNo, courseCode, facultyId, facilityName, equipment = [] }, excludeId = null) {
  const faculty = await checkCourseAndFaculty({ courseCode, facultyId });
  const place = await facilityWithKind(facilityName);
  if (place.kind === KINDS.EQUIPMENT) throw AppError.badRequest(`Choose a room or hall; ${facilityName} is equipment`);
  for (const name of equipment) {
    if ((await facilityWithKind(name)).kind !== KINDS.EQUIPMENT) throw AppError.badRequest(`${name} is not equipment`);
  }

  const clash = await TimetableEntry.findOne({
    _id: { $ne: excludeId }, semesterId, day, periodNo, $or: [{ facilityName }, { facultyId }, { equipment: { $in: equipment } }],
  }).lean();
  if (clash) {
    const labelFor = await classLabeller();
    const what = [facilityName, ...equipment].find((n) => n === clash.facilityName || clash.equipment?.includes(n)) || displayName(faculty);
    throw new AppError(409, `${what} is already taken in this period by ${labelFor(clash.classKey)} (${clash.courseCode})`, { code: 'TIMETABLE_CLASH' });
  }
  return place;
}

/** Student reps need the admin's approval for a hall: they send a request (requests.js). */
function assertMayChoose(user, place) {
  if (user.role === ROLES.STUDENT_REP && place.kind === KINDS.HALL) {
    throw AppError.forbidden(`${place.name} needs the administrator's approval. Send a request instead.`);
  }
}

/** The unique indexes caught a clash that appeared after checkChoices. */
function asClash(err) {
  if (err.code !== 11000) return err;
  return new AppError(409, 'This room, faculty member or equipment was just taken for this period. Choose another.', { code: 'TIMETABLE_CLASH' });
}

/** What saving an entry leads to: bookings already there stay (keptBookings), pending requests for its slot are rejected. */
async function saved(entry) {
  const [[described], keptBookings, rejected] = await Promise.all([
    describeEntries([entry]),
    schedule.bookingsOver(entry),
    rejectBlocked([entry.facilityName, ...entry.equipment]),
  ]);
  return { entry: described, keptBookings, rejected };
}

/** Stores a weekly class of the class `classKey`. Also used when the admin accepts a student rep's hall request. */
async function createEntry(classKey, fields, mayChoose = () => {}) {
  await openSemester(fields.semesterId);
  return facilityLock(fields.facilityName, async () => {
    const place = await checkChoices(fields);
    mayChoose(place);
    const entry = await TimetableEntry.create({ ...fields, classKey, facilityType: place.type })
      .catch((err) => { throw asClash(err); });
    return saved(entry.toObject());
  });
}

/** Adds a weekly class. Existing bookings of its facilities are kept and returned as `keptBookings`. */
async function addEntry(user, fields) {
  const cls = await classFor(user, fields.classKey);
  return createEntry(cls.classKey, fields, (place) => assertMayChoose(user, place));
}

/** Changes the course, faculty member or facilities of a weekly class. Dates already freed stay freed. */
async function changeEntry(current, changes, mayChoose = () => {}) {
  await openSemester(current.semesterId);
  return facilityLock(changes.facilityName, async () => {
    const place = await checkChoices({ ...current, ...changes }, current._id);
    mayChoose(place);
    const entry = await TimetableEntry.findByIdAndUpdate(current._id, { ...changes, facilityType: place.type }, { returnDocument: 'after' })
      .lean()
      .catch((err) => { throw asClash(err); });
    if (!entry) throw AppError.notFound('This class is no longer in the timetable');
    return saved(entry);
  });
}

async function updateEntry(user, id, changes) {
  const current = await entryFor(user, id);
  return changeEntry(current, changes, (place) => { if (place.name !== current.facilityName) assertMayChoose(user, place); });
}

/** Moves a weekly class to the hall of an accepted request. It keeps its equipment. */
async function moveEntry(id, changes) {
  const current = await TimetableEntry.findById(id).lean();
  if (!current) throw AppError.conflict('The class of this request is no longer in the timetable');
  return changeEntry(current, { ...changes, equipment: current.equipment });
}

/** Removes a weekly class for the whole semester, with any request to move it. */
async function removeEntry(user, id) {
  const entry = await entryFor(user, id);
  await openSemester(entry.semesterId);
  await TimetableEntry.deleteOne({ _id: id });
  await ClassCancellation.deleteMany({ entryId: id });
  await FacilityRequest.updateMany({ entryId: id, status: 'pending' }, { status: 'withdrawn', decisionReason: 'The class was removed from the timetable.' });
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

/** Releases the room and equipment of a class on one date only. */
async function freeClass(user, id, date) {
  const cls = await upcomingClass(user, id, date);
  if (cls.status === 'freed') throw AppError.conflict('This class is already freed on that date');
  try {
    await ClassCancellation.create({ entryId: id, date, by: user.userId });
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
  if (cls.status !== 'freed') throw AppError.conflict('This class is not freed on that date');
  await facilityLock(cls.facilityName, async () => {
    await schedule.assertOpen(cls.facilityName, date);
    if (await schedule.isTaken(cls.facilityName, date, PERIOD_TIMES[cls.periodNo - 1])) {
      throw AppError.conflict(`${cls.facilityName} has been booked by someone else for that date`);
    }
    await ClassCancellation.deleteOne({ entryId: id, date });
  });
  await recordHistory(user, historyOf(cls, date, false));
  return (await describeEntries([cls]))[0];
}

/** Upcoming dates of a weekly class, each 'on', 'freed', 'closed' (maintenance) or 'booked', for the "free a date" list. */
async function getEntryDates(user, id) {
  const entry = await entryFor(user, id);
  const [dates, freed, bookings, facility] = await Promise.all([
    schedule.datesOfEntry(entry),
    ClassCancellation.distinct('date', { entryId: id }),
    schedule.bookingsOver(entry),
    Facility.findOne({ name: entry.facilityName }).select('maintenance').lean(),
  ]);
  const booked = new Set(bookings.filter((b) => b.facilityName === entry.facilityName).map((b) => b.date));
  const statusOn = (date) => (freed.includes(date) && 'freed') || (schedule.closureOn(facility, date) && 'closed') || (booked.has(date) && 'booked') || 'on';
  const { startTime } = PERIOD_TIMES[entry.periodNo - 1];
  return dates.filter((d) => !time.hasStarted(d, startTime)).map((date) => ({ date, status: statusOn(date) }));
}

module.exports = {
  mayFree,
  openSemester,
  choiceLists,
  checkCourse,
  checkCourseAndFaculty,
  checkChoices,
  createEntry,
  describeEntries,
  getTimetable,
  getOptions,
  addEntry,
  updateEntry,
  moveEntry,
  removeEntry,
  freeClass,
  restoreClass,
  getEntryDates,
};
