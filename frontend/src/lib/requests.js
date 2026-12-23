import { WEEKDAY_NAMES } from '../constants/periods'
import { formatDate, hasStarted } from './campusTime'

const isClass = request => request.purpose === 'class'

/**
 * Requesters may withdraw while pending, or an event once accepted until it starts (Q6). An accepted class
 * request has become part of the class timetable and is changed there.
 */
export function canWithdraw(request, now = new Date()) {
  if (request.status === 'pending') return true
  return request.status === 'accepted' && !isClass(request) && !hasStarted(request.date, request.startTime, now)
}

/** What a request is for: the event's name, or the course and class. */
export function requestTitle(request) {
  if (!isClass(request)) return request.eventName || 'Event'
  return `${[request.courseCode, request.courseName].filter(Boolean).join(' ')} (${request.classLabel})`
}

/** "Mon, 21 Dec 2026", or "Every Monday" for a weekly class. */
export const requestDate = request => (request.weekly ? `Every ${WEEKDAY_NAMES[request.day]}` : formatDate(request.date))

/** "10:00–12:30", with the period for a class. */
export const requestTime = request => `${isClass(request) ? `P${request.periodNo}, ` : ''}${request.startTime}–${request.endTime}`
