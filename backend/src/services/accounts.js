/** Creating, editing and deleting user accounts. */
const User = require('../models/User');
const Reservation = require('../models/Reservation');
const HallRequest = require('../models/HallRequest');
const Semester = require('../models/Semester');
const TimetableEntry = require('../models/TimetableEntry');
const AppError = require('../lib/AppError');
const time = require('../lib/campusTime');
const { hashPassword } = require('../lib/passwords');
const { ROLES } = require('../constants/roles');
const { resolveClass } = require('./classes');
const { cancelReset } = require('./passwordReset');
const schedule = require('./schedule');

const NO_CLASS = { programId: null, year: null, batch: '', classKey: '' };

/** The class fields stored on a user: set for student reps, empty for everyone else. */
async function classFieldsFor(role, fields) {
  if (role !== ROLES.STUDENT_REP) return NO_CLASS;
  const { programId, year, batch, classKey } = await resolveClass(fields);
  return { programId, year, batch, classKey };
}

/** Creates a user from validated registration fields (validators/schemas.js, auth.register). */
async function createUser({ userId, password, role, email, name, ...classChoice }) {
  if (await User.exists({ userId })) {
    throw new AppError(409, `A user with ID ${userId} already exists.`, { code: 'DUPLICATE' });
  }
  const classFields = await classFieldsFor(role, classChoice);
  return User.create({ userId, password: await hashPassword(password), role, email, name: name || '', ...classFields });
}

/** Changes a user's name, email or (student reps) class. The role and user ID never change. */
async function updateUser(userId, { name, email, program, year, batch }) {
  const user = await User.findOne({ userId });
  if (!user) throw AppError.notFound('User not found');
  if (name !== undefined) {
    if (user.role === ROLES.FACULTY && !name) throw AppError.badRequest('Faculty need a name: timetables list them by it');
    user.name = name;
  }
  if (email !== undefined && email !== user.email) {
    user.email = email;
    cancelReset(user); // a link sent to the old address must stop working
  }
  if (program !== undefined) {
    if (user.role !== ROLES.STUDENT_REP) throw AppError.badRequest('Only student reps belong to a class');
    user.set(await classFieldsFor(user.role, { program, year, batch }));
  }
  return user.save();
}

/**
 * Deletes a user (Q10): booking history is kept for auditing, future bookings are released and future
 * hall requests withdrawn. A faculty member who still teaches in a current or coming semester can't be
 * deleted: their classes belong to the class timetables and must be given to someone else first.
 */
async function deleteUser(userId) {
  const user = await User.findOne({ userId }).lean();
  if (!user) throw AppError.notFound('User not found');
  const today = time.todayStr();

  const openSemesters = await Semester.distinct('_id', { endDate: { $gte: today } });
  const classes = await TimetableEntry.countDocuments({ facultyId: userId, semesterId: { $in: openSemesters } });
  if (classes) {
    throw new AppError(409,
      `${user.name || userId} can't be deleted: still in class timetables (${classes} weekly ${classes === 1 ? 'class' : 'classes'}). Change or remove those classes first.`,
      { code: 'FACULTY_IN_TIMETABLE' });
  }

  const bookings = await Reservation.find({ bookedBy: userId, date: { $gte: today } }).lean();
  await Reservation.deleteMany({ _id: { $in: bookings.map((b) => b._id) } });
  for (const booking of bookings) await schedule.returnRoomToClass(booking);
  await HallRequest.updateMany(
    { userId, date: { $gte: today }, status: { $in: ['pending', 'accepted'] } },
    { status: 'withdrawn' },
  );
  await User.deleteOne({ userId });
}

module.exports = { createUser, updateUser, deleteUser };
