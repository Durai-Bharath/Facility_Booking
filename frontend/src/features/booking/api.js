import api from '../../lib/apiClient'

// Calls behind the booking pages. Each returns the response body. The server takes the acting user
// from the login token, so no userId is sent.
const body = res => res.data

export const getSpecialDays = () => api.get('/admin/special-days').then(body)
export const getBookableDates = () => api.get('/admin/available-week-dates').then(body)
export const getFacilityTypes = () => api.get('/facility-types').then(body)
export const getAllFacilities = () => api.get('/allFacilities').then(body)
/**
 * Who uses what on a date, by facility name. Each entry says whether the signed-in user may free it;
 * `pending` lists the times of requests waiting for the admin. */
export const getUsage = date => api.get('/admin/usage-status', { params: { date } }).then(body)
/** The signed-in user's classes and bookings on a date. */
export const getMyDay = date => api.get('/my-day', { params: { date } }).then(body)

/** The bookings from now on that the signed-in user takes part in. */
export const getMyBookings = () => api.get('/my-bookings').then(body)

/**
 * Book a facility for one period: { date, periodNo, facilityName }; student reps add { courseCode, facultyId },
 * faculty and admins may add { courseCode } and { classKey }. */
export const createBooking = booking => api.post('/bookings', booking).then(body)
export const freeBooking = id => api.delete(`/bookings/${id}`).then(body)
/** Free or take back the room of a timetabled class on one date. */
export const freeClassOn = (entryId, date) => api.post(`/timetable/entries/${entryId}/free`, { date }).then(body)
export const restoreClassOn = (entryId, date) => api.post(`/timetable/entries/${entryId}/restore`, { date }).then(body)
