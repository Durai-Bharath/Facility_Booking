const mongoose = require('mongoose');

/**
 * One user's view of one week (Mon–Fri × 8 periods). A cache rebuilt by services/schedule.js from the
 * timetable, enrollment and reservations; never edited directly.
 * weekStart is UTC midnight of the campus Monday (lib/campusTime.js).
 */
const weektableSchema = new mongoose.Schema({
  userId: { type: String, required: true },
  periods: [
    {
      periodNo: { type: Number, required: true },
      day: { type: Number, required: true },
      periodId: { type: String, required: true },
      free: { type: Boolean, default: true },
      roomNo: { type: String, default: '' },
      courseCode: { type: String, default: '' },
      staffName: { type: String, default: '' },
      facultyId: { type: String, default: '' },
      lab: { type: String, default: '' },
      projector: { type: String, default: '' },
      ownBookings: { type: [String], default: [] },
      startTime: { type: String, default: '' },
      endTime: { type: String, default: '' },
    },
  ],
  weekStart: { type: Date, required: true },
});
weektableSchema.index({ userId: 1, weekStart: 1 }, { unique: true });
weektableSchema.index({ weekStart: 1 });

module.exports = mongoose.model('Weektable', weektableSchema);
