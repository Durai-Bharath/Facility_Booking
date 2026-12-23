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
    // The class it is for, so the class's reps see the booking. Always set for student reps; '' when faculty or an admin named none.
    classKey: { type: String, default: '' },
    // An extra class of this course (optional for faculty and admins), by this faculty member (student reps only).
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
