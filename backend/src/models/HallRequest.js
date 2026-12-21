const mongoose = require('mongoose');

const REQUEST_STATUSES = ['pending', 'accepted', 'rejected', 'withdrawn'];

const hallReqSchema = new mongoose.Schema({
  userId: { type: String, required: true },
  hallName: { type: String, required: true },
  startTime: { type: String, required: true },
  endTime: { type: String, required: true },
  eventName: { type: String, required: true },
  date: { type: String, required: true },
  pdf: { data: Buffer, contentType: String },
  bookedAt: { type: Date, default: Date.now },
  status: { type: String, enum: REQUEST_STATUSES, default: 'pending' },
});
hallReqSchema.index({ hallName: 1, date: 1, status: 1 });
hallReqSchema.index({ userId: 1, bookedAt: -1 });
// Admin lists (pending first-come order; history newest first) and the usage page (accepted on a date).
hallReqSchema.index({ status: 1, bookedAt: -1 });
hallReqSchema.index({ bookedAt: -1, _id: -1 });
hallReqSchema.index({ date: 1, status: 1 });

const HallRequest = mongoose.model('HallRequest', hallReqSchema);
HallRequest.STATUSES = REQUEST_STATUSES;
module.exports = HallRequest;
