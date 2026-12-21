/**
 * Booking rules for rooms, labs and projectors (docs/DECISIONS.md Q3, Q4, Q7).
 * Both booking pages (today's periods and date-based) go through book() and free().
 */
const Facility = require('../models/Facility');
const Reservation = require('../models/Reservation');
const BookingHistory = require('../models/BookingHistory');
const AppError = require('../lib/AppError');
const time = require('../lib/campusTime');
const schedule = require('./schedule');

/** How many days ahead each role may book or request (Q4). Today counts as day 0. */
const BOOKING_WINDOW_DAYS = { student_rep: 6 };
const DEFAULT_WINDOW_DAYS = 60;

function windowDays(role) {
  return BOOKING_WINDOW_DAYS[role] ?? DEFAULT_WINDOW_DAYS;
}

/**
 * Bookings and requests are for the future only (Q4b) and within the role's window (Q4).
 * startTime is the period's or event's start time on `date`.
 */
function assertBookable(role, date, startTime, now = new Date()) {
  if (time.hasStarted(date, startTime, now)) {
    throw AppError.badRequest(
      time.daysFromToday(date, now) < 0 ? 'This date is in the past' : 'This period has already started',
    );
  }
  const limit = windowDays(role);
  if (time.daysFromToday(date, now) > limit) {
    throw AppError.badRequest(
      role === 'student_rep'
        ? 'Student reps can book only for today and the next 6 days'
        : `Bookings can be made at most ${limit} days ahead`,
    );
  }
}

/** The weekday pattern that applies on a date, or a 400 when nothing can be booked that day. */
async function workingDayOrFail(date) {
  const { holiday, patternDay } = await schedule.describeDate(date);
  if (holiday) throw AppError.badRequest(`${date} is a holiday${holiday.label ? `: ${holiday.label}` : ''}`);
  if (patternDay === null) throw AppError.badRequest(`${date} is not a working day`);
  return patternDay;
}

/** Active reservations (bookings and uncancelled classes) at a date and period. */
function activeReservations(filter) {
  return Reservation.find({
    ...filter,
    $or: [{ source: 'booking' }, { source: 'timetable', cancelledAt: null }],
  }).lean();
}

/**
 * Which course group a booking spreads to (Q7). An explicit courseCode must be one of the user's own
 * courses; otherwise the class in that period (if any) decides. Returns null for a personal booking.
 */
async function resolveGroup(ctx, user, period, { courseCode, facultyId }) {
  if (!courseCode) {
    return period.courseCode && period.facultyId
      ? { facultyId: period.facultyId, courseCode: period.courseCode, staffName: period.staffName }
      : null;
  }
  const matches = [...(await ctx.groupsOf(user.userId))]
    .map((key) => key.split('|'))
    .filter(([f, c]) => c === courseCode && (!facultyId || f === facultyId));
  if (matches.length === 0) throw AppError.badRequest(`You are not part of course ${courseCode}`);
  if (matches.length > 1) {
    throw AppError.badRequest(`Course ${courseCode} is taught by more than one faculty; choose which one`);
  }
  const [groupFaculty] = matches[0];
  const course = await ctx.courseOf(groupFaculty, courseCode);
  return { facultyId: groupFaculty, courseCode, staffName: course?.staffName || '' };
}

async function recordHistory(user, { date, periodNo, patternDay, name, type, free }) {
  await BookingHistory.create({
    userId: user.id,
    userIdText: user.userId,
    periodId: `${periodNo}-${patternDay === 0 ? 6 : time.dayOfWeek(date)}`,
    usageDate: time.toStoredDate(date),
    facility: { name, type, free },
  });
}

async function refreshWeek(ctx, date, userIds) {
  const day = time.dayOfWeek(date);
  if (day < 1 || day > 5) return; // views only cover Mon–Fri
  await schedule.rebuildViews([...new Set(userIds)], [time.mondayOf(date)], ctx);
}

/**
 * Book a facility for the signed-in user. The database's unique index makes this safe against
 * concurrent bookings of the same slot: exactly one succeeds, the others get 409.
 */
async function book(user, { date, periodNo, facilityName, type, courseCode, facultyId }) {
  const patternDay = await workingDayOrFail(date);
  assertBookable(user.role, date, schedule.PERIOD_TIMES[periodNo - 1].startTime);
  if (!(await Facility.exists({ name: facilityName, type, bookable: true }))) {
    throw AppError.notFound(`No bookable ${type} named "${facilityName}"`);
  }
  await schedule.ensureWeekOf(date);

  const ctx = schedule.createContext();
  const period = await schedule.dayPeriod(ctx, user.userId, date, patternDay, periodNo);
  if (type === 'projector' && period.projector) throw AppError.conflict('You already have a projector in this period');
  if (type !== 'projector' && (period.roomNo || period.lab)) {
    throw AppError.conflict('You already have a room or lab in this period');
  }
  const group = await resolveGroup(ctx, user, period, { courseCode, facultyId });

  const takenByClass = await Reservation.exists({ source: 'timetable', facilityName, date, periodNo, cancelledAt: null });
  if (takenByClass) throw AppError.conflict(`${facilityName} is already booked for this period`);

  let reservation;
  try {
    reservation = await Reservation.create({
      facilityName,
      type,
      date,
      periodNo,
      source: 'booking',
      bookedBy: user.userId,
      facultyId: group?.facultyId || '',
      courseCode: group?.courseCode || '',
      staffName: group?.staffName || '',
    });
  } catch (err) {
    if (err.code === 11000) throw AppError.conflict(`${facilityName} is already booked for this period`);
    throw err;
  }

  try {
    const members = group ? await ctx.membersOf([schedule.groupKey(group.facultyId, group.courseCode)]) : new Set();
    await refreshWeek(ctx, date, [user.userId, ...members]);
    await recordHistory(user, { date, periodNo, patternDay, name: facilityName, type, free: false });
  } catch (err) {
    // Without updated views the booking would be invisible; undo it rather than leave it half-done.
    await Reservation.deleteOne({ _id: reservation._id });
    await refreshWeek(schedule.createContext(), date, [user.userId]).catch(() => {});
    throw err;
  }
  return reservation;
}

/** Release the signed-in user's own bookings in one period (Q3). */
async function free(user, { date, periodNo }) {
  const { patternDay } = await schedule.describeDate(date);
  const own = await Reservation.find({ source: 'booking', bookedBy: user.userId, date, periodNo }).lean();
  if (!own.length) {
    const ctx = schedule.createContext();
    const period = patternDay === null ? null : await schedule.dayPeriod(ctx, user.userId, date, patternDay, periodNo);
    if (period && (period.roomNo || period.lab || period.projector)) {
      throw AppError.forbidden(
        'You can only free bookings you made yourself. Ask an admin to free timetabled classes or other bookings.',
      );
    }
    throw AppError.badRequest('Nothing is booked for this period');
  }
  await Reservation.deleteMany({ _id: { $in: own.map((r) => r._id) } });

  const ctx = schedule.createContext();
  const groups = own.filter((r) => r.courseCode).map((r) => schedule.groupKey(r.facultyId, r.courseCode));
  await refreshWeek(ctx, date, [user.userId, ...(await ctx.membersOf(groups))]);
  for (const r of own) {
    await recordHistory(user, { date, periodNo, patternDay, name: r.facilityName, type: r.type, free: true });
  }
  return own.map((r) => ({ name: r.facilityName, type: r.type }));
}

/**
 * Admin override: release whatever occupies a facility in one period. A booking is deleted; a timetabled
 * class is cancelled for that date only. Returns the user ids to notify.
 */
async function adminRelease({ facilityName, date, periodNo }) {
  const rows = await activeReservations({ facilityName, date, periodNo });
  if (!rows.length) throw AppError.notFound(`${facilityName} isn't booked in period ${periodNo} on ${date}`);

  const bookings = rows.filter((r) => r.source === 'booking');
  const classes = rows.filter((r) => r.source === 'timetable');
  if (bookings.length) await Reservation.deleteMany({ _id: { $in: bookings.map((r) => r._id) } });
  if (classes.length) {
    await Reservation.updateMany({ _id: { $in: classes.map((r) => r._id) } }, { cancelledAt: new Date() });
  }

  const ctx = schedule.createContext();
  const groups = rows.filter((r) => r.courseCode).map((r) => schedule.groupKey(r.facultyId, r.courseCode));
  const owners = rows.map((r) => r.bookedBy || r.facultyId).filter(Boolean);
  await refreshWeek(ctx, date, [...owners, ...(await ctx.membersOf(groups))]);
  return { released: rows, notify: [...new Set(owners)] };
}

module.exports = {
  BOOKING_WINDOW_DAYS,
  DEFAULT_WINDOW_DAYS,
  windowDays,
  assertBookable,
  workingDayOrFail,
  activeReservations,
  book,
  free,
  adminRelease,
};
