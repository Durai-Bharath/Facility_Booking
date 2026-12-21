import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../app/auth'
import { addDays, formatDate, todayStr, windowDays } from '../../lib/campusTime'
import { getErrorMessage } from '../../lib/errors'
import { useApi } from '../../hooks/useApi'
import Button from '../../components/ui/Button'
import Card from '../../components/ui/Card'
import Notice from '../../components/ui/Notice'
import PageHeader from '../../components/layout/PageHeader'
import { Field, TextAreaField, TextField } from '../../components/ui/Field'
import { EmptyState, QueryView } from '../../components/ui/States'
import { getAuditoriums, submitAuditoriumRequest } from './api'
import { requestErrors } from './validation'

const EMPTY_FORM = { date: '', startTime: '', endTime: '', eventName: '', additionalInfo: '' }

/** Request an auditorium (Faculty and Secretary, Q2b); an admin approves it. Venues come from the server (Q13). */
export default function AuditoriumRequestPage() {
  const query = useApi(getAuditoriums, [])
  const [submitted, setSubmitted] = useState(null)

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader description="Choose a venue and send a request with a supporting PDF. The administrator accepts or rejects it." />
      {submitted && (
        <Notice kind="success" role="status" title={`Request sent for ${submitted.venue} on ${formatDate(submitted.date)}.`}>
          It is waiting for approval. Follow it in <Link to="/messages">My Requests</Link>.
        </Notice>
      )}
      <QueryView
        query={query}
        loadingMessage="Loading auditoriums..."
        errorTitle="Could not load auditoriums"
        isEmpty={list => list.length === 0}
        empty={<EmptyState title="No auditoriums available">None are open for requests right now. Ask the administrator.</EmptyState>}
      >
        {auditoriums => <RequestForm auditoriums={auditoriums} onSent={setSubmitted} />}
      </QueryView>
    </div>
  )
}

function RequestForm({ auditoriums, onSent }) {
  const { user } = useAuth()
  const minDate = todayStr()
  const maxDate = addDays(minDate, windowDays(user.role))
  const [venue, setVenue] = useState('')
  const [form, setForm] = useState(EMPTY_FORM)
  const [pdf, setPdf] = useState(null)
  const [fileKey, setFileKey] = useState(0)
  const [errors, setErrors] = useState({})
  const [sending, setSending] = useState(false)

  const change = e => setForm(f => ({ ...f, [e.target.name]: e.target.value }))

  const handleSubmit = async e => {
    e.preventDefault()
    const problems = requestErrors(form, pdf)
    if (!venue) problems.venue = 'Choose an auditorium.'
    setErrors(problems)
    if (Object.keys(problems).length) return
    const data = new FormData()
    data.append('venue', venue)
    for (const key of ['date', 'startTime', 'endTime', 'eventName']) data.append(key, form[key].trim())
    data.append('additionalInfo', form.additionalInfo.trim())
    data.append('pdf', pdf)
    setSending(true)
    try {
      await submitAuditoriumRequest(data)
      onSent({ venue, date: form.date })
      setForm(EMPTY_FORM)
      setPdf(null)
      setFileKey(k => k + 1)
      setVenue('')
    } catch (err) {
      setErrors({ form: getErrorMessage(err, 'Could not send the request.') })
    } finally {
      setSending(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-6">
      {errors.form && <Notice kind="error">{errors.form}</Notice>}
      <fieldset>
        <legend className="mb-3 section-title">1. Choose an auditorium <span aria-hidden="true" className="text-red-700">*</span></legend>
        {errors.venue && <p className="field-error mb-2" role="alert">{errors.venue}</p>}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {auditoriums.map(a => (
            <label
              key={a.name}
              className={`card flex cursor-pointer gap-3 p-4 transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-600 ${venue === a.name ? 'border-brand-600 bg-brand-50 ring-1 ring-brand-600' : 'hover:border-slate-300'}`}
            >
              <input type="radio" name="venue" value={a.name} checked={venue === a.name} onChange={() => setVenue(a.name)} className="mt-1 h-4 w-4 focus-visible:outline-none" />
              <span className="min-w-0 text-sm">
                <span className="block font-semibold text-slate-900">{a.name}</span>
                {a.location && <span className="block text-slate-600">{a.location}</span>}
                {a.capacity && <span className="block text-slate-600">{a.capacity} seats</span>}
                {a.features?.length > 0 && <span className="block text-slate-600">{a.features.join(', ')}</span>}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <Card title="2. Event details" description={`You can request up to ${formatDate(maxDate)}.`}>
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <TextField label="Date" type="date" name="date" required min={minDate} max={maxDate} value={form.date} onChange={change} error={errors.date} />
            <TextField label="Start time" type="time" name="startTime" required value={form.startTime} onChange={change} error={errors.startTime} />
            <TextField label="End time" type="time" name="endTime" required value={form.endTime} onChange={change} error={errors.endTime} />
          </div>
          <TextField label="Event name" name="eventName" required maxLength={200} value={form.eventName} onChange={change} error={errors.eventName} />
          <TextAreaField label="Additional information" name="additionalInfo" maxLength={1000} value={form.additionalInfo} onChange={change} hint="Optional. Anything the administrator should know." />
          <Field label="Supporting PDF" required error={errors.pdf} hint="PDF only, up to 2 MB.">
            {field => (
              <input key={fileKey} type="file" accept="application/pdf" onChange={e => setPdf(e.target.files[0] || null)} className="block w-full text-sm file:mr-3 file:h-9 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:font-semibold file:text-slate-800 hover:file:bg-slate-200" {...field} />
            )}
          </Field>
        </div>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" loading={sending}>Send request</Button>
      </div>
    </form>
  )
}
