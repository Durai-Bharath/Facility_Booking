import { hasStarted } from './campusTime'

/** Requesters may withdraw while pending, or once accepted until the event starts (Q6). */
export function canWithdraw(request, now = new Date()) {
  if (request.status === 'pending') return true
  return request.status === 'accepted' && !hasStarted(request.date, request.startTime, now)
}
