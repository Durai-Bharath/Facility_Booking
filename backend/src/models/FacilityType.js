const mongoose = require('mongoose');
const { KINDS } = require('../constants/facilityTypes');

/**
 * A facility type added by the admin; the built-in ones are in constants/facilityTypes.js.
 * Facilities, bookings and history refer to the key, which never changes. Names are unique, ignoring case.
 */
const facilityTypeSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  kind: { type: String, required: true, enum: Object.values(KINDS) },
});
facilityTypeSchema.index({ name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });

module.exports = mongoose.model('FacilityType', facilityTypeSchema);
