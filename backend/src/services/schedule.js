/**
 * What happens on a date: the campus calendar, the timetabled classes that take place on it, and whether a
 * facility is taken.
 *
 * Classes are worked out from the weekly timetable (TimetableEntry), the semester dates, the calendar
 * (holidays, special Saturdays), the dates on which a class was freed (ClassCancellation) and the bookings.
 * Nothing is generated in advance, so a change to any of them applies at once.
 *
 * A facility can't be booked while a class uses it. A booking that is already there when a class is put on
 * its date (a new timetable entry, a holiday removed) wins: the class goes without the facility on that date.
 * It also goes without a facility that is closed for maintenance.
 */
const Semester = require('../models/Semester');
const TimetableEntry = require('../models/TimetableEntry');
const ClassCancellation = require('../models/ClassCancellation');
const Facility = require('../models/Facility');
const FacilityRequest = require('../models/FacilityRequest');
const Reservation = require('../models/Reservation');
const SpecialWorkingDay = require('../models/SpecialWorkingDay');
const HolidayDay = require('../models/HolidayDay');
const AppError = require('../lib/AppError');
const time = require('../lib/campusTime');
const { PERIOD_TIMES, periodsDuring, timesOverlap } = require('../constants/periods');

const maxDate = (a, b) => (a > b ? a : b);

/** Accepted events: they occupy their facility for a time range. */
const ACCEPTED_EVENTS = { purpose: 'event', status: 'accepted' };

/** Filter on TimetableEntry: the classes that have this facility, as their place or their equipment. */
const usingFacility = (name) => ({ $or: [{ facilityName: name }, { equipment: name }] });

/** Every facility a weekly class holds. */
const facilitiesOf = (entry) => [entry.facilityName, ...(entry.equipment || [])];

/**
 * How a date is scheduled: { holiday, patternDay } where patternDay is the weekday (1–5) whose timetable
 * applies, 0 for a special Saturday that follows no weekday, or null when the date isn't a working day.
 * Special Saturdays follow their `followsDay` timetable (Q8).
 */
async function describeDate(dateStr) {
  const day = time.dayOfWeek(dateStr);
  const holiday = await HolidayDay.findOne({ date: dateStr }).lean();
  if (day >= 1 && day <= 5) return { holiday, patternDay: day };
  if (day === 6) {
    const special = await SpecialWorkingDay.findOne({ date: dateStr }).lean();
    if (special) return { holiday, patternDay: special.followsDay || 0 };
  }
  return { holiday, patternDay: null };
}

/** The semester a date falls in, or null between semesters. */
function semesterOn(dateStr) {
  return Semester.findOne({ startDate: { $lte: dateStr }, endDate: { $gte: dateStr } }).lean();
}

/** The maintenance of a facility that covers a date, if any. */
const closureOn = (facility, date) => facility?.maintenance?.find((m) => m.from <= date && m.to >= date) ?? null;

/** Which of these facilities are closed for maintenance on a date: [{ name, from, to, reason }]. */
async function closedOn(facilityNames, date) {
  const closed = await Facility.find({ name: { $in: facilityNames }, maintenance: { $elemMatch: { from: { $lte: date }, to: { $gte: date } } } })
    .select('name maintenance').lean();
  return closed.map((f) => {
    const { from, to, reason } = closureOn(f, date);
    return { name: f.name, from, to, reason };
  });
}

/** 409 while the facility is closed for maintenance. Everything that books it for a date calls this. */
async function assertOpen(facilityName, date) {
  const [closed] = await closedOn([facilityName], date);
  if (!closed) return;
  const { from, to, reason } = closed;
  throw new AppError(409, `${facilityName} is closed for maintenance ${from === to ? `on ${from}` : `from ${from} to ${to}`}: ${reason}`, { code: 'MAINTENANCE' });
}

/** Period bookings and accepted events of some facilities on some dates, each with its start and end time. */
async function bookingsOf(facilityNames, dates) {
  const filter = { facilityName: { $in: facilityNames }, date: dates };
  const [reservations, events] = await Promise.all([
    Reservation.find(filter).lean(),
    FacilityRequest.find({ ...filter, ...ACCEPTED_EVENTS }).select('-pdf').lean(),
  ]);
  return [
    ...reservations.map((r) => ({ facilityName: r.facilityName, date: r.date, bookedBy: r.bookedBy, ...PERIOD_TIMES[r.periodNo - 1] })),
    ...events.map((e) => ({ facilityName: e.facilityName, date: e.date, bookedBy: e.userId, startTime: e.startTime, endTime: e.endTime })),
  ];
}

/**
 * Timetabled classes on a date matching a filter on TimetableEntry. Empty on holidays, days off and outside
 * semesters. Each has:
 *   status  'on', 'freed' (doesn't take place), 'closed' (its room is under maintenance) or 'booked' (its room is used by a booking)
 *   closed  its facilities under maintenance, from closedOn()
 *   holds   the facilities it really uses on this date
 */
async function classesOn(dateStr, filter = {}) {
  const { holiday, patternDay } = await describeDate(dateStr);
  if (holiday || !patternDay) return [];
  const semester = await semesterOn(dateStr);
  if (!semester) return [];
  const entries = await TimetableEntry.find({ ...filter, semesterId: semester._id, day: patternDay }).sort({ periodNo: 1 }).lean();
  if (!entries.length) return [];
  const names = entries.flatMap(facilitiesOf);
  const [cancellations, bookings, closures] = await Promise.all([
    ClassCancellation.find({ date: dateStr, entryId: { $in: entries.map((e) => e._id) } }).lean(),
    bookingsOf(names, dateStr),
    closedOn(names, dateStr),
  ]);
  const freed = new Set(cancellations.map((c) => String(c.entryId)));
  return entries.map((e) => {
    const closed = closures.filter((c) => facilitiesOf(e).includes(c.name));
    if (freed.has(String(e._id))) return { ...e, status: 'freed', holds: [], closed };
    const isClosed = (name) => closed.some((c) => c.name === name);
    const free = (name) => !isClosed(name) && !bookings.some((b) => b.facilityName === name && timesOverlap(b, PERIOD_TIMES[e.periodNo - 1]));
    const holds = facilitiesOf(e).filter(free);
    const status = holds.includes(e.facilityName) ? 'on' : (isClosed(e.facilityName) && 'closed') || 'booked';
    return { ...e, status, holds, closed };
  });
}

/** Only the classes that take place in their room on the date. */
async function activeClassesOn(dateStr, filter) {
  return (await classesOn(dateStr, filter)).filter((c) => c.status === 'on');
}

/** Whether a class, a period booking or an accepted event uses a facility at some moment of a time range. */
async function isTaken(facilityName, date, range, { exceptRequest = null } = {}) {
  const { startTime, endTime } = range;
  const periodNo = { $in: periodsDuring(range) };
  if (await FacilityRequest.exists({ _id: { $ne: exceptRequest }, ...ACCEPTED_EVENTS, facilityName, date, startTime: { $lt: endTime }, endTime: { $gt: startTime } })) return true;
  if (await Reservation.exists({ facilityName, date, periodNo })) return true;
  return (await classesOn(date, { ...usingFacility(facilityName), periodNo })).some((c) => c.holds.includes(facilityName));
}

/** Working dates from `from` to `to`: weekdays and special Saturdays, minus holidays, with their patternDay. */
async function workingDates(from, to) {
  if (from > to) return [];
  const range = { date: { $gte: from, $lte: to } };
  const [holidays, specials] = await Promise.all([HolidayDay.find(range).lean(), SpecialWorkingDay.find(range).lean()]);
  const holidaySet = new Set(holidays.map((h) => h.date));
  const saturdays = new Map(specials.map((s) => [s.date, s.followsDay || 0]));
  const result = [];
  for (let date = from; date <= to; date = time.addDays(date, 1)) {
    if (holidaySet.has(date)) continue;
    const day = time.dayOfWeek(date);
    if (day >= 1 && day <= 5) result.push({ date, patternDay: day });
    else if (saturdays.has(date)) result.push({ date, patternDay: saturdays.get(date) });
  }
  return result;
}

/** Dates from today on when a weekly class takes place. */
async function datesOfEntry(entry) {
  const semester = await Semester.findById(entry.semesterId).lean();
  if (!semester) return [];
  const dates = await workingDates(maxDate(time.todayStr(), semester.startDate), semester.endDate);
  return dates.filter((d) => d.patternDay === entry.day).map((d) => d.date);
}

/** The bookings that keep a weekly class out of its facilities on some of its coming dates, by date. */
async function bookingsOver(entry) {
  const dates = await datesOfEntry(entry);
  const bookings = await bookingsOf(facilitiesOf(entry), { $in: dates });
  return bookings
    .filter((b) => timesOverlap(b, PERIOD_TIMES[entry.periodNo - 1]))
    .sort((a, b) => a.date.localeCompare(b.date));
}

module.exports = {
  ACCEPTED_EVENTS,
  usingFacility,
  describeDate,
  semesterOn,
  closureOn,
  closedOn,
  assertOpen,
  classesOn,
  activeClassesOn,
  isTaken,
  workingDates,
  datesOfEntry,
  bookingsOver,
};
