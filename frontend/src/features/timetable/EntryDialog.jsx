import { useState } from 'react'
import { useAuth } from '../../app/auth'
import { PERIOD_TIMES, WEEKDAY_NAMES } from '../../constants/periods'
import { bookingClosed, dayOfWeek, formatDate, inBookingWindow } from '../../lib/campusTime'
import { getErrorMessage } from '../../lib/errors'
import { useApi } from '../../hooks/useApi'
import { useToast } from '../../components/ui/feedback'
import Dialog from '../../components/ui/Dialog'
import Tabs from '../../components/ui/Tabs'
import { SelectField } from '../../components/ui/Field'
import { EmptyState, QueryView } from '../../components/ui/States'
import { createBooking, getBookableDates } from '../booking/api'
import { requestClassHall } from '../requests/api'
import EntryForm from './EntryForm'
import { addEntry } from './api'

const TABS = [{ key: 'weekly', label: 'Every week' }, { key: 'once', label: 'One date only' }]
const HALL_NOTE = 'needs approval'
const SATURDAY = 6

/**
 * Reserve facilities for a class in one period. Student reps choose between every week of the semester and one
 * date (an extra class); the admin fills in the weekly timetable. A hall chosen by a rep becomes a request.
 */
export default function EntryDialog({ slot, semesterId, classKey, isRep, onClose, onSaved }) {
  const [tab, setTab] = useState('weekly')
  const { day, periodNo } = slot
  const { start, end } = PERIOD_TIMES[periodNo - 1]
  const weekly = <Weekly slot={{ semesterId, day, periodNo }} classKey={classKey} isRep={isRep} onClose={onClose} onSaved={onSaved} />

  return (
    <Dialog title={`${WEEKDAY_NAMES[day]}, period ${periodNo}`} description={`${start}–${end}. Reserve a facility for the class.`} onClose={onClose}>
      {isRep
        ? (
          <Tabs label="How often" tabs={TABS} value={tab} onChange={setTab}>
            {tab === 'weekly' ? weekly : <Once day={day} periodNo={periodNo} onClose={onClose} onSaved={onSaved} />}
          </Tabs>
        )
        : weekly}
    </Dialog>
  )
}

/** Sends a rep's request for a hall. when: { semesterId, day } or { date }. */
async function sendRequest(toast, when, periodNo, { courseCode, facultyId, facilityName }) {
  await requestClassHall({ ...when, periodNo, courseCode, facultyId, facilityName })
  toast.success(`Request for ${facilityName} sent. It is reserved once the administrator accepts.`)
}

function Weekly({ slot, classKey, isRep, onClose, onSaved }) {
  const toast = useToast()
  const { semesterId, day, periodNo } = slot
  const save = async (choices, { byRequest }) => {
    if (byRequest) {
      await sendRequest(toast, { semesterId, day }, periodNo, choices)
      return onSaved()
    }
    const result = await addEntry({ ...slot, classKey, ...choices })
    toast.success(`${choices.courseCode} added: ${choices.facilityName} is reserved every ${WEEKDAY_NAMES[day]}, period ${periodNo}.`)
    return onSaved(result)
  }
  return <EntryForm slot={slot} hallNote={isRep ? HALL_NOTE : undefined} hallByRequest submitLabel="Reserve every week" onSubmit={save} onCancel={onClose} />
}

/** An extra class on one of the coming dates of the weekday, or on a working Saturday. */
function Once({ day, periodNo, onClose, onSaved }) {
  const { user } = useAuth()
  const { start } = PERIOD_TIMES[periodNo - 1]
  const dates = useApi(async () => (await getBookableDates()).filter(d => (
    [day, SATURDAY].includes(dayOfWeek(d)) && inBookingWindow(user.role, d) && !bookingClosed(d, start)
  )), [day, start, user.role])
  return (
    <QueryView
      query={dates} loadingMessage="Loading dates..." errorTitle="Could not load the dates" isEmpty={l => l.length === 0}
      empty={<EmptyState title="No open date">This period can&apos;t be booked on any {WEEKDAY_NAMES[day]} within the next 7 days.</EmptyState>}
    >
      {list => <OnceForm dates={list} periodNo={periodNo} onClose={onClose} onSaved={onSaved} />}
    </QueryView>
  )
}

function OnceForm({ dates, periodNo, onClose, onSaved }) {
  const toast = useToast()
  const [date, setDate] = useState(dates[0])

  const save = async (choices, { byRequest }) => {
    if (byRequest) {
      await sendRequest(toast, { date }, periodNo, choices)
      return onSaved()
    }
    const { courseCode, facultyId, facilityName, equipment } = choices
    const names = [facilityName, ...equipment].filter(Boolean)
    const booked = []
    for (const name of names) {
      try {
        await createBooking({ date, periodNo, facilityName: name, courseCode, facultyId })
        booked.push(name)
      } catch (err) {
        if (booked.length === 0) throw err // nothing is booked: the form stays open with the reason
        toast.error(`${name} could not be booked: ${getErrorMessage(err, 'please try again')}`)
      }
    }
    toast.success(`${booked.join(' and ')} booked for ${formatDate(date)}, period ${periodNo}.`)
    return onSaved()
  }

  return (
    <div className="space-y-4">
      <SelectField label="Date" required value={date} onChange={e => setDate(e.target.value)} options={dates.map(d => ({ value: d, label: formatDate(d) }))} />
      <EntryForm key={date} slot={{ date, periodNo }} hallNote={HALL_NOTE} hallByRequest placeOptional submitLabel="Reserve this date" onSubmit={save} onCancel={onClose} />
    </div>
  )
}
