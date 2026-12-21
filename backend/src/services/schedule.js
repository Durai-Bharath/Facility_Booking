/**
 * Timetable patterns, timetable reservations and per-user week views.
 *
 * Sources of truth:
 *   Timetable/Period   – each faculty's weekly class pattern
 *   Enrollment         – who belongs to which course, per faculty (Q7: groups are per faculty)
 *   Reservation        – who uses which facility on which date and period
 * Derived:
 *   Weektable          – each user's Mon–Fri view, rebuilt here whenever its inputs change
 */
const User = require('../models/User');
const Weektable = require('../models/Weektable');
const Timetable = require('../models/Timetable');
const Period = require('../models/Period');
const Enrollment = require('../models/Enrollment');
const Reservation = require('../models/Reservation');
const SpecialWorkingDay = require('../models/SpecialWorkingDay');
const HolidayDay = require('../models/HolidayDay');
const time = require('../lib/campusTime');

const PERIOD_TIMES = [
  { startTime: '08:30', endTime: '09:20' },
  { startTime: '09:25', endTime: '10:15' },
  { startTime: '10:30', endTime: '11:20' },
  { startTime: '11:25', endTime: '12:15' },
  { startTime: '13:10', endTime: '14:00' },
  { startTime: '14:05', endTime: '14:55' },
  { startTime: '15:00', endTime: '15:50' },
  { startTime: '15:55', endTime: '16:45' },
];
const PERIODS_PER_DAY = 8;
const WEEKDAYS = [1, 2, 3, 4, 5];

const groupKey = (facultyId, courseCode) => `${facultyId}|${courseCode}`;

// ── Calendar ─────────────────────────────────────────────────────────────────

/**
 * How a date is scheduled: { holiday, patternDay } where patternDay is the weekday (1–5) whose timetable
 * applies, 0 for a special Saturday that follows no weekday, or null when the date isn't a working day.
 * Special Saturdays follow their `followsDay` timetable (Q8).
 */
async function describeDate(dateStr) {
  const [holiday, day] = [await HolidayDay.findOne({ date: dateStr }).lean(), time.dayOfWeek(dateStr)];
  if (day >= 1 && day <= 5) return { holiday, patternDay: day };
  if (day === 6) {
    const special = await SpecialWorkingDay.findOne({ date: dateStr }).lean();
    if (special) return { holiday, patternDay: special.followsDay || 0 };
  }
  return { holiday, patternDay: null };
}

// ── Patterns and course groups ───────────────────────────────────────────────

/**
 * Per-operation cache of timetables and enrollments, so rebuilding many users' views reads each
 * faculty timetable once.
 */
function createContext() {
  const facultyPeriods = new Map();
  const patterns = new Map();
  const groups = new Map();
  let allEnrollments = null;

  async function enrollments() {
    if (!allEnrollments) allEnrollments = await Enrollment.find({}).lean();
    return allEnrollments;
  }

  async function periodsOf(facultyId) {
    if (!facultyPeriods.has(facultyId)) {
      const timetable = await Timetable.findOne({ userId: facultyId }).lean();
      const periods = timetable?.periods?.length ? await Period.find({ _id: { $in: timetable.periods } }).lean() : [];
      facultyPeriods.set(facultyId, periods);
    }
    return facultyPeriods.get(facultyId);
  }

  /** Map `${day}-${periodNo}` → class { courseCode, staffName, facultyId, roomNo, lab, hasClassroom }. */
  async function patternOf(userId) {
    if (patterns.has(userId)) return patterns.get(userId);
    const pattern = new Map();
    const own = await periodsOf(userId);
    if (own.length) {
      for (const p of own) {
        if (!p.courseCode && p.free !== false) continue;
        pattern.set(`${p.day}-${p.periodNo}`, toClass(p, userId, p.staffName));
      }
    } else {
      for (const enrollment of await enrollments()) {
        const codes = new Set(
          enrollment.courses
            .filter((c) => c.students.includes(userId) || c.studentReps.includes(userId))
            .map((c) => c.courseCode),
        );
        if (!codes.size) continue;
        for (const p of await periodsOf(enrollment.facultyId)) {
          const key = `${p.day}-${p.periodNo}`;
          if (!p.courseCode || !codes.has(p.courseCode) || pattern.has(key)) continue;
          pattern.set(key, toClass(p, enrollment.facultyId, p.staffName || enrollment.staffName || enrollment.facultyId));
        }
      }
    }
    patterns.set(userId, pattern);
    return pattern;
  }

  /** The course groups (facultyId|courseCode) a user belongs to. */
  async function groupsOf(userId) {
    if (groups.has(userId)) return groups.get(userId);
    const result = new Set();
    for (const enrollment of await enrollments()) {
      for (const c of enrollment.courses) {
        if (enrollment.facultyId === userId || c.students.includes(userId) || c.studentReps.includes(userId)) {
          result.add(groupKey(enrollment.facultyId, c.courseCode));
        }
      }
    }
    for (const p of await periodsOf(userId)) {
      if (p.courseCode) result.add(groupKey(userId, p.courseCode));
    }
    groups.set(userId, result);
    return result;
  }

  /** Everyone in the given course groups: the faculty plus that faculty's students and reps for the course. */
  async function membersOf(keys) {
    const members = new Set();
    const all = await enrollments();
    for (const key of keys) {
      const [facultyId, courseCode] = key.split('|');
      members.add(facultyId);
      const course = all.find((e) => e.facultyId === facultyId)?.courses.find((c) => c.courseCode === courseCode);
      course?.students.forEach((id) => members.add(id));
      course?.studentReps.forEach((id) => members.add(id));
    }
    return members;
  }

  /** The faculty's own enrollment entry for a course (for its staff name). */
  async function courseOf(facultyId, courseCode) {
    const enrollment = (await enrollments()).find((e) => e.facultyId === facultyId);
    const course = enrollment?.courses.find((c) => c.courseCode === courseCode);
    return course ? { ...course, staffName: enrollment.staffName } : null;
  }

  return { periodsOf, patternOf, groupsOf, membersOf, courseOf, enrollments };
}

function toClass(p, facultyId, staffName) {
  return {
    courseCode: p.courseCode || '',
    staffName: staffName || '',
    facultyId: p.courseCode ? facultyId : '',
    roomNo: p.roomNo || '',
    lab: p.lab || '',
    hasClassroom: p.free === false && Boolean(p.roomNo || p.lab),
  };
}

// ── Views ────────────────────────────────────────────────────────────────────

/** Reservations a view needs for some dates: all bookings, and timetable classes cancelled by an admin. */
async function loadViewReservations(dates) {
  const rows = await Reservation.find({
    date: { $in: dates },
    $or: [{ source: 'booking' }, { source: 'timetable', cancelledAt: { $ne: null } }],
  }).lean();
  return {
    bookings: rows.filter((r) => r.source === 'booking'),
    cancelled: new Set(rows.filter((r) => r.source === 'timetable').map((r) => `${r.facultyId}|${r.date}|${r.periodNo}`)),
  };
}

/**
 * One user's 8 periods on a date: their class pattern for `patternDay`, minus classes an admin cancelled,
 * plus bookings they made or that belong to one of their course groups.
 */
async function buildDayPeriods(ctx, userId, dateStr, patternDay, reservations, viewDay = patternDay) {
  const pattern = patternDay ? await ctx.patternOf(userId) : new Map();
  const groups = await ctx.groupsOf(userId);
  const periods = [];
  for (let periodNo = 1; periodNo <= PERIODS_PER_DAY; periodNo += 1) {
    const period = {
      periodNo,
      day: viewDay,
      periodId: `${periodNo}-${viewDay}`,
      free: true,
      roomNo: '',
      lab: '',
      projector: '',
      courseCode: '',
      staffName: '',
      facultyId: '',
      ownBookings: [],
      ...PERIOD_TIMES[periodNo - 1],
    };
    const cls = pattern.get(`${patternDay}-${periodNo}`);
    if (cls) {
      Object.assign(period, { courseCode: cls.courseCode, staffName: cls.staffName, facultyId: cls.facultyId });
      const cancelled = reservations.cancelled.has(`${cls.facultyId}|${dateStr}|${periodNo}`);
      if (cls.hasClassroom && !cancelled) Object.assign(period, { roomNo: cls.roomNo, lab: cls.lab, free: false });
    }
    for (const r of reservations.bookings) {
      if (r.date !== dateStr || r.periodNo !== periodNo) continue;
      const mine = r.bookedBy === userId;
      if (!mine && !(r.courseCode && groups.has(groupKey(r.facultyId, r.courseCode)))) continue;
      if (r.type === 'projector') {
        if (!period.projector) period.projector = r.facilityName;
      } else if (!period.roomNo && !period.lab) {
        period[r.type === 'room' ? 'roomNo' : 'lab'] = r.facilityName;
        period.free = false;
      }
      if (!period.courseCode && r.courseCode) {
        Object.assign(period, { courseCode: r.courseCode, staffName: r.staffName, facultyId: r.facultyId });
      }
      if (mine) period.ownBookings.push(r.facilityName);
    }
    periods.push(period);
  }
  return periods;
}

/** One user's view of a single period on any working date (including special Saturdays). */
async function dayPeriod(ctx, userId, dateStr, patternDay, periodNo) {
  const reservations = await loadViewReservations([dateStr]);
  const periods = await buildDayPeriods(ctx, userId, dateStr, patternDay, reservations);
  return periods[periodNo - 1];
}

/** Week views are written in batches of this many users: one database call per batch, not per user. */
const VIEW_WRITE_BATCH = 500;

/** Rebuild and store the Mon–Fri views of these users for these weeks. */
async function rebuildViews(requestedIds, mondays, ctx = createContext()) {
  // Only users that still exist: course groups and bookings can name someone already deleted, and
  // a view written for them would never be cleaned up.
  const existing = new Set(await User.distinct('userId', { userId: { $in: requestedIds } }));
  const userIds = requestedIds.filter((id) => existing.has(id));
  if (!userIds.length) return;
  for (const monday of mondays) {
    const dates = WEEKDAYS.map((d) => time.dateInWeek(monday, d));
    const reservations = await loadViewReservations(dates);
    const weekStart = time.toStoredDate(monday);
    for (let i = 0; i < userIds.length; i += VIEW_WRITE_BATCH) {
      const views = [];
      for (const userId of userIds.slice(i, i + VIEW_WRITE_BATCH)) {
        const periods = [];
        for (const day of WEEKDAYS) {
          periods.push(...(await buildDayPeriods(ctx, userId, dates[day - 1], day, reservations)));
        }
        views.push({ userId, periods });
      }
      await upsertWeektables(weekStart, views);
    }
  }
}

/**
 * Writes through the driver, skipping Mongoose's per-field casting: the views are built complete by
 * buildDayPeriods (every schema field, right types), and casting 40 periods per view was most of the
 * time spent generating weeks (docs/IMPLEMENTATION_LOG.md, Phase 7).
 */
async function upsertWeektables(weekStart, views) {
  const write = () => Weektable.collection.bulkWrite(
    views.map(({ userId, periods }) => ({
      updateOne: { filter: { userId, weekStart }, update: { $set: { periods } }, upsert: true },
    })),
    { ordered: false },
  );
  try {
    await write();
  } catch (err) {
    // A concurrent rebuild inserted some of these views first; the same upserts are now updates.
    if (err.code !== 11000 && !err.writeErrors?.every((e) => e.code === 11000)) throw err;
    await write();
  }
}

/** Mondays (as date strings) of the weeks that have views, from the current week on. */
async function generatedMondays() {
  const starts = await Weektable.distinct('weekStart', { weekStart: { $gte: time.toStoredDate(time.currentMonday()) } });
  return starts.map(time.fromStoredDate).sort();
}

/** Rebuild these users' views for every generated week from now on. */
async function refreshUsers(userIds, ctx = createContext()) {
  const ids = [...new Set(userIds)].filter(Boolean);
  if (!ids.length) return;
  await rebuildViews(ids, await generatedMondays(), ctx);
}

// ── Timetable reservations ───────────────────────────────────────────────────

/**
 * Make the timetable reservations of these faculty on these dates match their timetables.
 * Rows that stay the same keep their cancellation; rows for removed classes are deleted.
 */
async function syncTimetableReservations(facultyIds, dates, ctx = createContext()) {
  if (!facultyIds.length || !dates.length) return;
  const desired = new Map();
  for (const date of dates) {
    const { patternDay } = await describeDate(date);
    if (!patternDay) continue;
    for (const facultyId of facultyIds) {
      for (const p of await ctx.periodsOf(facultyId)) {
        if (p.day !== patternDay || p.free !== false) continue;
        for (const [type, name] of [['room', p.roomNo], ['lab', p.lab]]) {
          if (!name) continue;
          const row = { facilityName: name, type, date, periodNo: p.periodNo, source: 'timetable', facultyId, courseCode: p.courseCode || '', staffName: p.staffName || '' };
          desired.set(`${facultyId}|${date}|${p.periodNo}|${type}|${name}|${row.courseCode}`, row);
        }
      }
    }
  }
  const existing = await Reservation.find({ source: 'timetable', facultyId: { $in: facultyIds }, date: { $in: dates } }).lean();
  const stale = [];
  for (const r of existing) {
    const key = `${r.facultyId}|${r.date}|${r.periodNo}|${r.type}|${r.facilityName}|${r.courseCode}`;
    if (desired.has(key)) desired.delete(key);
    else stale.push(r._id);
  }
  if (stale.length) await Reservation.deleteMany({ _id: { $in: stale } });
  if (desired.size) {
    try {
      await Reservation.insertMany([...desired.values()], { ordered: false });
    } catch (err) {
      // A concurrent sync inserted some of the same rows; the unique index kept one of each.
      if (err.code !== 11000 && !err.writeErrors?.every((e) => e.code === 11000)) throw err;
    }
  }
}

/** Dates from today on that have timetable reservations: weekdays of generated weeks plus special Saturdays. */
async function scheduledDates() {
  const today = time.todayStr();
  const weekdays = (await generatedMondays()).flatMap((m) => WEEKDAYS.map((d) => time.dateInWeek(m, d)));
  const saturdays = (await SpecialWorkingDay.find({ date: { $gte: today } }).lean()).map((s) => s.date);
  return [...new Set([...weekdays, ...saturdays])].filter((d) => d >= today).sort();
}

async function facultiesWithTimetables() {
  return Timetable.distinct('userId');
}

/**
 * After a faculty's timetable changed: resync their reservations and rebuild the views of everyone in
 * their courses. Returns existing bookings that now collide with one of their classes, so an admin can
 * resolve them (bookings are never cancelled automatically).
 */
async function applyTimetableChange(facultyId) {
  const ctx = createContext();
  const dates = await scheduledDates();
  await syncTimetableReservations([facultyId], dates, ctx);
  const members = await ctx.membersOf([...(await ctx.groupsOf(facultyId))]);
  members.add(facultyId);
  await refreshUsers([...members], ctx);

  const classes = await Reservation.find({ source: 'timetable', facultyId, date: { $in: dates }, cancelledAt: null }).lean();
  if (!classes.length) return [];
  const bookings = await Reservation.find({
    source: 'booking',
    $or: classes.map((c) => ({ facilityName: c.facilityName, date: c.date, periodNo: c.periodNo })),
  }).lean();
  return bookings.map((b) => ({ facilityName: b.facilityName, date: b.date, periodNo: b.periodNo, bookedBy: b.bookedBy }));
}

// ── Week generation ──────────────────────────────────────────────────────────

/**
 * Make sure every user has a view, and every faculty's classes are reserved, for each week from the
 * current one up to the week containing untilDate.
 */
async function ensureWeeks(untilDate) {
  const users = (await User.find({}, 'userId').lean()).map((u) => u.userId);
  const lastMonday = time.mondayOf(untilDate);
  const today = time.todayStr();
  const ctx = createContext();
  let created = 0;
  let skipped = 0;
  let faculties = null;

  for (let monday = time.currentMonday(); monday <= lastMonday; monday = time.addDays(monday, 7)) {
    const have = new Set(await Weektable.distinct('userId', { weekStart: time.toStoredDate(monday) }));
    const missing = users.filter((u) => !have.has(u));
    skipped += users.length - missing.length;
    if (!missing.length) continue;

    faculties = faculties || (await facultiesWithTimetables());
    const weekDates = [1, 2, 3, 4, 5, 6].map((d) => time.dateInWeek(monday, d)).filter((d) => d >= today);
    await syncTimetableReservations(faculties, weekDates, ctx);
    await rebuildViews(missing, [monday], ctx);
    created += missing.length;
  }
  return { created, skipped, users: users.length };
}

/** Ensure the week containing dateStr has been generated (used before booking into it). */
async function ensureWeekOf(dateStr) {
  const weekStart = time.weekStartOf(dateStr);
  if (!(await Weektable.exists({ weekStart }))) await ensureWeeks(dateStr);
}

module.exports = {
  PERIOD_TIMES,
  groupKey,
  describeDate,
  createContext,
  dayPeriod,
  rebuildViews,
  refreshUsers,
  generatedMondays,
  syncTimetableReservations,
  scheduledDates,
  facultiesWithTimetables,
  applyTimetableChange,
  ensureWeeks,
  ensureWeekOf,
};
