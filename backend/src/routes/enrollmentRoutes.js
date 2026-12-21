const express = require('express');
const router = express.Router();
const Enrollment = require('../models/Enrollment');
const Timetable = require('../models/Timetable');
const Period = require('../models/Period');
const { auth, adminOnly, scopedUserId } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const schemas = require('../validators/schemas');
const { regenerateWeektablesForUser } = require('../utils');

// GET the courses of a user (non-admins: always their own; admins may pass ?userId=)
//   faculty  → their own courses (courseCode, courseName, lab, staffName)
//   student/rep → all courses they appear in across any faculty enrollment
router.get('/courses', auth, validate(schemas.enrollment.courses), async (req, res) => {
  const userId = scopedUserId(req, req.query.userId);
  const facultyDoc = await Enrollment.findOne({ facultyId: userId });
  if (facultyDoc) {
    return res.json(facultyDoc.courses.map(c => ({
      courseCode: c.courseCode,
      courseName: c.courseName,
      lab: c.lab,
      staffName: facultyDoc.staffName,
    })));
  }

  // student / rep — collect all courses they appear in
  const docs = await Enrollment.find({
    $or: [{ 'courses.students': userId }, { 'courses.studentReps': userId }],
  });
  const result = [];
  for (const doc of docs) {
    for (const c of doc.courses) {
      if (c.students.includes(userId) || c.studentReps.includes(userId)) {
        result.push({
          courseCode: c.courseCode,
          courseName: c.courseName,
          lab: c.lab,
          staffName: doc.staffName,
        });
      }
    }
  }
  return res.json(result);
});

// GET all enrollment docs (admin)
router.get('/all', auth, adminOnly, async (req, res) => {
  try {
    res.json(await Enrollment.find({}));
  } catch {
    res.status(500).json({ error: 'Error fetching enrollments' });
  }
});

// GET propagation groups — one entry per (faculty, course) pair that has members
router.get('/course-groups', auth, adminOnly, async (req, res) => {
  try {
    const docs = await Enrollment.find({});
    const groups = [];
    for (const doc of docs) {
      for (const c of doc.courses) {
        groups.push({
          facultyId: doc.facultyId,
          staffName: doc.staffName,
          courseCode: c.courseCode,
          courseName: c.courseName,
          lab: c.lab,
          studentReps: c.studentReps,
          students: c.students,
        });
      }
    }
    res.json(groups);
  } catch {
    res.status(500).json({ error: 'Error fetching course groups' });
  }
});

// POST create or fully replace a faculty's enrollment
// Body: { facultyId, staffName, courses: [{ courseCode, courseName, lab, studentReps?, students? }] }
router.post('/', auth, adminOnly, validate(schemas.enrollment.upsert), async (req, res) => {
  const { facultyId, staffName, courses } = req.body;
  const doc = await Enrollment.findOneAndUpdate(
    { facultyId },
    { facultyId, staffName, courses },
    { upsert: true, new: true }
  );

  // Regenerate weektables for all members so their periods reflect the enrollment
  const memberIds = new Set();
  for (const c of courses) {
    c.studentReps.forEach(id => memberIds.add(id));
    c.students.forEach(id => memberIds.add(id));
  }
  for (const memberId of memberIds) {
    await regenerateWeektablesForUser(memberId);
  }

  res.json(doc);
});

// PATCH add/remove members from one specific course
// Body: { addStudents?, removeStudents?, addReps?, removeReps? }
router.patch('/:facultyId/courses/:courseCode', auth, adminOnly, validate(schemas.enrollment.updateMembers), async (req, res) => {
  const { facultyId, courseCode } = req.params;
  const { addStudents, removeStudents, addReps, removeReps } = req.body;
  const doc = await Enrollment.findOne({ facultyId });
  if (!doc) return res.status(404).json({ error: 'Enrollment not found' });
  const course = doc.courses.find(c => c.courseCode === courseCode);
  if (!course) return res.status(404).json({ error: 'Course not found' });

  addReps.forEach(id => { if (!course.studentReps.includes(id)) course.studentReps.push(id); });
  course.studentReps = course.studentReps.filter(id => !removeReps.includes(id));

  addStudents.forEach(id => { if (!course.students.includes(id)) course.students.push(id); });
  course.students = course.students.filter(id => !removeStudents.includes(id));

  await doc.save();

  // Regenerate for newly added members
  const newMembers = [...addStudents, ...addReps];
  for (const memberId of newMembers) {
    await regenerateWeektablesForUser(memberId);
  }

  res.json(doc);
});

// DELETE all enrollment for a faculty
router.delete('/:facultyId', auth, adminOnly, validate(schemas.enrollment.remove), async (req, res) => {
  const facultyId = req.params.facultyId;
  const enrollment = await Enrollment.findOne({ facultyId });
  if (!enrollment) return res.status(404).json({ error: 'Enrollment not found' });

  const memberIds = new Set();
  for (const course of enrollment.courses) {
    course.studentReps.forEach(id => memberIds.add(id));
    course.students.forEach(id => memberIds.add(id));
  }

  const timetable = await Timetable.findOne({ userId: facultyId });
  if (timetable) {
    await Period.deleteMany({ _id: { $in: timetable.periods } });
    await Timetable.deleteOne({ userId: facultyId });
  }

  await Enrollment.deleteOne({ facultyId });

  for (const memberId of memberIds) {
    await regenerateWeektablesForUser(memberId);
  }
  await regenerateWeektablesForUser(facultyId);

  res.json({ message: 'Enrollment deleted' });
});

module.exports = router;
