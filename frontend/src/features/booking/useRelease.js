import { useState } from 'react'
import { useAuth } from '../../app/auth'
import { ROLES } from '../../constants/roles'
import { formatDate } from '../../lib/campusTime'
import { getErrorMessage } from '../../lib/errors'
import { useConfirm, useToast } from '../../components/ui/feedback'
import { decideRequest } from '../admin/api'
import { withdrawRequest } from '../requests/api'
import { freeBooking, freeClassOn, restoreClassOn } from './api'

/** "CS101 DBMS (BE CSE · Year 2 · Batch P)" for a class, the event's name, or "Booking by …". */
export function describeUse(item) {
  if (item.kind === 'class') return `${item.courseCode} ${item.courseName} (${item.classLabel})`
  if (item.kind === 'event') return `${item.eventName} (${item.startTime}–${item.endTime})`
  return `Booking by ${item.bookedByName}`
}

/**
 * Freeing a booking, cancelling an event, or freeing and restoring one date of a class, after asking for
 * confirmation. `date` is the date shown, for items without their own. Items come from the server with `canFree` and `canRestore`. onChanged runs after every attempt, so
 * the page also catches up when someone else changed the slot first. The admin can give the people affected a reason.
 */
export function useRelease(date, onChanged) {
  const { user } = useAuth()
  const toast = useToast()
  const confirm = useConfirm()
  const [busyId, setBusyId] = useState(null)

  const run = async (item, question, action, failure) => {
    const answer = await confirm(question)
    if (!answer) return
    setBusyId(item.id)
    try {
      const { message } = await action(answer.reason)
      toast.success(message || `${item.facilityName} released.`)
    } catch (err) {
      toast.error(getErrorMessage(err, failure))
    } finally {
      setBusyId(null)
      onChanged()
    }
  }

  /** Who reads the admin's reason, or undefined to not ask for one: for the admin's own bookings, and for other roles. */
  const reasonFor = (item, reader) => (user.role === ROLES.ADMIN && !item.mine ? reader : undefined)

  const cancelEvent = item => run(
    item,
    {
      title: `Cancel this event on ${formatDate(item.date)}?`,
      message: `${describeUse(item)} by ${item.bookedByName} is cancelled and ${item.facilityName} released.`,
      confirmLabel: 'Cancel event',
      cancelLabel: 'Keep it',
      danger: true,
      reasonFor: reasonFor(item, 'The person who booked it'),
    },
    reason => (user.role === ROLES.ADMIN ? decideRequest(item.id, 'withdrawn', reason) : withdrawRequest(item.id)),
    'Could not cancel this event.',
  )

  const free = item => {
    if (item.kind === 'event') return cancelEvent(item)
    const isClass = item.kind === 'class'
    const facilities = [item.facilityName, ...(item.equipment || [])].join(' and ')
    return run(
      item,
      {
        title: `Free ${facilities}, period ${item.periodNo}, on ${formatDate(item.date || date)}?`,
        message: isClass
          ? `${describeUse(item)} gives up ${facilities} on this date only. All other weeks stay reserved.`
          : `${describeUse(item)} is released and others can book the period.`,
        confirmLabel: 'Free',
        danger: true,
        reasonFor: reasonFor(item, isClass ? 'The class\'s faculty member and reps' : 'The person who booked it'),
      },
      reason => (isClass ? freeClassOn(item.id, date, reason) : freeBooking(item.id, reason)),
      'Could not free this period.',
    )
  }

  const restore = item => run(
    item,
    {
      title: `Take ${item.facilityName} back on ${formatDate(date)}?`,
      message: `${describeUse(item)} takes place again in period ${item.periodNo}.`,
      confirmLabel: 'Restore class',
    },
    () => restoreClassOn(item.id, date),
    'Could not restore this class.',
  )

  return { free, restore, busyId }
}
