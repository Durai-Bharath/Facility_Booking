import { useState } from 'react'
import { addDays, formatDate, todayStr } from '../../../lib/campusTime'
import { getErrorMessage } from '../../../lib/errors'
import { useApi } from '../../../hooks/useApi'
import Button from '../../../components/ui/Button'
import { getWeektableCoverage, generateWeektables } from '../api'

const MAX_DAYS_AHEAD = 400 // the server's limit

/** Build everyone's week views up to a date, so those weeks can be booked. */
export default function WeekGeneration() {
  const coverage = useApi(getWeektableCoverage, [])
  const today = todayStr()
  const [tillDate, setTillDate] = useState('')
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [running, setRunning] = useState(false)

  const handleSubmit = async e => {
    e.preventDefault()
    if (!tillDate) { setError('Choose the last date to generate.'); return }
    setRunning(true)
    setError('')
    setResult(null)
    try {
      setResult(await generateWeektables({ tillDate }))
      coverage.reload()
    } catch (err) {
      setError(getErrorMessage(err, 'Could not generate the weeks.'))
    } finally {
      setRunning(false)
    }
  }

  const latest = coverage.data?.latestWeekStart
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-5 rounded-xl bg-white p-6 shadow">
      <h2 className="text-lg font-bold text-slate-900">Generate week timetables</h2>
      <p className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
        <strong>Generated so far: </strong>
        {coverage.loading ? 'checking…' : coverage.error ? 'could not check' : latest ? `up to the week of ${formatDate(latest)}` : 'none yet'}
      </p>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="flex flex-col gap-1">
          <label htmlFor="gen-till" className="text-sm font-semibold text-slate-700">Generate up to</label>
          <input id="gen-till" type="date" required value={tillDate} min={today} max={addDays(today, MAX_DAYS_AHEAD)} onChange={e => setTillDate(e.target.value)} className="w-52 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40" />
          <p className="text-xs text-slate-600">Creates the weeks from this week through the week of this date for every user. Weeks that already exist are left as they are.</p>
        </div>
        <Button type="submit" className="w-fit" loading={running}>Generate</Button>
      </form>
      {result && (
        <div role="status" className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-slate-800">
          <p className="font-semibold text-green-800">Done</p>
          <p>Users: <strong>{result.users}</strong> · New week views: <strong>{result.created}</strong> · Already existed: <strong>{result.skipped}</strong></p>
        </div>
      )}
    </div>
  )
}
