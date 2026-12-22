const mongoose = require('mongoose');

/**
 * A weekly class that does not use its room on one date.
 *   'freed'  – a rep of the class, its faculty member or an admin freed it
 *   'booked' – the room already had a booking on that date when the class was put in the timetable;
 *              removed again when that booking is released
 */
const classCancellationSchema = new mongoose.Schema(
  {
    entryId: { type: mongoose.Schema.Types.ObjectId, ref: 'TimetableEntry', required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    reason: { type: String, enum: ['freed', 'booked'], default: 'freed' },
    by: { type: String, default: '' },
  },
  { timestamps: true },
);
classCancellationSchema.index({ entryId: 1, date: 1 }, { unique: true });
classCancellationSchema.index({ date: 1 });

module.exports = mongoose.model('ClassCancellation', classCancellationSchema);
