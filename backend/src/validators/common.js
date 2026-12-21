const { z } = require('zod');
const { ALL_ROLES } = require('../constants/roles');

// Short, human-readable messages; the validate middleware prefixes them with the field name.
z.config({
  customError: (issue) => {
    if (issue.code === 'invalid_type') {
      return issue.input === undefined || issue.input === null ? 'is required' : `must be ${article(issue.expected)}`;
    }
    return undefined; // zod default
  },
});

function article(expected) {
  return /^[aeiou]/.test(expected) ? `an ${expected}` : `a ${expected}`;
}

function isRealCalendarDate(value) {
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** Required, trimmed, non-empty text with a maximum length. */
const text = (max = 100) => z.string().trim().min(1, 'is required').max(max, `must be at most ${max} characters`);

/** Optional text; empty strings are kept as '' (several screens send them). */
const optionalText = (max = 100) => z.string().trim().max(max, `must be at most ${max} characters`).optional();

/** An integer sent either as a JSON number or as a numeric string (query strings, form fields). */
const integer = (min, max) =>
  z
    .union([z.number(), z.string().trim().regex(/^-?\d+$/, 'must be a whole number').transform(Number)])
    .pipe(z.number().int('must be a whole number').min(min, `must be at least ${min}`).max(max, `must be at most ${max}`));

const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'must be a date in YYYY-MM-DD format')
  .refine(isRealCalendarDate, 'is not a valid calendar date');

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'must be a time in HH:MM (24-hour) format');

/** Weekday period id "<periodNo 1-8>-<day 1-5>". */
const periodId = z.string().regex(/^[1-8]-[1-5]$/, 'must look like "<period 1-8>-<day 1-5>", e.g. "3-2"');

/** Paging for long lists: ?limit= (1–500, default 100) and ?skip=. The total is sent as X-Total-Count. */
const MAX_PAGE_SIZE = 500;
const paging = {
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(100),
  skip: z.coerce.number().int().min(0).default(0),
};

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'is not a valid id');

/** Existing user ids (lookups, references). */
const userId = text(64);

/** New user ids: letters, digits and . _ - @ only. */
const newUserId = userId.regex(/^[A-Za-z0-9._@-]+$/, 'may only contain letters, digits and . _ - @');

const role = z.enum(ALL_ROLES, { error: `must be one of: ${ALL_ROLES.join(', ')}` });

const facilityType = z.enum(['room', 'lab', 'projector', 'hall', 'auditorium'], { error: 'must be room, lab, projector, hall or auditorium' });
const bookableFacilityType = z.enum(['room', 'lab', 'projector'], { error: 'must be room, lab or projector' });

/** Refinement: endTime must be after startTime (both HH:MM). */
const endAfterStart = (value) => value.endTime > value.startTime;
const endAfterStartIssue = { message: 'must be after the start time', path: ['endTime'] };

const userIdList = (max = 1000) => z.array(userId).max(max, `may contain at most ${max} entries`);

module.exports = {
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
  MAX_PAGE_SIZE,
  bookableFacilityType,
  endAfterStart,
  endAfterStartIssue,
  userIdList,
  isRealCalendarDate,
};
