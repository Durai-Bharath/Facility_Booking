const mongoose = require('mongoose');

const REQUEST_STATUSES = ['pending', 'accepted', 'rejected', 'withdrawn'];

/**
 * An event booking, or a request the admin decides (services/requests.js). purpose:
 *   event  any facility for a time range on one date. While 'accepted' it occupies the facility.
 *   class  a student rep asks for a hall for their class, every week of a semester (weekly) or on one date.
 *          Accepting it creates (or, with an entryId, moves) the timetable entry or reservation that occupies the hall.
 */
const facilityRequestSchema = new mongoose.Schema({
  userId: { type: String, required: true },
  purpose: { type: String, enum: ['event', 'class'], required: true },
  facilityName: { type: String, required: true },
  facilityType: { type: String, required: true },
  date: { type: String, required() { return !this.weekly; } },
  startTime: { type: String, required: true },
  endTime: { type: String, required: true },
  status: { type: String, enum: REQUEST_STATUSES, default: 'pending' },
  bookedAt: { type: Date, default: Date.now },
  // Why it was rejected, or withdrawn by the admin. Optional.
  decisionReason: { type: String },
  // Events
  eventName: { type: String, required() { return this.purpose === 'event'; } },
  pdf: { data: Buffer, contentType: String },
  // Classes
  classKey: { type: String },
  courseCode: { type: String },
  facultyId: { type: String },
  periodNo: { type: Number },
  weekly: { type: Boolean, default: false },
  semesterId: { type: mongoose.Schema.Types.ObjectId, ref: 'Semester' },
  day: { type: Number },
  // Set when the hall replaces the facility (movesFrom) of a class that is already in the timetable.
  entryId: { type: mongoose.Schema.Types.ObjectId, ref: 'TimetableEntry' },
  movesFrom: { type: String },
});
facilityRequestSchema.index({ facilityName: 1, date: 1, status: 1 });
facilityRequestSchema.index({ userId: 1, bookedAt: -1 });
// Admin lists (pending first-come order; history newest first) and the use of facilities on a date.
facilityRequestSchema.index({ status: 1, bookedAt: -1 });
facilityRequestSchema.index({ bookedAt: -1, _id: -1 });
facilityRequestSchema.index({ date: 1, status: 1 });

const FacilityRequest = mongoose.model('FacilityRequest', facilityRequestSchema);
FacilityRequest.STATUSES = REQUEST_STATUSES;
module.exports = FacilityRequest;
