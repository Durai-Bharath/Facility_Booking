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
  objectId,
  userId,
  newUserId,
  role,
  facilityType,
  paging,
  endAfterStart,
  endAfterStartIssue,
  userIdList,
} = require('./common');
const { KINDS } = require('../constants/facilityTypes');
const { PERIODS_PER_DAY } = require('../constants/periods');
const { ROLES } = require('../constants/roles');

/** Why someone rejects or cancels what another person booked: optional, shown and emailed to that person. */
const reason = optionalText(300);

// ── Auth & users ─────────────────────────────────────────────────────────────

// bcrypt only uses the first 72 bytes of a password; same rule for registration, change and reset.
const newPassword = z.string().min(1, 'is required').max(72, 'must be at most 72 characters');

const email = z.email('must be a valid email address').max(254);
const year = integer(1, 6);
/** A batch such as "P", or '' for programs without batches. */
const batch = z.string().trim().max(20, 'must be at most 20 characters').regex(/^[A-Za-z0-9 -]*$/, 'may only contain letters, digits, spaces and -');

/** Everyone needs a name; student reps also need the class they represent. */
const newUser = z
  .object({
    userId: newUserId,
    password: newPassword,
    role,
    email,
    name: text(),
    program: optionalText(),
    year: z.preprocess((v) => (v === '' ? undefined : v), year.optional()),
    batch: batch.optional(),
  })
  .superRefine((user, ctx) => {
    if (user.role !== ROLES.STUDENT_REP) return;
    for (const field of ['program', 'year']) {
      if (!user[field]) ctx.addIssue({ code: 'custom', path: [field], message: 'is required for a student rep' });
    }
  });

const auth = {
  login: { body: z.object({ userId: text(128), password: z.string().min(1, 'is required').max(128) }) },
  register: { body: newUser },
  requestReset: { body: z.object({ userId }) },
  confirmReset: { body: z.object({ token: z.string().regex(/^[a-f\d]{64}$/, 'is not a valid reset link'), newPassword }) },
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
  update: {
    params: z.object({ userId }),
    body: z
      .object({ name: text().optional(), email: email.optional(), program: text().optional(), year: year.optional(), batch: batch.optional() })
      .refine((v) => v.program === undefined || v.year !== undefined, { message: 'is required with the program', path: ['year'] }),
  },
  resetPassword: { params: z.object({ userId }), body: z.object({ newPassword }) },
};

// ── Academic setup: programs, courses, semesters ─────────────────────────────

const batches = z
  .array(batch.min(1, 'must not be empty'))
  .max(20, 'may list at most 20 batches')
  .refine((list) => new Set(list).size === list.length, 'must not repeat a batch');
const byId = { params: z.object({ id: objectId }) };
const semesterBody = z
  .object({ name: text(), startDate: date, endDate: date })
  .refine((s) => s.endDate > s.startDate, { message: 'must be after the start date', path: ['endDate'] });

const newCourse = z.object({
  code: text(30).regex(/^[A-Za-z0-9 ._-]+$/, 'may only contain letters, digits, spaces and . _ -').transform((v) => v.toUpperCase()),
  name: text(200),
});

const academic = {
  byId,
  createProgram: { body: z.object({ name: text(), years: year, batches: batches.default([]) }) },
  updateProgram: { ...byId, body: z.object({ name: text().optional(), years: year.optional(), batches: batches.optional() }) },
  createCourse: { body: newCourse },
  // Each entry is validated individually so one bad row is reported without rejecting the rest.
  createCourses: {
    body: z.object({ courses: z.array(z.record(z.string(), z.unknown())).min(1, 'must contain at least one course').max(1000, 'may contain at most 1000 courses') }),
  },
  updateCourse: { ...byId, body: z.object({ name: text(200) }) },
  semester: { body: semesterBody },
  updateSemester: { ...byId, body: semesterBody },
};

// ── Class timetables ─────────────────────────────────────────────────────────

const classKey = z.string().regex(/^[a-f\d]{24}\|[1-6]\|[A-Za-z0-9 -]{0,20}$/i, 'is not a valid class');
const weekday = integer(1, 5);
const periodNo = integer(1, PERIODS_PER_DAY);
const equipment = z.array(text()).max(5, 'may list at most 5').refine((list) => new Set(list).size === list.length, 'must not repeat a name');
const classChoices = { courseCode: text(30), facultyId: userId, facilityName: text() };
const entryChoices = { ...classChoices, equipment: equipment.default([]) };
/** Either one date, or a weekday of a semester. */
const onceOrWeekly = { date: date.optional(), semesterId: objectId.optional(), day: weekday.optional() };
const isOnceOrWeekly = (v) => (v.date ? !v.semesterId && !v.day : Boolean(v.semesterId && v.day));
const onceOrWeeklyIssue = { message: 'is required, or a semester and a day', path: ['date'] };

const timetable = {
  byId,
  get: { query: z.object({ semesterId: objectId, classKey: classKey.optional() }) },
  options: { query: z.object({ ...onceOrWeekly, periodNo, excludeId: objectId.optional() }).refine(isOnceOrWeekly, onceOrWeeklyIssue) },
  create: { body: z.object({ semesterId: objectId, classKey: classKey.optional(), day: weekday, periodNo, ...entryChoices }) },
  update: { ...byId, body: z.object(entryChoices) },
  onDate: { ...byId, body: z.object({ date }) },
  free: { ...byId, body: z.object({ date, reason }) },
};

const history = {
  list: { query: z.object({ facilityName: optionalText(), facilityType: facilityType.optional(), date: date.optional(), ...paging }) },
};

// ── Bookings ─────────────────────────────────────────────────────────────────

const booking = {
  release: { ...byId, body: z.object({ reason }) },
  create: { body: z.object({ date, periodNo, facilityName: text(), courseCode: text(30).optional(), facultyId: userId.optional(), classKey: classKey.optional() }) },
  byId,
  myDay: { query: z.object({ date }) },
};

// ── Facilities ───────────────────────────────────────────────────────────────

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
      .object({ name: text().optional(), bookable: z.boolean().optional(), ...facilityDetails })
      .refine((v) => Object.values(v).some((x) => x !== undefined), { message: 'nothing to update' }),
  },
  remove: { params: z.object({ id: objectId }) },
  addMaintenance: {
    params: z.object({ id: objectId }),
    body: z.object({ from: date, to: date, reason: text(200) }).refine((v) => v.to >= v.from, { message: 'must not be before the first day', path: ['to'] }),
  },
  removeMaintenance: { params: z.object({ id: objectId, maintenanceId: objectId }) },
};

const facilityTypes = {
  create: { body: z.object({ name: text(50), kind: z.enum(Object.values(KINDS), { error: 'must be place, equipment or hall' }) }) },
  rename: { params: z.object({ id: objectId }), body: z.object({ name: text(50) }) },
  remove: { params: z.object({ id: objectId }) },
};

// ── Event bookings and requests ──────────────────────────────────────────────

const requestStatuses = ['pending', 'accepted', 'rejected', 'withdrawn'];

const requests = {
  createEvent: {
    body: z
      .object({ facilityName: text(), date, startTime: time, endTime: time, eventName: text(200) })
      .refine(endAfterStart, endAfterStartIssue),
  },
  createClass: { body: z.object({ ...onceOrWeekly, periodNo, ...classChoices, entryId: objectId.optional() }).refine(isOnceOrWeekly, onceOrWeeklyIssue)
    .refine((v) => !(v.date && v.entryId), { message: 'only goes with a weekly request', path: ['entryId'] }) },
  list: { query: z.object({ status: z.enum(requestStatuses).optional(), userId: userId.optional() }) },
  filter: { query: z.object({ facilityName: optionalText(), date: date.optional(), ...paging }) },
  setStatus: {
    ...byId,
    body: z.object({ status: z.enum(['accepted', 'rejected', 'withdrawn'], { error: 'must be accepted, rejected or withdrawn' }), reason }),
  },
  byId,
};

// ── Admin: calendar, usage, overrides ────────────────────────────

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
};

module.exports = { auth, users, timetable, academic, history, booking, facilities, facilityTypes, requests, admin };
