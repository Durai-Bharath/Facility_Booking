import api from '../../lib/apiClient'

const body = res => res.data

export const getHalls = () => api.get('/allFacilities').then(res => res.data.filter(f => f.type === 'hall'))
export const getHallSlots = (hallName, date) => api.get('/hall-requests/slots', { params: { hallName, date } }).then(body)
/** Resolves to { status }: 'accepted' for faculty, 'pending' for everyone else. */
export const submitHallRequest = formData => api.post('/hall-request', formData).then(body)

/** The signed-in user's own hall bookings and requests (the server scopes them). */
export const getMyHallRequests = () => api.get('/hall-requests').then(body)
export const withdrawRequest = id => api.post(`/hall-requests/${id}/withdraw`).then(body)
