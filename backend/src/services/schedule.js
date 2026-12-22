/**
 * What happens on a date: the campus calendar and the timetabled classes that take place on it.
 *
 * Classes are worked out from the weekly timetable (TimetableEntry), the semester dates, the calendar
 * (holidays, special Saturdays) and the dates on which a class was freed (ClassCancellation). Nothing
 * is generated in advance, so a change to any of them applies at once.
 */
const Semester = require('../models/Semester');
const TimetableEntry = require('../models/TimetableEntry');
const ClassCancellation = require('../models/ClassCancellation');
const Reservation = require('../models/Reservation');
const SpecialWorkingDay = require('../models/SpecialWorkingDay');
const HolidayDay = require('../models/HolidayDay');
const time = require('../lib/campusTime');

const maxDate = (a, b) => (a > b ? a : b);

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

/**
 * Timetabled classes on a date matching a filter on TimetableEntry, each with `cancellation`
 * (null while the class uses its room). Empty on holidays, days off and outside semesters.
 */
async function classesOn(dateStr, filter = {}) {
  const { holiday, patternDay } = await describeDate(dateStr);
  if (holiday || !patternDay) return [];
  const semester = await semesterOn(dateStr);
  if (!semester) return [];
  const entries = await TimetableEntry.find({ ...filter, semesterId: semester._id, day: patternDay }).sort({ periodNo: 1 }).lean();
  if (!entries.length) return [];
  const cancellations = await ClassCancellation.find({ date: dateStr, entryId: { $in: entries.map((e) => e._id) } }).lean();
  const byEntry = new Map(cancellations.map((c) => [String(c.entryId), c]));
  return entries.map((e) => ({ ...e, cancellation: byEntry.get(String(e._id)) || null }));
}

/** Only the classes that use their room on the date. */
async function activeClassesOn(dateStr, filter) {
  return (await classesOn(dateStr, filter)).filter((c) => !c.cancellation);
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

/**
 * Bookings win over classes added later: on every date from today on when one of these entries' rooms is
 * already booked in that period, the class gives way ('booked') instead of using the room twice.
 * Call after anything that can put a class on a new date. Returns the bookings that were kept.
 */
async function yieldToBookings(filter = {}) {
  const today = time.todayStr();
  const kept = [];
  for (const semester of await Semester.find({ endDate: { $gte: today } }).lean()) {
    const entries = await TimetableEntry.find({ ...filter, semesterId: semester._id }).lean();
    if (!entries.length) continue;
    const from = maxDate(today, semester.startDate);
    const [bookings, days] = await Promise.all([
      Reservation.find({ facilityName: { $in: [...new Set(entries.map((e) => e.facilityName))] }, date: { $gte: from, $lte: semester.endDate } }).lean(),
      workingDates(from, semester.endDate),
    ]);
    const patternOf = new Map(days.map((d) => [d.date, d.patternDay]));
    const slotOf = (facility, day, periodNo) => `${facility}|${day}|${periodNo}`;
    const bySlot = new Map(entries.map((e) => [slotOf(e.facilityName, e.day, e.periodNo), e]));
    for (const b of bookings) {
      const entry = bySlot.get(slotOf(b.facilityName, patternOf.get(b.date), b.periodNo));
      if (!entry) continue;
      const already = await ClassCancellation.findOneAndUpdate(
        { entryId: entry._id, date: b.date },
        { $setOnInsert: { reason: 'booked', by: b.bookedBy } },
        { upsert: true, setDefaultsOnInsert: true },
      );
      if (already?.reason !== 'freed') kept.push({ facilityName: b.facilityName, date: b.date, periodNo: b.periodNo, bookedBy: b.bookedBy });
    }
  }
  return kept.sort((a, b) => a.date.localeCompare(b.date));
}

/** After a booking is released: the class that gave way to it gets its room back. */
async function returnRoomToClass({ facilityName, date, periodNo }) {
  const entries = await TimetableEntry.distinct('_id', { facilityName, periodNo });
  if (entries.length) await ClassCancellation.deleteMany({ entryId: { $in: entries }, date, reason: 'booked' });
}

module.exports = {
  describeDate,
  semesterOn,
  classesOn,
  activeClassesOn,
  workingDates,
  datesOfEntry,
  yieldToBookings,
  returnRoomToClass,
};
