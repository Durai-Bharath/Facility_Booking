import { useState } from 'react'
import { formatDate } from '../../lib/campusTime'
import { getErrorMessage } from '../../lib/errors'
import { useConfirm, useToast } from '../../components/ui/feedback'
import { freeBooking, freeClassOn, restoreClassOn } from './api'

/** "CS101 DBMS (BE CSE · Year 2 · Batch P)" for a class, "Booking by …" for a booking. */
export function describeUse(item) {
  if (item.kind === 'class') return `${item.courseCode} ${item.courseName} (${item.classLabel})`
  return `Booking by ${item.bookedByName}`
}

/**
 * Freeing a booking, or freeing and restoring one date of a class, after asking for confirmation.
 * Items come from the server with `canFree` and `canRestore`. onChanged runs after every attempt, so
 * the page also catches up when someone else changed the slot first.
 */
export function useRelease(date, onChanged) {
  const toast = useToast()
  const confirm = useConfirm()
  const [busyId, setBusyId] = useState(null)

  const run = async (item, question, action, failure) => {
    if (!(await confirm(question))) return
    setBusyId(item.id)
    try {
      toast.success((await action()).message)
    } catch (err) {
      toast.error(getErrorMessage(err, failure))
    } finally {
      setBusyId(null)
      onChanged()
    }
  }

  const free = item => {
    const isClass = item.kind === 'class'
    return run(
      item,
      {
        title: `Free ${item.facilityName}, period ${item.periodNo}, on ${formatDate(date)}?`,
        message: isClass
          ? `${describeUse(item)} gives up ${item.facilityName} on this date only. All other weeks stay reserved.`
          : `${describeUse(item)} is released and others can book the period.`,
        confirmLabel: 'Free',
        danger: true,
      },
      () => (isClass ? freeClassOn(item.id, date) : freeBooking(item.id)),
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
