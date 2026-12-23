/**
 * What a facility type is. Every type has one of these kinds, fixed when the type is added. All of them can be
 * booked for classes (by period) and for events (by time range).
 *   place      a room: has seats, one per person and period
 *   equipment  no seats; goes with a room, one of each type per person and period
 *   hall       like a place, but a student rep needs the admin's approval to use it for a class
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
