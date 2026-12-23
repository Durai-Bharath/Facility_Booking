const mongoose = require('mongoose');

/**
 * An academic booking: any facility for one period on one date, made by a user. Events are in FacilityRequest.
 * The unique index means the database itself refuses a second booking of the same slot, including
 * concurrent ones. Timetabled classes are not stored here: see TimetableEntry.
 */
const reservationSchema = new mongoose.Schema(
  {
    facilityName: { type: String, required: true },
    type: { type: String, required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    periodNo: { type: Number, required: true, min: 1, max: 8 },
    bookedBy: { type: String, required: true },
    // The class a student rep booked for, so its other reps see the booking; '' for everyone else.
    classKey: { type: String, default: '' },
    // What a student rep booked it for: an extra class of this course by this faculty member.
    courseCode: { type: String, default: '' },
    facultyId: { type: String, default: '' },
  },
  { timestamps: true },
);
reservationSchema.index({ facilityName: 1, date: 1, periodNo: 1 }, { unique: true, name: 'unique_slot' });
reservationSchema.index({ date: 1, periodNo: 1 });
reservationSchema.index({ bookedBy: 1, date: 1 });
reservationSchema.index({ facultyId: 1, date: 1 });

module.exports = mongoose.model('Reservation', reservationSchema);
