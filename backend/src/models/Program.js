const mongoose = require('mongoose');

/**
 * A degree program, e.g. "BE CSE" with batches P, Q, N, or "ME CSE" without batches.
 * One class is a program + year + batch (services/classes.js).
 */
const programSchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true },
  years: { type: Number, required: true, min: 1, max: 6 },
  batches: { type: [String], default: [] },
});

module.exports = mongoose.model('Program', programSchema);
