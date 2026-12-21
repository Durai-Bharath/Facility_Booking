import { useState } from 'react'
import { addDays, formatDate } from '../../../lib/campusTime'
import { getErrorMessage } from '../../../lib/errors'
import { useApi } from '../../../hooks/useApi'
import { useConfirm, useToast } from '../../../components/ui/feedback'
import Button from '../../../components/ui/Button'
import FilterChips from '../../../components/ui/FilterChips'
import { EmptyState, QueryView } from '../../../components/ui/States'
import { addHolidays, getHolidays, removeHoliday } from '../api'

const INPUT = 'rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40'
const MAX_RANGE_DAYS = 366

function datesBetween(from, to) {
  const dates = []
  for (let d = from; d <= to && dates.length < MAX_RANGE_DAYS; d = addDays(d, 1)) dates.push(d)
  return dates
}

/** Holidays and off days: no classes or bookings on these dates. */
export default function Holidays() {
  const toast = useToast()
  const confirm = useConfirm()
  const holidays = useApi(getHolidays, [])
  const [mode, setMode] = useState('single')
  const [form, setForm] = useState({ date: '', from: '', to: '', label: '' })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [busy, setBusy] = useState(false)

  const handleSubmit = async e => {
    e.preventDefault()
    let dates
    if (mode === 'single') {
      if (!form.date) { setError('Choose a date.'); return }
      dates = [form.date]
    } else {
      if (!form.from || !form.to) { setError('Choose both the first and the last date.'); return }
      if (form.from > form.to) { setError('The first date must not be after the last date.'); return }
      dates = datesBetween(form.from, form.to)
    }
    setSaving(true)
    setError('')
    try {
      const res = await addHolidays(dates, form.label.trim())
      toast.success(`Added ${res.added.length} holiday(s)${res.skipped.length ? `; ${res.skipped.length} already existed` : ''}.`)
      setForm({ date: '', from: '', to: '', label: '' })
      holidays.reload()
    } catch (err) {
      setError(getErrorMessage(err, 'Could not add the holidays.'))
    } finally {
      setSaving(false)
    }
  }

  const run = async (action, success) => {
    setBusy(true)
    try {
      await action()
      toast.success(success)
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not remove the holiday.'))
    } finally {
      setBusy(false)
      holidays.reload()
    }
  }

  const removeAll = async list => {
    const ok = await confirm({ title: `Remove all ${list.length} holidays?`, confirmLabel: 'Remove all', danger: true })
    if (ok) run(() => Promise.all(list.map(h => removeHoliday(h.date))), 'All holidays removed.')
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4 rounded-xl bg-white p-6 shadow" aria-labelledby="holiday-heading">
        <h2 id="holiday-heading" className="text-lg font-bold text-slate-900">Mark a holiday</h2>
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <FilterChips label="Holiday length" value={mode} onChange={setMode} options={[{ value: 'single', label: 'Single day' }, { value: 'range', label: 'Date range' }]} />
        {mode === 'single' ? (
          <div className="flex flex-col gap-1">
            <label htmlFor="hol-date" className="text-sm font-semibold text-slate-700">Date</label>
            <input id="hol-date" type="date" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} className={`${INPUT} w-48`} />
          </div>
        ) : (
          <div className="flex flex-wrap gap-4">
            <div className="flex flex-col gap-1">
              <label htmlFor="hol-from" className="text-sm font-semibold text-slate-700">From</label>
              <input id="hol-from" type="date" value={form.from} onChange={e => setForm(f => ({ ...f, from: e.target.value }))} className={`${INPUT} w-44`} />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="hol-to" className="text-sm font-semibold text-slate-700">To</label>
              <input id="hol-to" type="date" min={form.from || undefined} value={form.to} onChange={e => setForm(f => ({ ...f, to: e.target.value }))} className={`${INPUT} w-44`} />
            </div>
          </div>
        )}
        <div className="flex flex-col gap-1">
          <label htmlFor="hol-label" className="text-sm font-semibold text-slate-700">Label (optional)</label>
          <input id="hol-label" maxLength={200} value={form.label} onChange={e => setForm(f => ({ ...f, label: e.target.value }))} placeholder="e.g. Diwali, Summer vacation" className={INPUT} />
        </div>
        <p className="text-xs text-slate-600">Bookings already made for these dates are not cancelled.</p>
        <Button type="submit" variant="danger" className="w-fit" loading={saving}>Mark as holiday</Button>
      </form>

      <section className="rounded-xl bg-white p-6 shadow" aria-labelledby="holiday-list">
        <QueryView query={holidays} loadingMessage="Loading holidays..." errorTitle="Could not load holidays">
          {list => (
            <>
              <div className="mb-4 flex items-center justify-between">
                <h2 id="holiday-list" className="text-lg font-bold text-slate-900">Scheduled holidays ({list.length})</h2>
                {list.length > 1 && <Button size="sm" variant="secondary" disabled={busy} onClick={() => removeAll(list)}>Remove all</Button>}
              </div>
              {list.length === 0 ? <EmptyState title="No holidays set" /> : (
                <ul className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200">
                  {list.map(h => (
                    <li key={h.date} className="flex items-center justify-between px-4 py-2.5 text-sm">
                      <span><strong>{formatDate(h.date)}</strong>{h.label && <span className="ml-2 text-slate-600">— {h.label}</span>}</span>
                      <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => removeHoliday(h.date), `${formatDate(h.date)} is no longer a holiday.`)} aria-label={`Remove holiday ${formatDate(h.date)}`}>Remove</Button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </QueryView>
      </section>
    </div>
  )
}
