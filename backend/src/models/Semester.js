const mongoose = require('mongoose');

/** Timetabled classes take place from startDate to endDate (inclusive). Semesters never overlap. */
const semesterSchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true },
  startDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  endDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
});
semesterSchema.index({ startDate: 1, endDate: 1 });

module.exports = mongoose.model('Semester', semesterSchema);
