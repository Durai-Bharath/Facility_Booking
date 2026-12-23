const mongoose = require('mongoose');
const { ALL_ROLES } = require('../constants/roles');

const userSchema = new mongoose.Schema({
  userId: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  role: { type: String, required: true, enum: ALL_ROLES },
  email: { type: String, required: true },
  // Display name, e.g. "Dr. John Doe". Required for new accounts; '' only on accounts from before that.
  name: { type: String, default: '' },
  // Student reps only: the class they represent. A class can have several reps.
  // classKey is derived from the other three (services/classes.js).
  programId: { type: mongoose.Schema.Types.ObjectId, ref: 'Program', default: null },
  year: { type: Number, default: null },
  batch: { type: String, default: '' },
  classKey: { type: String, default: '' },
  // Tokens issued before this moment (whole seconds) are rejected: set on every password change or reset.
  passwordChangedAt: { type: Date, default: null },
  // An outstanding "forgot password" link (services/passwordReset.js); absent when there is none.
  resetTokenHash: { type: String },
  resetTokenExpiresAt: { type: Date },
});
userSchema.index({ classKey: 1 });
userSchema.index({ resetTokenHash: 1 }, { sparse: true });

module.exports = mongoose.model('User', userSchema);
