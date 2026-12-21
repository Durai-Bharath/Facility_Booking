import api from '../../lib/apiClient'

// Calls behind the booking pages. Each returns the response body. The server takes the acting user
// from the login token, so no userId is sent.
const body = res => res.data

export const getMyWeekPeriods = () => api.get('/weekperiod-details').then(body)
export const getHolidays = () => api.get('/admin/holidays').then(body)
export const getSpecialDays = () => api.get('/admin/special-days').then(body)
export const getBookableDates = () => api.get('/admin/available-week-dates').then(body)
export const getAllFacilities = () => api.get('/allFacilities').then(body)
export const getUsage = date => api.get('/admin/usage-status', { params: { date } }).then(body)
export const getMyCourses = () => api.get('/enrollment/courses').then(body)

export const getRoomAvailability = periodId => api.get('/rooms', { params: { periodId } }).then(body)
export const getLabAvailability = periodId => api.get('/labs', { params: { periodId } }).then(body)
export const getProjectors = () => api.get('/facilities/projectors').then(body)
export const getBookedProjectors = periodId => api.get('/projectors', { params: { periodId } }).then(body)

/** Today's-periods page: book a room or lab for one of this week's periods. */
export function bookRoomOrLab(kind, { periodId, name, course }) {
  const target = kind === 'room' ? { roomName: name } : { labName: name }
  return api.post(kind === 'room' ? '/book-room' : '/book-lab', {
    periodId, ...target,
    staffName: course.staffName, courseCode: course.courseCode, facultyId: course.facultyId,
  }).then(body)
}
export const bookProjector = (periodId, projectorName) => api.post('/book-projector', { periodId, projectorName }).then(body)
export const freeMyBooking = periodId => api.post(`/free-period/${encodeURIComponent(periodId)}`).then(body)

/** Date-based booking (Facility Booking page). slot is 0-based, as the endpoint expects. */
export const bookFacilityOnDate = ({ date, slot, facility, type }) =>
  api.post('/faculty/facilities/book', { date, slot, facility, type }).then(body)
