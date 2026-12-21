/**
 * Phase 3 data migration: moves existing bookings into the `reservations` collection and puts stored
 * dates on the campus (IST) calendar. See docs/MIGRATION.md.
 *
 * Usage (from backend/):
 *   node scripts/migrate-phase3.js                       # dry run: reports what would change, writes nothing
 *   node scripts/migrate-phase3.js --confirm             # applies the migration
 *   ... --confirm --allow-production                     # required in addition for the production database
 *
 * Take a backup first (mongodump). Safe to run more than once: each step only changes what still needs it.
 *
 * Steps
 *   1. Weektable.weekStart and BookingHistory.usageDate → UTC midnight of their IST date
 *      (they were stored as midnight in whatever zone the server ran in). Duplicate week views are merged.
 *   2. BookingHistory.userIdText filled in, so history survives user deletion (Q10).
 *   3. Current and future bookings → booking reservations. Weekday bookings are read from the week views
 *      (anything that isn't the user's timetabled class), the booker from the latest booking history;
 *      Saturday bookings from booking history. Slots still held by two users keep the earliest booking
 *      and are reported (doubleBookedSlots).
 *   4. Timetabled classes → timetable reservations for generated weeks and special Saturdays.
 *   5. Period documents no longer referenced by any timetable are deleted.
 *   6. Indexes are created, then every week view from this week on is rebuilt.
 *   Requests with an unknown status, and overlapping accepted hall/auditorium requests, are reported only.
 */
const mongoose = require('mongoose');
const time = require('../src/lib/campusTime');

function models() {
  return {
    User: require('../src/models/User'),
    Weektable: require('../src/models/Weektable'),
    Timetable: require('../src/models/Timetable'),
    Period: require('../src/models/Period'),
    Reservation: require('../src/models/Reservation'),
    BookingHistory: require('../src/models/BookingHistory'),
    HallRequest: require('../src/models/HallRequest'),
    AuditoriumRequest: require('../src/models/AuditoriumRequest'),
    SpecialWorkingDay: require('../src/models/SpecialWorkingDay'),
  };
}

/** UTC midnight of the IST calendar date a legacy local-midnight Date was meant to be. */
const normalizeDate = (d) => time.toStoredDate(time.campusDateOf(d));

async function migrate({ apply = false, log = console.log } = {}) {
  const m = models();
  const schedule = require('../src/services/schedule');
  const report = { apply, weektablesNormalized: 0, weektablesMerged: 0, historyNormalized: 0, historyUserIdFilled: 0 };
  const today = time.todayStr();

  // 1. Dates ------------------------------------------------------------------------------------------
  const weektables = await m.Weektable.collection.find({}).toArray();
  const byKey = new Map();
  const duplicates = [];
  for (const wt of weektables) {
    const weekStart = normalizeDate(wt.weekStart);
    const key = `${wt.userId}|${weekStart.toISOString()}`;
    if (byKey.has(key)) duplicates.push(wt._id);
    else byKey.set(key, { ...wt, weekStart });
    if (weekStart.getTime() !== wt.weekStart.getTime()) report.weektablesNormalized += 1;
  }
  report.weektablesMerged = duplicates.length;

  const history = await m.BookingHistory.collection.find({}).toArray();
  const users = await m.User.collection.find({}, { projection: { userId: 1 } }).toArray();
  const userIdOf = new Map(users.map((u) => [String(u._id), u.userId]));
  for (const h of history) {
    const usageDate = normalizeDate(h.usageDate);
    if (usageDate.getTime() !== h.usageDate.getTime()) report.historyNormalized += 1;
    if (!h.userIdText && userIdOf.has(String(h.userId))) report.historyUserIdFilled += 1;
    h.usageDate = usageDate;
    h.userIdText = h.userIdText || userIdOf.get(String(h.userId)) || '';
  }

  // 3. Bookings → reservations (computed from the normalised data, current and future dates only) -----
  // Per slot, each user's newest history entry. Users whose newest entry is a booking still hold it.
  const perSlot = new Map(); // `${facility}|${date}|${periodNo}` → Map(userIdText → entry)
  for (const h of [...history].sort((a, b) => a.date - b.date)) {
    if (!h.facility?.name || !h.periodId) continue;
    const key = `${h.facility.name}|${time.fromStoredDate(h.usageDate)}|${Number(h.periodId.split('-')[0])}`;
    if (!perSlot.has(key)) perSlot.set(key, new Map());
    perSlot.get(key).set(h.userIdText || String(h.userId), h);
  }
  /** Users holding a slot, earliest booking first. */
  const holders = (key) =>
    [...(perSlot.get(key)?.values() || [])].filter((h) => h.facility.free === false).sort((a, b) => a.date - b.date);

  const ctx = schedule.createContext();
  const wanted = new Map();
  const doubleBooked = [];
  const want = (row) => {
    const key = `${row.facilityName}|${row.date}|${row.periodNo}`;
    if (wanted.has(key)) return;
    wanted.set(key, row);
    const others = holders(key).slice(1).map((h) => h.userIdText);
    if (others.length) doubleBooked.push({ facilityName: row.facilityName, date: row.date, periodNo: row.periodNo, kept: row.bookedBy, alsoBookedBy: others });
  };

  for (const wt of byKey.values()) {
    const monday = time.fromStoredDate(wt.weekStart);
    const pattern = await ctx.patternOf(wt.userId);
    for (const p of wt.periods || []) {
      const date = time.dateInWeek(monday, p.day);
      if (date < today) continue;
      const cls = pattern.get(`${p.day}-${p.periodNo}`);
      for (const [type, name] of [['room', p.roomNo], ['lab', p.lab], ['projector', p.projector]]) {
        if (!name) continue;
        if (cls?.hasClassroom && (cls.roomNo === name || cls.lab === name)) continue; // timetabled class
        const first = holders(`${name}|${date}|${p.periodNo}`)[0];
        const bookedBy = first?.userIdText || wt.userId;
        want({
          facilityName: name,
          type,
          date,
          periodNo: p.periodNo,
          source: 'booking',
          bookedBy,
          facultyId: p.courseCode && cls?.facultyId ? cls.facultyId : '',
          courseCode: p.courseCode && cls?.facultyId ? p.courseCode : '',
          staffName: p.staffName || '',
        });
      }
    }
  }
  for (const key of perSlot.keys()) {
    const [facilityName, date, periodNo] = key.split('|');
    const [first] = holders(key);
    if (date < today || time.dayOfWeek(date) !== 6 || !first) continue;
    want({ facilityName, type: first.facility.type, date, periodNo: Number(periodNo), source: 'booking', bookedBy: first.userIdText || null });
  }

  const existingBookings = await m.Reservation.find({ source: 'booking' }).lean();
  const existingKeys = new Set(existingBookings.map((r) => `${r.facilityName}|${r.date}|${r.periodNo}`));
  const newReservations = [...wanted.entries()].filter(([key]) => !existingKeys.has(key)).map(([, row]) => row);
  report.bookingReservations = newReservations.length;
  report.doubleBookedSlots = doubleBooked;

  // 5. Orphaned periods -------------------------------------------------------------------------------
  const referenced = new Set((await m.Timetable.collection.find({}).toArray()).flatMap((t) => t.periods.map(String)));
  const orphanPeriods = (await m.Period.collection.find({}, { projection: { _id: 1 } }).toArray())
    .map((p) => p._id)
    .filter((id) => !referenced.has(String(id)));
  report.orphanPeriods = orphanPeriods.length;

  // Report-only checks --------------------------------------------------------------------------------
  report.unknownRequestStatuses = [];
  report.overlappingAccepted = [];
  for (const [Model, field] of [[m.HallRequest, 'hallName'], [m.AuditoriumRequest, 'venue']]) {
    const all = await Model.collection.find({}, { projection: { pdf: 0 } }).toArray();
    for (const r of all) {
      if (!Model.STATUSES.includes(r.status)) report.unknownRequestStatuses.push({ id: String(r._id), status: r.status });
    }
    const accepted = all.filter((r) => r.status === 'accepted');
    for (let i = 0; i < accepted.length; i += 1) {
      for (let j = i + 1; j < accepted.length; j += 1) {
        const [a, b] = [accepted[i], accepted[j]];
        if (a[field] === b[field] && a.date === b.date && a.startTime < b.endTime && b.startTime < a.endTime) {
          report.overlappingAccepted.push({ [field]: a[field], date: a.date, ids: [String(a._id), String(b._id)] });
        }
      }
    }
  }

  if (!apply) {
    log('Dry run: nothing was written.');
    return report;
  }

  // Apply ---------------------------------------------------------------------------------------------
  if (duplicates.length) await m.Weektable.collection.deleteMany({ _id: { $in: duplicates } });
  for (const wt of byKey.values()) {
    await m.Weektable.collection.updateOne({ _id: wt._id }, { $set: { weekStart: wt.weekStart } });
  }
  for (const h of history) {
    await m.BookingHistory.collection.updateOne({ _id: h._id }, { $set: { usageDate: h.usageDate, userIdText: h.userIdText } });
  }
  if (orphanPeriods.length) await m.Period.collection.deleteMany({ _id: { $in: orphanPeriods } });

  for (const model of Object.values(m)) await model.syncIndexes();
  if (newReservations.length) await m.Reservation.insertMany(newReservations, { ordered: false });

  await schedule.syncTimetableReservations(await schedule.facultiesWithTimetables(), await schedule.scheduledDates());
  report.timetableReservations = await m.Reservation.countDocuments({ source: 'timetable' });

  const mondays = await schedule.generatedMondays();
  const viewUsers = (await m.User.find({}, 'userId').lean()).map((u) => u.userId);
  await schedule.rebuildViews(viewUsers, mondays);
  report.viewsRebuilt = viewUsers.length * mondays.length;
  log('Migration applied.');
  return report;
}

async function main() {
  const { loadConfig } = require('../src/config');
  const { describeMongoUri } = require('../src/db');
  const args = new Set(process.argv.slice(2));
  const config = loadConfig();
  const target = describeMongoUri(config.mongoUri);

  if (config.isProduction && !args.has('--allow-production')) {
    console.error(`Refusing to modify the PRODUCTION database (${target}) without --allow-production.`);
    process.exit(1);
  }
  await mongoose.connect(config.mongoUri);
  console.log(`Target: ${target} (${config.env})`);
  const report = await migrate({ apply: args.has('--confirm') });
  console.log(JSON.stringify(report, null, 2));
  if (!args.has('--confirm')) console.log('Re-run with --confirm to apply (take a backup first).');
  await mongoose.disconnect();
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}

module.exports = { migrate };
