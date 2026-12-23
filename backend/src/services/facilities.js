const Facility = require('../models/Facility');
const Reservation = require('../models/Reservation');
const HallRequest = require('../models/HallRequest');
const Semester = require('../models/Semester');
const TimetableEntry = require('../models/TimetableEntry');
const AppError = require('../lib/AppError');
const { todayStr } = require('../lib/campusTime');
const { KINDS } = require('../constants/facilityTypes');
const { getType } = require('./facilityTypes');

const OPEN_REQUEST = { $in: ['pending', 'accepted'] };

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
    HallRequest.updateMany({ hallName: oldName }, { hallName: name }),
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

/** What still uses a facility from today on: bookings, weekly classes and open hall requests. */
async function futureUse(facility, today) {
  if ((await getType(facility.type)).kind === KINDS.HALL) {
    return { bookings: 0, classes: 0, requests: await HallRequest.countDocuments({ hallName: facility.name, date: { $gte: today }, status: OPEN_REQUEST }) };
  }
  const openSemesters = await Semester.distinct('_id', { endDate: { $gte: today } });
  const [bookings, classes] = await Promise.all([
    Reservation.countDocuments({ facilityName: facility.name, date: { $gte: today } }),
    TimetableEntry.countDocuments({ facilityName: facility.name, semesterId: { $in: openSemesters } }),
  ]);
  return { bookings, classes, requests: 0 };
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
      count(use.requests, 'pending or accepted request', 'pending or accepted requests'),
    ].filter(Boolean);
    throw new AppError(409,
      `${facility.name} can't be deleted: it still has ${parts.join(', ')}. Use "Stop bookings" instead, or free them first.`,
      { code: 'FACILITY_IN_USE', details: use });
  }
  await facility.deleteOne();
  return facility;
}

module.exports = { createFacility, updateFacility, deleteFacility };
