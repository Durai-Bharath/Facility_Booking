const mongoose = require('mongoose');

/**
 * Who is using a room, lab or projector in one period on one date. The single source of truth for
 * availability (docs/DECISIONS.md, "Double-booking fix", Option A).
 *
 * source 'booking'   – made by a user. Unique per facility, date and period: the database itself
 *                      rejects a second booking of the same slot, including concurrent ones.
 * source 'timetable' – a timetabled class on that date, materialised from the faculty timetable.
 *                      Not covered by the unique index, because timetables may assign the same room
 *                      to two faculty (Q9). An admin cancelling the class for one date sets cancelledAt.
 *
 * facultyId + courseCode identify the course group a booking belongs to (Q7); both are empty for a
 * personal booking.
 */
const reservationSchema = new mongoose.Schema(
  {
    facilityName: { type: String, required: true },
    type: { type: String, required: true, enum: ['room', 'lab', 'projector'] },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    periodNo: { type: Number, required: true, min: 1, max: 8 },
    source: { type: String, required: true, enum: ['booking', 'timetable'] },
    bookedBy: { type: String, default: null },
    facultyId: { type: String, default: '' },
    courseCode: { type: String, default: '' },
    staffName: { type: String, default: '' },
    cancelledAt: { type: Date, default: null },
  },
  { timestamps: true },
);

reservationSchema.index(
  { facilityName: 1, date: 1, periodNo: 1 },
  { unique: true, partialFilterExpression: { source: 'booking' }, name: 'one_booking_per_slot' },
);
reservationSchema.index(
  { facultyId: 1, date: 1, periodNo: 1, type: 1, facilityName: 1, courseCode: 1 },
  { unique: true, partialFilterExpression: { source: 'timetable' }, name: 'one_row_per_class' },
);
reservationSchema.index({ date: 1, periodNo: 1 });
reservationSchema.index({ facultyId: 1, date: 1 });
reservationSchema.index({ bookedBy: 1, date: 1 });

module.exports = mongoose.model('Reservation', reservationSchema);
