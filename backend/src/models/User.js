const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  userId: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  role: {
    type: String,
    required: true,
    enum: ['student', 'student_rep', 'faculty', 'secretary', 'admin']
  },
  email: { type: String, required: true },
  // Tokens issued before this moment (whole seconds) are rejected: set on every password change or reset.
  passwordChangedAt: { type: Date, default: null },
});

module.exports = mongoose.model('User', userSchema);
