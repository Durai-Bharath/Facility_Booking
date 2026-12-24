const Facility = require('../models/Facility');
const Reservation = require('../models/Reservation');
const FacilityRequest = require('../models/FacilityRequest');
const Semester = require('../models/Semester');
const TimetableEntry = require('../models/TimetableEntry');
const ClassCancellation = require('../models/ClassCancellation');
const AppError = require('../lib/AppError');
const { todayStr } = require('../lib/campusTime');
const { facilityLock } = require('../lib/lock');
const { KINDS } = require('../constants/facilityTypes');
const { getType } = require('./facilityTypes');
const { ACCEPTED_EVENTS, usingFacility, datesOfEntry } = require('./schedule');
const { describeEntries } = require('./timetable');
const { namesOf } = require('./people');

/** Places and halls need a number of seats; equipment has none. 400 for a type that doesn't exist. */
async function checkCapacity(typeKey, capacity) {
  const type = await getType(typeKey);
  const hasSeats = type.kind !== KINDS.EQUIPMENT;
  if (hasSeats && !capacity) throw AppError.badRequest('Enter the capacity (number of seats)');
  if (!hasSeats && capacity) throw AppError.badRequest(`A ${type.name.toLowerCase()} has no capacity`);
}

async function createFacility({ name, type, bookable = true, location = '', capacity = null, features = [] }) {
  await checkCapacity(type, capacity);
  return Facility.create({ name, type, bookable, location, capacity, features });
}

/** Everything that refers to a facility by its name. History keeps the name used at the time. */
async function renameEverywhere(oldName, name) {
  await Promise.all([
    Reservation.updateMany({ facilityName: oldName }, { facilityName: name }),
    TimetableEntry.updateMany({ facilityName: oldName }, { facilityName: name }),
    TimetableEntry.updateMany({ equipment: oldName }, { $set: { 'equipment.$': name } }),
    FacilityRequest.updateMany({ facilityName: oldName }, { facilityName: name }),
    FacilityRequest.updateMany({ movesFrom: oldName }, { movesFrom: name }),
  ]);
}

/** Changes a facility's name, details or whether it can be booked. The type is fixed. */
async function updateFacility(id, changes) {
  const facility = await Facility.findById(id);
  if (!facility) throw AppError.notFound('Facility not found');
  if (changes.capacity !== undefined) await checkCapacity(facility.type, changes.capacity);
  const oldName = facility.name;
  facility.set(changes);
  await facility.save(); // a name already in use fails on the unique index (409)
  if (facility.name !== oldName) await renameEverywhere(oldName, facility.name);
  return facility;
}

/** What still uses a facility from today on: bookings, weekly classes, events and pending requests. */
async function futureUse({ name }, today) {
  const openSemesters = await Semester.distinct('_id', { endDate: { $gte: today } });
  const [bookings, classes, requests] = await Promise.all([
    Reservation.countDocuments({ facilityName: name, date: { $gte: today } }),
    TimetableEntry.countDocuments({ ...usingFacility(name), semesterId: { $in: openSemesters } }),
    FacilityRequest.countDocuments({
      facilityName: name,
      $or: [{ status: 'pending', weekly: true, semesterId: { $in: openSemesters } }, { status: 'pending', date: { $gte: today } }, { ...ACCEPTED_EVENTS, date: { $gte: today } }],
    }),
  ]);
  return { bookings, classes, requests };
}

const count = (n, one, many) => n && `${n} ${n === 1 ? one : many}`;

/**
 * Deletes a facility only when nothing uses it from today on (K6). Past bookings and history keep
 * the name. To retire a facility that is still in use, stop its bookings instead, or free them first.
 */
async function deleteFacility(id, now = new Date()) {
  const facility = await Facility.findById(id);
  if (!facility) throw AppError.notFound('Facility not found');

  const use = await futureUse(facility, todayStr(now));
  if (use.bookings || use.classes || use.requests) {
    const parts = [
      count(use.bookings, 'future booking', 'future bookings'),
      count(use.classes, 'weekly class', 'weekly classes'),
      count(use.requests, 'event or pending request', 'events or pending requests'),
    ].filter(Boolean);
    throw new AppError(409,
      `${facility.name} can't be deleted: it still has ${parts.join(', ')}. Use "Stop bookings" instead, or free them first.`,
      { code: 'FACILITY_IN_USE', details: use });
  }
  await facility.deleteOne();
  return facility;
}

/**
 * What is planned in a facility from `from` to `to`, soonest first: { bookings, requests, classes }. requests are
 * accepted events and pending requests; each class lists the `dates` it takes place on.
 */
async function plannedBetween(name, from, to) {
  const date = { $gte: from, $lte: to };
  const [bookings, requests, entries] = await Promise.all([
    Reservation.find({ facilityName: name, date }).sort({ date: 1, periodNo: 1 }).lean(),
    FacilityRequest.find({ facilityName: name, date, $or: [{ status: 'pending' }, ACCEPTED_EVENTS] }).select('-pdf').sort({ date: 1, startTime: 1 }).lean(),
    TimetableEntry.find(usingFacility(name)).sort({ day: 1, periodNo: 1 }).lean(),
  ]);
  const classes = [];
  for (const entry of await describeEntries(entries)) {
    const freed = await ClassCancellation.distinct('date', { entryId: entry._id });
    const dates = (await datesOfEntry(entry)).filter((d) => d >= from && d <= to && !freed.includes(d));
    if (dates.length) classes.push({ ...entry, dates });
  }
  const nameOf = await namesOf([...bookings.map((b) => b.bookedBy), ...requests.map((r) => r.userId)]);
  return {
    bookings: bookings.map((b) => ({ ...b, bookedByName: nameOf(b.bookedBy) })),
    requests: (await describeEntries(requests)).map((r) => ({ ...r, userName: nameOf(r.userId) })),
    classes,
  };
}

/**
 * Closes a facility for maintenance from the first to the last day. Nothing new can be booked on those dates.
 * Bookings, events and requests already there stay, as with holidays, and weekly classes go without it.
 * Returns { facility, planned }: what is affected.
 */
async function addMaintenance(id, { from, to, reason }) {
  if (from < todayStr()) throw AppError.badRequest('Maintenance can only start today or later');
  const facility = await Facility.findById(id).select('name').lean();
  if (!facility) throw AppError.notFound('Facility not found');
  const updated = await facilityLock(facility.name, () => Facility.findOneAndUpdate(
    { _id: id, maintenance: { $not: { $elemMatch: { from: { $lte: to }, to: { $gte: from } } } } },
    { $push: { maintenance: { $each: [{ from, to, reason }], $sort: { from: 1 } } } },
    { returnDocument: 'after' },
  ).lean());
  if (!updated) throw AppError.conflict(`${facility.name} already has maintenance on some of these dates. Remove that first.`);
  return { facility: updated, planned: await plannedBetween(updated.name, from, to) };
}

/** Removes maintenance, planned or under way: the facility is open again on those dates. */
async function removeMaintenance(id, maintenanceId) {
  const updated = await Facility.findOneAndUpdate({ _id: id, 'maintenance._id': maintenanceId }, { $pull: { maintenance: { _id: maintenanceId } } }, { returnDocument: 'after' }).lean();
  if (!updated) throw AppError.notFound('This maintenance no longer exists');
  return updated;
}

module.exports = { createFacility, updateFacility, deleteFacility, addMaintenance, removeMaintenance };
