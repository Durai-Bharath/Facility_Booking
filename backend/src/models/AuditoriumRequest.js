const mongoose = require('mongoose');

const REQUEST_STATUSES = ['pending', 'accepted', 'rejected', 'withdrawn'];

const audiReqSchema = new mongoose.Schema({
  userId: { type: String, required: true },
  venue: { type: String, required: true },
  startTime: { type: String, required: true },
  endTime: { type: String, required: true },
  eventName: { type: String, required: true },
  additionalInfo: { type: String },
  date: { type: String, required: true },
  pdf: { data: Buffer, contentType: String },
  bookedAt: { type: Date, default: Date.now },
  status: { type: String, enum: REQUEST_STATUSES, default: 'pending' },
});
audiReqSchema.index({ venue: 1, date: 1, status: 1 });
audiReqSchema.index({ userId: 1, bookedAt: -1 });
// Admin list (pending) and the usage page (accepted on a date).
audiReqSchema.index({ status: 1, bookedAt: -1 });
audiReqSchema.index({ date: 1, status: 1 });

const AuditoriumRequest = mongoose.model('AuditoriumRequest', audiReqSchema);
AuditoriumRequest.STATUSES = REQUEST_STATUSES;
module.exports = AuditoriumRequest;
