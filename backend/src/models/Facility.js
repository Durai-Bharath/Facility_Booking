const mongoose = require('mongoose');

const facilitySchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true },
  // A type key: built in (constants/facilityTypes.js) or added by the admin (FacilityType).
  type: { type: String, required: true },
  // Deprecated: from the original design, never read or updated since bookings moved to the
  // reservations collection (Phase 3). Kept so existing documents stay valid (docs/KNOWN_ISSUES.md).
  free: { type: Boolean, default: true },
  bookedBy: { type: String, default: '' },
  bookable: { type: Boolean, default: true },
  location: { type: String, default: '' },
  // Seats. Places and halls only; equipment has none.
  capacity: { type: Number, default: null },
  features: { type: [String], default: [] },
});

module.exports = mongoose.model('Facility', facilitySchema);
