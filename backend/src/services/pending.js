/** Requests waiting for the admin: how many compete for a slot, and what happens when it is booked. */
const FacilityRequest = require('../models/FacilityRequest');
const TimetableEntry = require('../models/TimetableEntry');
const time = require('../lib/campusTime');
const schedule = require('./schedule');

/** Pending requests for some facility on a date, as { facilityName, startTime, endTime }. Weekly ones count on each of their dates. */
async function pendingOn(date) {
  const [{ holiday, patternDay }, semester] = await Promise.all([schedule.describeDate(date), schedule.semesterOn(date)]);
  const weekly = !holiday && patternDay && semester ? [{ weekly: true, semesterId: semester._id, day: patternDay }] : [];
  return FacilityRequest.find({ status: 'pending', $or: [{ date }, ...weekly] }).select('facilityName startTime endTime -_id').sort({ startTime: 1 }).lean();
}

/** Pending requests for some facility in one weekly period: weekly ones only, as those compete for the timetable. */
function pendingInWeek({ semesterId, day, periodNo }) {
  return FacilityRequest.find({ status: 'pending', weekly: true, semesterId, day, periodNo }).select('facilityName startTime endTime -_id').lean();
}

const isBlocked = (r) => (r.weekly
  ? TimetableEntry.exists({ semesterId: r.semesterId, day: r.day, periodNo: r.periodNo, ...schedule.usingFacility(r.facilityName) })
  : schedule.isTaken(r.facilityName, r.date, r));

/** What a requester whose request was rejected automatically reads in My Requests. */
const OVERRIDDEN = 'The facility was booked by someone else for an overlapping time.';

/**
 * Direct bookings win over pending requests: rejects the pending requests for these facilities that can no longer
 * be accepted, and returns them so the requesters can be told. Call after a facility was booked or timetabled,
 * under its lock.
 */
async function rejectBlocked(facilityNames) {
  const pending = await FacilityRequest.find({
    facilityName: { $in: facilityNames }, status: 'pending', $or: [{ weekly: true }, { date: { $gte: time.todayStr() } }],
  }).select('-pdf').lean();
  const rejected = [];
  for (const request of pending) {
    if (!(await isBlocked(request))) continue;
    const updated = await FacilityRequest.findOneAndUpdate({ _id: request._id, status: 'pending' }, { status: 'rejected', decisionReason: OVERRIDDEN }, { returnDocument: 'after' }).select('-pdf').lean();
    if (updated) rejected.push(updated);
  }
  return rejected;
}

module.exports = { pendingOn, pendingInWeek, rejectBlocked };
