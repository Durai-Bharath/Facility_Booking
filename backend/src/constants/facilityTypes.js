/**
 * How a facility type is booked. Every type has one of these kinds, fixed when the type is added:
 *   place      a room: booked by period, has seats, can be used in class timetables, one per person and period
 *   equipment  booked by period, no seats, one of each type per person and period
 *   hall       booked for a time range; CSEA and student reps need the admin's approval
 */
const KINDS = Object.freeze({ PLACE: 'place', EQUIPMENT: 'equipment', HALL: 'hall' });

/** Always there. The admin adds more types, stored in the facilitytypes collection. */
const BUILT_IN_TYPES = Object.freeze([
  { key: 'room', name: 'Classroom', kind: KINDS.PLACE },
  { key: 'lab', name: 'Laboratory', kind: KINDS.PLACE },
  { key: 'projector', name: 'Projector', kind: KINDS.EQUIPMENT },
  { key: 'hall', name: 'Seminar hall', kind: KINDS.HALL },
].map(Object.freeze));

module.exports = { KINDS, BUILT_IN_TYPES };
