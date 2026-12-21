const mongoose = require('mongoose');

/**
 * Audit trail of bookings and releases. Kept when a user is deleted (Q10): userIdText still names them.
 * usageDate is UTC midnight of the campus date the booking is for.
 */
const bookingHistorySchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  userIdText: { type: String, default: '' },
  periodId: { type: String, required: true },
  facility: {
    name: { type: String },
    type: { type: String },
    free: { type: Boolean },
  },
  usageDate: { type: Date, required: true },
  date: { type: Date, default: Date.now },
});
bookingHistorySchema.index({ userId: 1, date: -1 });
bookingHistorySchema.index({ usageDate: 1 });
// History page (newest first, paged; filtered by logged date or facility type): see docs/IMPLEMENTATION_LOG.md, Phase 7.
bookingHistorySchema.index({ date: -1, _id: -1 });
bookingHistorySchema.index({ 'facility.type': 1, date: -1, _id: -1 });

module.exports = mongoose.model('BookingHistory', bookingHistorySchema);
