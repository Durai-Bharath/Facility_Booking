/** Academic setup managed by the admin: programs (and their classes), courses and semesters. */
const express = require('express');
const router = express.Router();
const Course = require('../models/Course');
const Program = require('../models/Program');
const Semester = require('../models/Semester');
const TimetableEntry = require('../models/TimetableEntry');
const AppError = require('../lib/AppError');
const { auth, adminOnly } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const schemas = require('../validators/schemas');
const classes = require('../services/classes');
const { addCourses } = require('../services/courses');
const { yieldToBookings } = require('../services/schedule');

const S = schemas.academic;

// ─── Programs ────────────────────────────────────────────────────────────────

router.get('/programs', auth, async (req, res) => {
  res.json(await Program.find({}).sort({ name: 1 }).lean());
});

router.post('/programs', auth, adminOnly, validate(S.createProgram), async (req, res) => {
  res.status(201).json(await Program.create(req.body));
});

router.put('/programs/:id', auth, adminOnly, validate(S.updateProgram), async (req, res) => {
  res.json(await classes.updateProgram(req.params.id, req.body));
});

router.delete('/programs/:id', auth, adminOnly, validate(S.byId), async (req, res) => {
  await classes.deleteProgram(req.params.id);
  res.json({ message: 'Program deleted' });
});

// ─── Courses ─────────────────────────────────────────────────────────────────

router.get('/courses', auth, async (req, res) => {
  res.json(await Course.find({}).sort({ code: 1 }).lean());
});

router.post('/courses', auth, adminOnly, validate(S.createCourse), async (req, res) => {
  res.status(201).json(await Course.create(req.body));
});

// Adds the good rows and says why each other one was left out: { created: [code], failed: [{ code, reason }] }.
router.post('/courses/bulk', auth, adminOnly, validate(S.createCourses), async (req, res) => {
  res.json(await addCourses(req.body.courses));
});

// Only the name can change: timetables refer to the code.
router.put('/courses/:id', auth, adminOnly, validate(S.updateCourse), async (req, res) => {
  const course = await Course.findByIdAndUpdate(req.params.id, { name: req.body.name }, { returnDocument: 'after' });
  if (!course) throw AppError.notFound('Course not found');
  res.json(course);
});

router.delete('/courses/:id', auth, adminOnly, validate(S.byId), async (req, res) => {
  const course = await Course.findById(req.params.id);
  if (!course) throw AppError.notFound('Course not found');
  if (await TimetableEntry.exists({ courseCode: course.code })) {
    throw new AppError(409, `${course.code} can't be deleted: class timetables still use it.`, { code: 'COURSE_IN_USE' });
  }
  await course.deleteOne();
  res.json({ message: 'Course deleted' });
});

// ─── Semesters ───────────────────────────────────────────────────────────────

async function assertNoOverlap({ startDate, endDate }, excludeId = null) {
  const other = await Semester.findOne({ _id: { $ne: excludeId }, startDate: { $lte: endDate }, endDate: { $gte: startDate } }).lean();
  if (other) throw AppError.conflict(`These dates overlap ${other.name} (${other.startDate} to ${other.endDate})`);
}

router.get('/semesters', auth, async (req, res) => {
  res.json(await Semester.find({}).sort({ startDate: 1 }).lean());
});

router.post('/semesters', auth, adminOnly, validate(S.semester), async (req, res) => {
  await assertNoOverlap(req.body);
  res.status(201).json(await Semester.create(req.body));
});

// Classes follow the new dates at once. Bookings already made on added dates are kept.
router.put('/semesters/:id', auth, adminOnly, validate(S.updateSemester), async (req, res) => {
  await assertNoOverlap(req.body, req.params.id);
  const semester = await Semester.findByIdAndUpdate(req.params.id, req.body, { returnDocument: 'after' });
  if (!semester) throw AppError.notFound('Semester not found');
  await yieldToBookings({ semesterId: semester._id });
  res.json(semester);
});

router.delete('/semesters/:id', auth, adminOnly, validate(S.byId), async (req, res) => {
  const semester = await Semester.findById(req.params.id);
  if (!semester) throw AppError.notFound('Semester not found');
  if (await TimetableEntry.exists({ semesterId: semester._id })) {
    throw new AppError(409, `${semester.name} can't be deleted: it has class timetables.`, { code: 'SEMESTER_IN_USE' });
  }
  await semester.deleteOne();
  res.json({ message: 'Semester deleted' });
});

module.exports = router;
