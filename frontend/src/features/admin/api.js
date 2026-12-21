import api from '../../lib/apiClient'
import { pageFrom } from '../../lib/paging'

const body = res => res.data

// Requests
export const getRequests = (type, params) => api.get(type === 'hall' ? '/hall-requests' : '/audi-requests', { params }).then(body)
export const decideRequest = (type, id, status) => api.post(`/${type === 'hall' ? 'hall' : 'audi'}-requests/${id}/status`, { status }).then(body)
/** A request's supporting PDF as a Blob (fetched only when someone opens it). */
export const getRequestPdf = (type, id) => api.get(`/${type === 'hall' ? 'hall' : 'audi'}-requests/${id}/pdf`, { responseType: 'blob' }).then(body)
/** One page of hall-request history: { items, total }. */
export const filterHallRequests = params => api.get('/hall-requests/filter', { params }).then(pageFrom)

// History
/** One page of booking history: { items, total }. */
export const getBookingHistory = params => api.get('/booking-history', { params }).then(pageFrom)

// Usage dashboard
export const adminFreePeriod = payload => api.post('/admin/free-slot-period', payload).then(body)
export const adminFreeHall = payload => api.post('/admin/free-slot-hall', payload).then(body)

// Facilities
export const getFacilities = () => api.get('/facilities').then(body)
export const addFacility = facility => api.post('/facilities', facility).then(body)
export const updateFacility = (id, changes) => api.put(`/facilities/${id}`, changes).then(body)
export const deleteFacility = id => api.delete(`/facilities/${id}`).then(body)

// Users
export const getUsers = () => api.get('/users').then(body)
export const registerUser = user => api.post('/register', user).then(body)
export const registerUsers = users => api.post('/register/bulk', { users }).then(body)
export const deleteUser = userId => api.delete(`/users/${encodeURIComponent(userId)}`).then(body)
export const deleteUsers = userIds => api.post('/users/bulk-delete', { userIds }).then(body)
/** Admin sets a new password for another user (Q14); that user's sessions end. */
export const resetUserPassword = (userId, newPassword) => api.post(`/users/${encodeURIComponent(userId)}/password`, { newPassword }).then(body)

// Enrollment
export const getEnrollments = () => api.get('/enrollment/all').then(body)
export const saveEnrollment = enrollment => api.post('/enrollment/', enrollment).then(body)
export const deleteEnrollment = facultyId => api.delete(`/enrollment/${encodeURIComponent(facultyId)}`).then(body)
export const getCoursesOf = userId => api.get('/enrollment/courses', { params: { userId } }).then(body)

// Timetable and calendar
export const getTimetable = userId => api.get('/timetable', { params: { userId } }).then(body)
export const saveTimetable = (userId, periods) => api.post('/timetable', { userId, periods }).then(body)
export const getSpecialDays = () => api.get('/admin/special-days').then(body)
export const addSpecialDay = day => api.post('/admin/special-days', day).then(body)
export const removeSpecialDay = date => api.delete(`/admin/special-days/${date}`).then(body)
export const getHolidays = () => api.get('/admin/holidays').then(body)
export const addHolidays = (dates, label) => api.post('/admin/holidays', { dates, label }).then(body)
export const removeHoliday = date => api.delete(`/admin/holidays/${date}`).then(body)
export const getWeektableCoverage = () => api.get('/admin/weektable-coverage').then(body)
export const generateWeektables = payload => api.post('/admin/generate-weektables', payload).then(body)
