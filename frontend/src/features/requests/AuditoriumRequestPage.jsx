import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../app/auth'
import { addDays, todayStr, windowDays } from '../../lib/campusTime'
import { getErrorMessage } from '../../lib/errors'
import { pdfFileError } from '../../lib/pdfFile'
import Button from '../../components/ui/Button'
import PageHeader from '../../components/layout/PageHeader'
import { submitAuditoriumRequest } from './api'

// The two venues are fixed in the UI for now; making them managed facilities is open question Q13.
const AUDITORIUMS = [
  { name: 'Vivekananda Auditorium', location: 'Block A', capacity: 500, features: ['AC', 'Projector', 'Sound System'] },
  { name: 'Tag Auditorium', location: 'Block B', capacity: 300, features: ['Projector', 'Sound System'] },
]

const EMPTY_FORM = { date: '', startTime: '', endTime: '', eventName: '', additionalInfo: '' }
const INPUT = 'rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40'

/** Request an auditorium (Faculty and Secretary, Q2b); an admin approves it. */
export default function AuditoriumRequestPage() {
  const { user } = useAuth()
  const minDate = todayStr()
  const maxDate = addDays(minDate, windowDays(user.role))
  const [venue, setVenue] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [pdf, setPdf] = useState(null)
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const [submitted, setSubmitted] = useState(null)

  const choose = audi => {
    setVenue(audi)
    setSubmitted(null)
    setError('')
  }
  const change = e => setForm(f => ({ ...f, [e.target.name]: e.target.value }))

  const handleSubmit = async e => {
    e.preventDefault()
    const problem = form.endTime && form.startTime && form.endTime <= form.startTime
      ? 'The end time must be after the start time.'
      : pdfFileError(pdf)
    if (problem) { setError(problem); return }
    setError('')
    const data = new FormData()
    data.append('venue', venue.name)
    for (const key of ['date', 'startTime', 'endTime', 'eventName']) data.append(key, form[key].trim())
    data.append('additionalInfo', form.additionalInfo.trim())
    data.append('pdf', pdf)
    setSending(true)
    try {
      await submitAuditoriumRequest(data)
      setSubmitted({ venue: venue.name, date: form.date })
      setForm(EMPTY_FORM)
      setPdf(null)
      setVenue(null)
    } catch (err) {
      setError(getErrorMessage(err, 'Could not send the request.'))
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Auditorium Request" description="Choose a venue and send a request; the administrator approves it." />

      {submitted && (
        <div role="status" className="mb-6 rounded-xl border-2 border-green-300 bg-green-50 p-5 text-center">
          <p className="font-bold text-green-800">Request sent for {submitted.venue} on {submitted.date}.</p>
          <p className="mt-1 text-sm text-slate-700">It is awaiting approval. Follow it in <Link to="/messages" className="font-semibold text-primary underline">Messages</Link>.</p>
        </div>
      )}

      <h2 className="mb-3 text-base font-semibold text-slate-800">Select auditorium</h2>
      <div role="group" aria-label="Auditorium" className="mb-8 flex flex-wrap gap-4">
        {AUDITORIUMS.map(a => (
          <button
            key={a.name} type="button" aria-pressed={venue?.name === a.name} onClick={() => choose(a)}
            className={`min-w-[240px] flex-1 rounded-xl border-2 p-5 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${venue?.name === a.name ? 'border-primary bg-beige-50 shadow-md' : 'border-slate-200 bg-white hover:border-primary/40'}`}
          >
            <span className="mb-1 block font-bold text-primary">{a.name}</span>
            <span className="block text-sm text-slate-600">Location: {a.location}</span>
            <span className="block text-sm text-slate-600">Capacity: {a.capacity}</span>
            <span className="block text-sm text-slate-600">Features: {a.features.join(', ')}</span>
          </button>
        ))}
      </div>

      {venue && (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4 rounded-xl bg-white p-6 shadow">
          <h2 className="text-base font-bold text-primary">Booking details — {venue.name}</h2>
          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <p className="text-xs text-slate-500">Fields marked <span className="text-red-600">*</span> are required.</p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field label="Date" required><input id="audi-date" type="date" name="date" value={form.date} onChange={change} min={minDate} max={maxDate} required className={INPUT} /></Field>
            <Field label="Start time" required><input id="audi-start" type="time" name="startTime" value={form.startTime} onChange={change} required className={INPUT} /></Field>
            <Field label="End time" required><input id="audi-end" type="time" name="endTime" value={form.endTime} onChange={change} required className={INPUT} /></Field>
          </div>
          <Field label="Event name" required><input id="audi-event" name="eventName" value={form.eventName} onChange={change} required maxLength={200} className={INPUT} /></Field>
          <Field label="Additional information"><textarea id="audi-info" name="additionalInfo" value={form.additionalInfo} onChange={change} rows={3} maxLength={1000} className={`${INPUT} resize-none`} /></Field>
          <Field label="Supporting PDF (max 2 MB)" required>
            <input id="audi-pdf" type="file" accept="application/pdf" required onChange={e => setPdf(e.target.files[0] || null)} className="text-sm" />
          </Field>
          <Button type="submit" loading={sending}>Submit request</Button>
        </form>
      )}
    </div>
  )
}

/** A label for the single control passed as children (linked by the control's id). */
function Field({ label, required, children }) {
  const id = children.props.id
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-semibold text-slate-700">
        {label}{required && <span aria-hidden="true" className="text-red-600"> *</span>}
      </label>
      {children}
    </div>
  )
}
