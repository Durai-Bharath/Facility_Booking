/**
 * Deleting a user (docs/DECISIONS.md Q10): booking history is kept for auditing, future bookings are
 * released and future requests withdrawn; personal data and timetables are removed.
 */
const User = require('../models/User');
const Weektable = require('../models/Weektable');
const Timetable = require('../models/Timetable');
const Period = require('../models/Period');
const Enrollment = require('../models/Enrollment');
const Reservation = require('../models/Reservation');
const HallRequest = require('../models/HallRequest');
const AuditoriumRequest = require('../models/AuditoriumRequest');
const time = require('../lib/campusTime');
const schedule = require('./schedule');

async function deleteUser(userId) {
  const user = await User.findOne({ userId }).lean();
  if (!user) return false;
  const today = time.todayStr();
  const ctx = schedule.createContext();

  // Everyone whose view shows something of this user's: their course groups and the groups of their bookings
  const bookings = await Reservation.find({ source: 'booking', bookedBy: userId, date: { $gte: today } }).lean();
  const groups = new Set([
    ...(await ctx.groupsOf(userId)),
    ...bookings.filter((b) => b.courseCode).map((b) => schedule.groupKey(b.facultyId, b.courseCode)),
  ]);
  const affected = await ctx.membersOf([...groups]);

  await Reservation.deleteMany({ _id: { $in: bookings.map((b) => b._id) } });
  await Reservation.deleteMany({ source: 'timetable', facultyId: userId, date: { $gte: today } });

  const timetable = await Timetable.findOne({ userId }).lean();
  if (timetable) {
    await Period.deleteMany({ _id: { $in: timetable.periods } });
    await Timetable.deleteOne({ userId });
  }
  await Enrollment.deleteOne({ facultyId: userId });
  await Enrollment.updateMany({}, { $pull: { 'courses.$[].students': userId, 'courses.$[].studentReps': userId } });

  const futureOpen = { userId, date: { $gte: today }, status: { $in: ['pending', 'accepted'] } };
  await HallRequest.updateMany(futureOpen, { status: 'withdrawn' });
  await AuditoriumRequest.updateMany(futureOpen, { status: 'withdrawn' });

  await Weektable.deleteMany({ userId });
  await User.deleteOne({ userId });

  affected.delete(userId);
  await schedule.refreshUsers([...affected]);
  return true;
}

module.exports = { deleteUser };
