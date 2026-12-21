import api from '../../lib/apiClient'

const body = res => res.data

export const getHalls = () => api.get('/allFacilities').then(res => res.data.filter(f => f.type === 'hall'))
export const getHallSlots = (hallName, date) => api.get('/hall-requests/slots', { params: { hallName, date } }).then(body)
export const submitHallRequest = formData => api.post('/hall-request', formData).then(body)
export const submitAuditoriumRequest = formData => api.post('/audi-request', formData).then(body)

/** The signed-in user's own requests (the server scopes them). */
export const getMyHallRequests = () => api.get('/hall-requests').then(body)
export const getMyAuditoriumRequests = () => api.get('/audi-requests').then(body)

const prefix = type => (type === 'hall' ? 'hall' : 'audi')
export const withdrawRequest = (type, id) => api.post(`/${prefix(type)}-requests/${id}/withdraw`).then(body)

/** Auditoriums that can be requested, with location, capacity and features (managed by the admin, Q13). */
export const getAuditoriums = () => api.get('/facilities/auditoriums').then(body)
