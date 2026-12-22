const mongoose = require('mongoose');

/** The course list timetables pick from. The code is fixed once added: timetable entries refer to it. */
const courseSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true },
  name: { type: String, required: true },
});

module.exports = mongoose.model('Course', courseSchema);
