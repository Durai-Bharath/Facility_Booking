import { PERIOD_TIMES, WEEKDAY_NAMES } from '../../constants/periods'
import { useToast } from '../../components/ui/feedback'
import Dialog from '../../components/ui/Dialog'
import EntryForm from './EntryForm'
import { addEntry } from './api'

/** Add a weekly class to one period. */
export default function EntryDialog({ slot, semesterId, classKey, onClose, onSaved }) {
  const toast = useToast()
  const { day, periodNo } = slot
  const times = PERIOD_TIMES[periodNo - 1]

  const add = async choices => {
    const result = await addEntry({ semesterId, classKey, day, periodNo, ...choices })
    toast.success(`${choices.courseCode} added: ${choices.facilityName} is reserved every ${WEEKDAY_NAMES[day]}, period ${periodNo}.`)
    onSaved(result)
  }

  return (
    <Dialog
      title={`Add a class: ${WEEKDAY_NAMES[day]}, period ${periodNo}`}
      description={`${times.start}–${times.end}, every week of the semester.`}
      onClose={onClose}
    >
      <EntryForm semesterId={semesterId} day={day} periodNo={periodNo} submitLabel="Add class" onSubmit={add} onCancel={onClose} />
    </Dialog>
  )
}
