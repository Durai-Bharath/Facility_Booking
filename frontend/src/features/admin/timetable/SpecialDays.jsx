import { useState } from 'react'
import { addDays, dayOfWeek, formatDate, todayStr } from '../../../lib/campusTime'
import { getErrorMessage } from '../../../lib/errors'
import { useApi } from '../../../hooks/useApi'
import { useConfirm, useToast } from '../../../components/ui/feedback'
import Button from '../../../components/ui/Button'
import DataTable from '../../../components/ui/DataTable'
import { EmptyState, QueryView } from '../../../components/ui/States'
import { addSpecialDay, getSpecialDays, removeSpecialDay } from '../api'

const DAY_NAMES = { 1: 'Monday', 2: 'Tuesday', 3: 'Wednesday', 4: 'Thursday', 5: 'Friday' }
const INPUT = 'rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40'

function nextSaturdays(count) {
  const today = todayStr()
  let d = addDays(today, (6 - dayOfWeek(today) + 7) % 7)
  const list = []
  for (let i = 0; i < count; i += 1, d = addDays(d, 7)) list.push(d)
  return list
}

/** Saturdays that are working days; one can follow a weekday's timetable (Q8). */
export default function SpecialDays() {
  const toast = useToast()
  const confirm = useConfirm()
  const days = useApi(getSpecialDays, [])
  const [form, setForm] = useState({ date: '', followsDay: '', label: '' })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const saturdays = nextSaturdays(12)

  const handleSubmit = async e => {
    e.preventDefault()
    if (!form.date) { setError('Choose a Saturday.'); return }
    if (dayOfWeek(form.date) !== 6) { setError('Only Saturdays can be special working days.'); return }
    setSaving(true)
    setError('')
    try {
      await addSpecialDay({ date: form.date, followsDay: form.followsDay ? Number(form.followsDay) : null, label: form.label.trim() })
      toast.success(`${formatDate(form.date)} is now a working day.`)
      setForm({ date: '', followsDay: '', label: '' })
      days.reload()
    } catch (err) {
      setError(getErrorMessage(err, 'Could not add the special day.'))
    } finally {
      setSaving(false)
    }
  }

  const remove = async date => {
    const ok = await confirm({ title: `Remove ${formatDate(date)}?`, message: 'Its timetable classes are removed. Bookings already made for that day are kept.', confirmLabel: 'Remove', danger: true })
    if (!ok) return
    try {
      const res = await removeSpecialDay(date)
      toast.success(res.bookingsKept ? `Removed. ${res.bookingsKept} booking(s) for that day were kept.` : 'Special day removed.')
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not remove the special day.'))
    } finally {
      days.reload()
    }
  }

  const columns = [
    { key: 'date', label: 'Date', className: 'font-medium', render: d => formatDate(d.date) },
    { key: 'followsDay', label: 'Timetable', render: d => (d.followsDay ? `${DAY_NAMES[d.followsDay]}'s` : 'None (all facilities free)') },
    { key: 'label', label: 'Note', render: d => d.label || '—' },
    { key: 'action', label: 'Action', render: d => <Button size="sm" variant="danger" onClick={() => remove(d.date)}>Remove</Button> },
  ]

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4 rounded-xl bg-white p-6 shadow" aria-labelledby="special-heading">
        <h2 id="special-heading" className="text-lg font-bold text-slate-900">Add a working Saturday</h2>
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="flex flex-col gap-2">
          <span className="text-sm font-semibold text-slate-700" id="sat-quick">Upcoming Saturdays</span>
          <div role="group" aria-labelledby="sat-quick" className="flex flex-wrap gap-2">
            {saturdays.map(s => (
              <button key={s} type="button" aria-pressed={form.date === s} onClick={() => setForm(f => ({ ...f, date: s }))}
                className={`rounded-lg border px-2 py-1 text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${form.date === s ? 'border-primary bg-primary text-white' : 'border-slate-300 bg-white hover:bg-slate-50'}`}>
                {formatDate(s)}
              </button>
            ))}
          </div>
          <label htmlFor="sat-date" className="text-sm font-semibold text-slate-700">Or pick a date</label>
          <input id="sat-date" type="date" min={todayStr()} value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} className={`${INPUT} w-48`} />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="sat-follows" className="text-sm font-semibold text-slate-700">Which timetable runs that day?</label>
          <select id="sat-follows" value={form.followsDay} onChange={e => setForm(f => ({ ...f, followsDay: e.target.value }))} className={`${INPUT} w-64`}>
            <option value="">None — all facilities free</option>
            {Object.entries(DAY_NAMES).map(([n, name]) => <option key={n} value={n}>{name}'s timetable</option>)}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="sat-label" className="text-sm font-semibold text-slate-700">Note (optional)</label>
          <input id="sat-label" maxLength={200} value={form.label} onChange={e => setForm(f => ({ ...f, label: e.target.value }))} placeholder="e.g. Compensatory day for Diwali" className={INPUT} />
        </div>
        <Button type="submit" className="w-fit" loading={saving}>Add working Saturday</Button>
      </form>

      <section className="rounded-xl bg-white p-6 shadow" aria-labelledby="special-list">
        <h2 id="special-list" className="mb-4 text-lg font-bold text-slate-900">Scheduled working Saturdays</h2>
        <QueryView query={days} loadingMessage="Loading..." errorTitle="Could not load special days" isEmpty={l => l.length === 0} empty={<EmptyState title="No working Saturdays set" />}>
          {list => <DataTable columns={columns} rows={list} rowKey={d => d.date} caption="Working Saturdays" />}
        </QueryView>
      </section>
    </div>
  )
}
