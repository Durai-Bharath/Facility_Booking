import api from '../../lib/apiClient'
import { pageFrom } from '../../lib/paging'

const body = res => res.data

// Hall requests
export const getHallRequests = params => api.get('/hall-requests', { params }).then(body)
export const decideHallRequest = (id, status) => api.post(`/hall-requests/${id}/status`, { status }).then(body)
/** A request's supporting PDF as a Blob (fetched only when someone opens it). */
export const getRequestPdf = id => api.get(`/hall-requests/${id}/pdf`, { responseType: 'blob' }).then(body)
/** One page of hall-request history: { items, total }. */
export const filterHallRequests = params => api.get('/hall-requests/filter', { params }).then(pageFrom)
export const adminFreeHall = payload => api.post('/admin/free-slot-hall', payload).then(body)

// History
/** One page of booking history: { items, total }. */
export const getBookingHistory = params => api.get('/booking-history', { params }).then(pageFrom)

// Facilities
export const getFacilities = () => api.get('/facilities').then(body)
export const addFacility = facility => api.post('/facilities', facility).then(body)
export const updateFacility = (id, changes) => api.put(`/facilities/${id}`, changes).then(body)
export const deleteFacility = id => api.delete(`/facilities/${id}`).then(body)

// Users
export const getUsers = () => api.get('/users').then(body)
export const registerUser = user => api.post('/register', user).then(body)
export const registerUsers = users => api.post('/register/bulk', { users }).then(body)
export const updateUser = (userId, changes) => api.put(`/users/${encodeURIComponent(userId)}`, changes).then(body)
export const deleteUser = userId => api.delete(`/users/${encodeURIComponent(userId)}`).then(body)
export const deleteUsers = userIds => api.post('/users/bulk-delete', { userIds }).then(body)
/** Admin sets a new password for another user (Q14); that user's sessions end. */
export const resetUserPassword = (userId, newPassword) => api.post(`/users/${encodeURIComponent(userId)}/password`, { newPassword }).then(body)

// Academic setup and facility types. kind: 'programs' | 'courses' | 'semesters' | 'facility-types'
export const getAll = kind => api.get(`/${kind}`).then(body)
export const createOne = (kind, item) => api.post(`/${kind}`, item).then(body)
export const updateOne = (kind, id, item) => api.put(`/${kind}/${id}`, item).then(body)
export const deleteOne = (kind, id) => api.delete(`/${kind}/${id}`).then(body)
/** Adds many courses at once: resolves to { created, failed }. */
export const addCourses = courses => api.post('/courses/bulk', { courses }).then(body)
export const getPrograms = () => getAll('programs')

// Calendar
export const getSpecialDays = () => api.get('/admin/special-days').then(body)
export const addSpecialDay = day => api.post('/admin/special-days', day).then(body)
export const removeSpecialDay = date => api.delete(`/admin/special-days/${date}`).then(body)
export const getHolidays = () => api.get('/admin/holidays').then(body)
export const addHolidays = (dates, label) => api.post('/admin/holidays', { dates, label }).then(body)
export const removeHoliday = date => api.delete(`/admin/holidays/${date}`).then(body)
