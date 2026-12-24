import { useState } from 'react'
import { useAuth } from '../../app/auth'
import { ROLES } from '../../constants/roles'
import { WEEKDAY_NAMES } from '../../constants/periods'
import { formatDate } from '../../lib/campusTime'
import { getErrorMessage } from '../../lib/errors'
import { useApi } from '../../hooks/useApi'
import { useToast } from '../../components/ui/feedback'
import Button from '../../components/ui/Button'
import Dialog from '../../components/ui/Dialog'
import Notice from '../../components/ui/Notice'
import Tabs from '../../components/ui/Tabs'
import { SelectField } from '../../components/ui/Field'
import { EmptyState, QueryView } from '../../components/ui/States'
import { freeClassOn, restoreClassOn } from '../booking/api'
import EntryForm from './EntryForm'
import { getEntryDates, removeEntry, updateEntry } from './api'
import { sendHallRequest } from './hallRequest'

const TABS = [{ key: 'free', label: 'Free a date' }, { key: 'edit', label: 'Edit' }, { key: 'remove', label: 'Remove' }]

/** Manage one weekly class: free a single date, change it, or remove it for the whole semester. */
export default function EditEntryDialog({ entry, onClose, onSaved }) {
  const { user } = useAuth()
  const toast = useToast()
  const [tab, setTab] = useState('free')

  const save = async (choices, { byRequest }) => {
    if (byRequest) {
      const { semesterId, day, periodNo, _id: entryId } = entry
      await sendHallRequest(toast, { semesterId, day, periodNo, entryId }, choices)
      return onSaved()
    }
    const result = await updateEntry(entry._id, choices)
    toast.success(`${choices.courseCode} saved.`)
    return onSaved(result)
  }

  return (
    <Dialog
      title={`${entry.courseCode} ${entry.courseName}`}
      description={`${WEEKDAY_NAMES[entry.day]}, period ${entry.periodNo} · ${entry.facultyName} · ${[entry.facilityName, ...(entry.equipment || [])].join(', ')}`}
      onClose={onClose}
    >
      <Tabs label="What to do with this class" tabs={TABS} value={tab} onChange={setTab}>
        {tab === 'free' && <FreeDate entry={entry} onClose={onClose} />}
        {tab === 'edit' && (
          <EntryForm
            slot={{ semesterId: entry.semesterId, day: entry.day, periodNo: entry.periodNo, excludeId: entry._id }}
            initial={{ courseCode: entry.courseCode, facultyId: entry.facultyId, facilityName: entry.facilityName, equipment: entry.equipment || [] }}
            hallByRequest={user.role === ROLES.STUDENT_REP}
            submitLabel="Save changes" onSubmit={save} onCancel={onClose}
          />
        )}
        {tab === 'remove' && <RemoveClass entry={entry} onClose={onClose} onRemoved={onSaved} />}
      </Tabs>
    </Dialog>
  )
}

const STATUS_NOTES = { on: '', freed: ' — freed', booked: ' — room booked by someone else', closed: ' — room closed for maintenance' }

function FreeDate({ entry, onClose }) {
  const dates = useApi(() => getEntryDates(entry._id), [entry._id])
  const [date, setDate] = useState('')
  const [message, setMessage] = useState(null)
  const [busy, setBusy] = useState(false)

  const run = async action => {
    setBusy(true)
    try {
      setMessage({ kind: 'success', text: (await action(entry._id, date)).message })
    } catch (err) {
      setMessage({ kind: 'error', text: getErrorMessage(err, 'Could not change this date.') })
    } finally {
      setBusy(false)
      dates.reload()
    }
  }

  return (
    <QueryView query={dates} loadingMessage="Loading dates..." errorTitle="Could not load the dates" isEmpty={l => l.length === 0} empty={<EmptyState title="No dates left this semester" />}>
      {list => {
        const status = list.find(d => d.date === date)?.status
        return (
          <div className="space-y-4">
            {message && <Notice kind={message.kind} role="status">{message.text}</Notice>}
            <SelectField
              label="Date" placeholder="Choose the date of the class" value={date} onChange={e => { setDate(e.target.value); setMessage(null) }}
              hint={`Only this date changes. ${entry.facilityName} stays reserved in all other weeks.`}
              options={list.map(d => ({ value: d.date, label: `${formatDate(d.date)}${STATUS_NOTES[d.status]}` }))}
            />
            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={onClose}>Close</Button>
              {status === 'freed'
                ? <Button loading={busy} onClick={() => run(restoreClassOn)}>Restore this date</Button>
                : <Button variant="danger" loading={busy} disabled={status !== 'on'} onClick={() => run((id, d) => freeClassOn(id, d))}>Free this date</Button>}
            </div>
          </div>
        )
      }}
    </QueryView>
  )
}

function RemoveClass({ entry, onClose, onRemoved }) {
  const toast = useToast()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const remove = async () => {
    setBusy(true)
    try {
      await removeEntry(entry._id)
      toast.success(`${entry.courseCode} removed from the timetable.`)
      onRemoved()
    } catch (err) {
      setError(getErrorMessage(err, 'Could not remove the class.'))
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      {error && <Notice kind="error">{error}</Notice>}
      <p className="text-sm text-slate-700">This removes the class for the whole semester and releases {entry.facilityName} in every week. To cancel one class, free that date instead.</p>
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button variant="danger" loading={busy} onClick={remove}>Remove for the semester</Button>
      </div>
    </div>
  )
}
