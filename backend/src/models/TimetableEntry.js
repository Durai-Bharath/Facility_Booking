const mongoose = require('mongoose');

/**
 * One weekly class: a course taught to one class by one faculty member in one room or lab, every
 * week of the semester on `day` (1 = Mon … 5 = Fri) in period `periodNo`.
 * A class may have several entries in the same period (electives, lab batches).
 * The unique indexes make the database itself refuse a room or a faculty member used twice.
 */
const timetableEntrySchema = new mongoose.Schema(
  {
    semesterId: { type: mongoose.Schema.Types.ObjectId, ref: 'Semester', required: true },
    classKey: { type: String, required: true },
    day: { type: Number, required: true, min: 1, max: 5 },
    periodNo: { type: Number, required: true, min: 1, max: 8 },
    courseCode: { type: String, required: true },
    facultyId: { type: String, required: true },
    facilityName: { type: String, required: true },
    facilityType: { type: String, required: true, enum: ['room', 'lab'] },
  },
  { timestamps: true },
);
timetableEntrySchema.index({ semesterId: 1, day: 1, periodNo: 1, facilityName: 1 }, { unique: true, name: 'one_class_per_place' });
timetableEntrySchema.index({ semesterId: 1, day: 1, periodNo: 1, facultyId: 1 }, { unique: true, name: 'one_class_per_faculty' });
timetableEntrySchema.index({ semesterId: 1, classKey: 1 });
timetableEntrySchema.index({ facilityName: 1 });

module.exports = mongoose.model('TimetableEntry', timetableEntrySchema);
