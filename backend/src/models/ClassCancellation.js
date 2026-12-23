const mongoose = require('mongoose');

/** One date on which a weekly class doesn't take place: a rep of the class, its faculty member or an admin freed it. */
const classCancellationSchema = new mongoose.Schema(
  {
    entryId: { type: mongoose.Schema.Types.ObjectId, ref: 'TimetableEntry', required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    by: { type: String, default: '' },
  },
  { timestamps: true },
);
classCancellationSchema.index({ entryId: 1, date: 1 }, { unique: true });
classCancellationSchema.index({ date: 1 });

module.exports = mongoose.model('ClassCancellation', classCancellationSchema);
