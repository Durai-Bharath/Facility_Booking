import api from '../../lib/apiClient'

const body = res => res.data

/** Book or request a facility for an event. Resolves to { status }: 'accepted' for admins and faculty, 'pending' for CSEA. */
export const submitEvent = formData => api.post('/event-bookings', formData).then(body)
/** A student rep asks for a hall for their class: { periodNo, courseCode, facultyId, facilityName } and { date } or { semesterId, day }, with the entryId of a weekly class that should move there. */
export const requestClassHall = request => api.post('/class-requests', request).then(body)

/** The signed-in user's own event bookings and requests (the server scopes them). */
export const getMyRequests = () => api.get('/requests').then(body)
export const withdrawRequest = id => api.post(`/requests/${id}/withdraw`).then(body)
