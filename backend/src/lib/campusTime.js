/**
 * Campus calendar and clock (docs/DECISIONS.md Q15: IST only).
 *
 * Dates are plain 'YYYY-MM-DD' strings in campus time. When a Date object must be stored
 * (Weektable.weekStart, BookingHistory.usageDate) it is UTC midnight of that campus date, so the
 * value never depends on the server's own time zone.
 */
const CAMPUS_TIME_ZONE = 'Asia/Kolkata';

const dateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: CAMPUS_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const timeFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: CAMPUS_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** Campus calendar date of an instant. */
function campusDateOf(instant) {
  return dateFormatter.format(instant);
}

/** Today's campus date. */
function todayStr(now = new Date()) {
  return campusDateOf(now);
}

/** Minutes since campus midnight, now. */
function nowMinutes(now = new Date()) {
  const [h, m] = timeFormatter.format(now).split(':').map(Number);
  return h * 60 + m;
}

/** 'HH:MM' → minutes since midnight. */
function minutesOf(time) {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

/** UTC-midnight Date for a campus date string (the stored form). */
function toStoredDate(dateStr) {
  return new Date(`${dateStr}T00:00:00Z`);
}

/** Campus date string of a stored (UTC-midnight) Date. */
function fromStoredDate(date) {
  return date.toISOString().slice(0, 10);
}

/** 0 = Sunday … 6 = Saturday. */
function dayOfWeek(dateStr) {
  return toStoredDate(dateStr).getUTCDay();
}

function addDays(dateStr, days) {
  const d = toStoredDate(dateStr);
  d.setUTCDate(d.getUTCDate() + days);
  return fromStoredDate(d);
}

/** Whole days from today (campus) to dateStr; negative for the past. */
function daysFromToday(dateStr, now = new Date()) {
  return Math.round((toStoredDate(dateStr) - toStoredDate(todayStr(now))) / 86400000);
}

/** Monday of the week containing dateStr. */
function mondayOf(dateStr) {
  const day = dayOfWeek(dateStr);
  return addDays(dateStr, day === 0 ? -6 : 1 - day);
}

/** Stored weekStart (UTC midnight of the Monday) for the week containing dateStr. */
function weekStartOf(dateStr) {
  return toStoredDate(mondayOf(dateStr));
}

function currentMonday(now = new Date()) {
  return mondayOf(todayStr(now));
}

/** Date of weekday `day` (1 = Mon … 6 = Sat) in the week starting on mondayStr. */
function dateInWeek(mondayStr, day) {
  return addDays(mondayStr, day - 1);
}

/** True once the given campus date and time has been reached. */
function hasStarted(dateStr, startTime, now = new Date()) {
  const diff = daysFromToday(dateStr, now);
  if (diff !== 0) return diff < 0;
  return minutesOf(startTime) <= nowMinutes(now);
}

/** Minutes from now until a campus date and time; negative once it has passed. */
function minutesUntil(dateStr, startTime, now = new Date()) {
  return daysFromToday(dateStr, now) * 1440 + minutesOf(startTime) - nowMinutes(now);
}

/** The campus clock time now, 'HH:MM'. */
function clockTime(now = new Date()) {
  return timeFormatter.format(now);
}

module.exports = {
  CAMPUS_TIME_ZONE,
  campusDateOf,
  todayStr,
  nowMinutes,
  minutesOf,
  toStoredDate,
  fromStoredDate,
  dayOfWeek,
  addDays,
  daysFromToday,
  mondayOf,
  weekStartOf,
  currentMonday,
  dateInWeek,
  hasStarted,
  minutesUntil,
  clockTime,
};
