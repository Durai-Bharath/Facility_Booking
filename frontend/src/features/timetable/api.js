import api from '../../lib/apiClient'

const body = res => res.data

export const getSemesters = () => api.get('/semesters').then(body)
export const getPrograms = () => api.get('/programs').then(body)
/** classKey is left out by student reps: the server gives them their own class. */
export const getTimetable = (semesterId, classKey) => api.get('/timetable', { params: { semesterId, classKey } }).then(body)
/** Dropdown choices for one weekly period; `usedBy` names the class that already has a room or faculty member. */
export const getOptions = params => api.get('/timetable/options', { params }).then(body)
export const addEntry = entry => api.post('/timetable/entries', entry).then(body)
export const updateEntry = (id, choices) => api.put(`/timetable/entries/${id}`, choices).then(body)
export const removeEntry = id => api.delete(`/timetable/entries/${id}`).then(body)
export const getEntryDates = id => api.get(`/timetable/entries/${id}/dates`).then(body)
