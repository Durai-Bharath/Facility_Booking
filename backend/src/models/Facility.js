const mongoose = require('mongoose');

const facilitySchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true },
  type: { type: String, required: true, enum: ['room', 'lab', 'projector', 'hall', 'auditorium'] },
  // Deprecated: from the original design, never read or updated since bookings moved to the
  // reservations collection (Phase 3). Kept so existing documents stay valid (docs/KNOWN_ISSUES.md).
  free: { type: Boolean, default: true },
  bookedBy: { type: String, default: '' },
  bookable: { type: Boolean, default: true },
  // Shown to requesters; used for auditoriums (Q13), optional for other types.
  location: { type: String, default: '' },
  capacity: { type: Number, default: null },
  features: { type: [String], default: [] },
});

module.exports = mongoose.model('Facility', facilitySchema);
