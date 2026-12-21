/**
 * Request schemas for every endpoint, grouped by route module.
 * z.object() drops unknown keys (e.g. the `userId` older screens still send in bodies),
 * so only declared, validated fields ever reach the handlers and the database.
 */
const {
  z,
  text,
  optionalText,
  integer,
  date,
  time,
  periodId,
  objectId,
  userId,
  newUserId,
  role,
  facilityType,
  paging,
  bookableFacilityType,
  endAfterStart,
  endAfterStartIssue,
  userIdList,
} = require('./common');
const { daysFromToday } = require('../lib/campusTime');

const MAX_WEEKTABLE_DAYS_AHEAD = 400;

// ── Auth & users ─────────────────────────────────────────────────────────────

// bcrypt only uses the first 72 bytes of a password; same rule for registration, change and reset.
const newPassword = z.string().min(1, 'is required').max(72, 'must be at most 72 characters');

const auth = {
  login: { body: z.object({ userId: text(128), password: z.string().min(1, 'is required').max(128) }) },
  register: {
    body: z.object({
      userId: newUserId,
      password: newPassword,
      role,
      email: z.email('must be a valid email address').max(254),
    }),
  },
  changePassword: {
    body: z.object({ currentPassword: z.string().min(1, 'is required').max(128), newPassword }),
  },
  // Each entry is validated individually so one bad row is reported without rejecting the rest.
  registerBulk: {
    body: z.object({
      users: z
        .array(z.record(z.string(), z.unknown()))
        .min(1, 'must contain at least one user')
        .max(1000, 'may contain at most 1000 users'),
    }),
  },
};

const users = {
  byId: { params: z.object({ userId }) },
  bulkDelete: { body: z.object({ userIds: userIdList().min(1, 'must contain at least one user id') }) },
  resetPassword: { params: z.object({ userId }), body: z.object({ newPassword }) },
};

// ── Timetable & week periods ─────────────────────────────────────────────────

const timetablePeriod = z.object({
  periodNo: integer(1, 8),
  day: integer(1, 5),
  free: z.boolean().default(true),
  roomNo: optionalText(),
  courseCode: optionalText(30),
  staffName: optionalText(),
  lab: optionalText(),
  startTime: time,
  endTime: time,
});

const timetable = {
  weekPeriods: { query: z.object({ userId: userId.optional() }) },
  get: { query: z.object({ userId }) },
  replace: {
    body: z.object({
      userId,
      periods: z
        .array(timetablePeriod)
        .length(40, 'must contain exactly 40 periods (5 days × 8 periods)')
        .refine(
          (periods) => new Set(periods.map((p) => `${p.periodNo}-${p.day}`)).size === 40,
          'must contain each day/period combination exactly once',
        )
        // periodId is derived, never trusted from the client
        .transform((periods) => periods.map((p) => ({ ...p, periodId: `${p.periodNo}-${p.day}` }))),
    }),
  },
};

const history = {
  list: { query: z.object({ facilityName: optionalText(), facilityType: facilityType.optional(), date: date.optional(), ...paging }) },
};

// ── Bookings ─────────────────────────────────────────────────────────────────

const booking = {
  availability: { query: z.object({ periodId }) },
  bookRoom: {
    body: z.object({ periodId, roomName: text(), staffName: optionalText(), courseCode: optionalText(30), facultyId: userId.optional() }),
  },
  bookLab: {
    body: z.object({ periodId, labName: text(), staffName: optionalText(), courseCode: optionalText(30), facultyId: userId.optional() }),
  },
  bookProjector: { body: z.object({ periodId, projectorName: text() }) },
  freePeriod: { params: z.object({ periodId }) },
  availableByDate: { query: z.object({ date, slot: integer(0, 7) }) },
  bookByDate: { body: z.object({ date, slot: integer(0, 7), facility: text(), type: bookableFacilityType }) },
};

// ── Facilities ───────────────────────────────────────────────────────────────

// Descriptive details, shown to requesters (auditoriums, Q13).
const facilityDetails = {
  location: optionalText(200),
  capacity: integer(1, 100000).nullable().optional(),
  features: z.array(text(60)).max(20, 'may list at most 20 features').optional(),
};

const facilities = {
  create: { body: z.object({ name: text(), type: facilityType, bookable: z.boolean().optional(), ...facilityDetails }) },
  update: {
    params: z.object({ id: objectId }),
    body: z
      .object({ bookable: z.boolean().optional(), ...facilityDetails })
      .refine((v) => Object.values(v).some((x) => x !== undefined), { message: 'nothing to update' }),
  },
  remove: { params: z.object({ id: objectId }) },
};

// ── Hall & auditorium requests ───────────────────────────────────────────────

const hallStatuses = ['pending', 'accepted', 'rejected', 'withdrawn'];
const audiStatuses = ['pending', 'accepted', 'rejected', 'withdrawn'];

const requests = {
  createHall: {
    body: z
      .object({ hallName: text(), date, startTime: time, endTime: time, eventName: text(200) })
      .refine(endAfterStart, endAfterStartIssue),
  },
  listHall: {
    query: z.object({ status: z.enum(hallStatuses).optional(), userId: userId.optional() }),
  },
  filterHall: { query: z.object({ hallName: optionalText(), date: date.optional(), ...paging }) },
  hallSlots: { query: z.object({ hallName: text(), date }) },
  setHallStatus: {
    params: z.object({ id: objectId }),
    body: z.object({ status: z.enum(['accepted', 'rejected', 'withdrawn'], { error: 'must be accepted, rejected or withdrawn' }) }),
  },
  createAuditorium: {
    body: z
      .object({
        venue: text(),
        date,
        startTime: time,
        endTime: time,
        eventName: text(200),
        additionalInfo: optionalText(1000),
      })
      .refine(endAfterStart, endAfterStartIssue),
  },
  listAuditorium: {
    query: z.object({ status: z.enum(audiStatuses).optional(), userId: userId.optional() }),
  },
  setAuditoriumStatus: {
    params: z.object({ id: objectId }),
    body: z.object({ status: z.enum(['accepted', 'rejected', 'withdrawn'], { error: 'must be accepted, rejected or withdrawn' }) }),
  },
  withdraw: { params: z.object({ id: objectId }) },
  pdf: { params: z.object({ id: objectId }) },
};

// ── Enrollment ───────────────────────────────────────────────────────────────

const course = z.object({
  courseCode: text(30),
  courseName: text(200),
  lab: z.boolean(),
  studentReps: userIdList().default([]),
  students: userIdList().default([]),
});

const enrollment = {
  courses: { query: z.object({ userId: userId.optional() }) },
  upsert: {
    body: z.object({
      facultyId: userId,
      staffName: text(),
      courses: z.array(course).min(1, 'must contain at least one course').max(50, 'may contain at most 50 courses'),
    }),
  },
  updateMembers: {
    params: z.object({ facultyId: userId, courseCode: text(30) }),
    body: z.object({
      addStudents: userIdList().default([]),
      removeStudents: userIdList().default([]),
      addReps: userIdList().default([]),
      removeReps: userIdList().default([]),
    }),
  },
  remove: { params: z.object({ facultyId: userId }) },
};

// ── Admin: calendar, usage, weektables, overrides ────────────────────────────

const admin = {
  addHolidays: {
    body: z.object({
      dates: z.array(date).min(1, 'must contain at least one date').max(366, 'may contain at most 366 dates'),
      label: optionalText(),
    }),
  },
  dateParam: { params: z.object({ date }) },
  usageStatus: { query: z.object({ date }) },
  addSpecialDay: {
    body: z.object({ date, followsDay: integer(1, 5).nullable().optional(), label: optionalText() }),
  },
  generateWeektables: {
    body: z.object({
      tillDate: date.refine(
        (value) => daysFromToday(value) <= MAX_WEEKTABLE_DAYS_AHEAD,
        `must be within ${MAX_WEEKTABLE_DAYS_AHEAD} days from today`,
      ),
    }),
  },
  freeSlotPeriod: {
    body: z.object({ facilityName: text(), type: bookableFacilityType.optional(), date, periodNo: integer(1, 8), userId: userId.optional() }),
  },
  freeSlotHall: {
    body: z
      .object({ hallName: text(), date, startTime: time, endTime: time, userId })
      .refine(endAfterStart, endAfterStartIssue),
  },
};

module.exports = { auth, users, timetable, history, booking, facilities, requests, enrollment, admin };
