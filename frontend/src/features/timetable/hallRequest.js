import { requestClassHall } from '../requests/api'

/**
 * Sends a student rep's request for a hall. slot: { semesterId, day, periodNo } or { date, periodNo }, with the
 * entryId of a weekly class that should move there.
 */
export async function sendHallRequest(toast, slot, { courseCode, facultyId, facilityName }) {
  await requestClassHall({ ...slot, courseCode, facultyId, facilityName })
  toast.success(`Request for ${facilityName} sent. ${slot.entryId ? 'The class moves there' : 'It is reserved'} once the administrator accepts.`)
}
