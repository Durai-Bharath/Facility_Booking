const Facility = require('../models/Facility');
const Reservation = require('../models/Reservation');
const HallRequest = require('../models/HallRequest');
const AuditoriumRequest = require('../models/AuditoriumRequest');
const AppError = require('../lib/AppError');
const { todayStr } = require('../lib/campusTime');

const OPEN_REQUEST = { $in: ['pending', 'accepted'] };

/** What still uses a facility from today on: bookings, timetabled classes and open requests. */
async function futureUse(facility, today) {
  if (facility.type === 'hall') {
    return { bookings: 0, classes: 0, requests: await HallRequest.countDocuments({ hallName: facility.name, date: { $gte: today }, status: OPEN_REQUEST }) };
  }
  if (facility.type === 'auditorium') {
    return { bookings: 0, classes: 0, requests: await AuditoriumRequest.countDocuments({ venue: facility.name, date: { $gte: today }, status: OPEN_REQUEST }) };
  }
  const base = { facilityName: facility.name, date: { $gte: today } };
  const [bookings, classes] = await Promise.all([
    Reservation.countDocuments({ ...base, source: 'booking' }),
    Reservation.countDocuments({ ...base, source: 'timetable', cancelledAt: null }),
  ]);
  return { bookings, classes, requests: 0 };
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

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
      use.bookings && plural(use.bookings, 'future booking'),
      use.classes && plural(use.classes, 'timetabled class'),
      use.requests && plural(use.requests, 'pending or accepted request'),
    ].filter(Boolean);
    throw new AppError(409,
      `${facility.name} can't be deleted: it still has ${parts.join(', ')}. Use "Stop bookings" instead, or free them first.`,
      { code: 'FACILITY_IN_USE', details: use });
  }
  await facility.deleteOne();
  return facility;
}

module.exports = { deleteFacility };
