import { useState } from 'react'
import { WEEKDAY_NAMES, parsePeriodId } from '../../constants/periods'
import { downloadCSV } from '../../lib/download'
import { useApi } from '../../hooks/useApi'
import Button from '../../components/ui/Button'
import DataTable from '../../components/ui/DataTable'
import StatusBadge from '../../components/ui/StatusBadge'
import PageHeader from '../../components/layout/PageHeader'
import { EmptyState, QueryView } from '../../components/ui/States'
import { getAllFacilities } from '../booking/api'
import { filterHallRequests, getBookingHistory } from './api'

const TYPE_LABELS = { room: 'Room', lab: 'Lab', projector: 'Projector' }
const INPUT = 'rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40'
const userOf = r => r.userId?.userId || r.userId || ''
const formatStamp = value => (value ? new Date(value).toLocaleString() : '')

function periodInfo(periodId) {
  const parsed = parsePeriodId(periodId)
  return parsed ? { periodNo: parsed.periodNo, day: WEEKDAY_NAMES[parsed.day] } : { periodNo: '', day: '' }
}

/** Booking history and hall-request history, with filters and CSV export. */
export default function HistoryPage() {
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="History & Reports" />
      <BookingHistory />
      <HallRequestHistory />
    </div>
  )
}

function BookingHistory() {
  const [type, setType] = useState('')
  const [name, setName] = useState('')
  const [date, setDate] = useState('')
  const facilities = useApi(() => getAllFacilities().then(list => list.filter(f => TYPE_LABELS[f.type])), [])
  const history = useApi(() => getBookingHistory({ facilityName: name || undefined, date: date || undefined }), [name, date])
  const names = (facilities.data || []).filter(f => !type || f.type === type)

  const rowsOf = list => (type ? list.filter(r => r.facility?.type === type) : list)
  const exportCsv = list => downloadCSV(
    ['User', 'Period ID', 'Day', 'Period', 'Facility', 'Type', 'Usage Date', 'Status', 'Logged At'],
    rowsOf(list).map(r => {
      const p = periodInfo(r.periodId)
      return [userOf(r), r.periodId, p.day, p.periodNo, r.facility?.name, r.facility?.type, r.usageDate, r.facility?.free === false ? 'Booked' : 'Freed', formatStamp(r.date)]
    }),
    'booking_history.csv',
  )

  const columns = [
    { key: 'userId', label: 'User', render: userOf },
    { key: 'periodId', label: 'Period ID' },
    { key: 'day', label: 'Day', render: r => periodInfo(r.periodId).day },
    { key: 'no', label: 'P#', render: r => periodInfo(r.periodId).periodNo },
    { key: 'facility', label: 'Facility', render: r => r.facility?.name },
    { key: 'type', label: 'Type', render: r => TYPE_LABELS[r.facility?.type] || r.facility?.type },
    { key: 'usageDate', label: 'Usage date' },
    { key: 'status', label: 'Status', render: r => (r.facility?.free === false ? 'Booked' : 'Freed') },
    { key: 'logged', label: 'Logged at', className: 'text-xs text-slate-600', render: r => formatStamp(r.date) },
  ]

  return (
    <section className="mb-10" aria-labelledby="booking-history">
      <h2 id="booking-history" className="mb-3 text-lg font-bold text-slate-900">Booking history</h2>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="hist-type" className="text-xs font-semibold text-slate-700">Facility type</label>
          <select id="hist-type" value={type} onChange={e => { setType(e.target.value); setName('') }} className={INPUT}>
            <option value="">All types</option>
            {Object.entries(TYPE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="hist-name" className="text-xs font-semibold text-slate-700">Facility</label>
          <select id="hist-name" value={name} onChange={e => setName(e.target.value)} className={INPUT}>
            <option value="">All facilities</option>
            {names.map(f => <option key={f.name} value={f.name}>{f.name}</option>)}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="hist-date" className="text-xs font-semibold text-slate-700">Date</label>
          <input id="hist-date" type="date" value={date} onChange={e => setDate(e.target.value)} className={INPUT} />
        </div>
        <Button variant="secondary" onClick={() => { setType(''); setName(''); setDate('') }}>Clear filters</Button>
        {history.data && rowsOf(history.data).length > 0 && <Button variant="success" onClick={() => exportCsv(history.data)}>Download CSV</Button>}
      </div>
      <QueryView
        query={history}
        loadingMessage="Loading booking history..."
        errorTitle="Could not load booking history"
        isEmpty={list => rowsOf(list).length === 0}
        empty={<EmptyState title="No booking history matches these filters" />}
      >
        {list => (
          <>
            <p className="mb-2 text-xs text-slate-600">{rowsOf(list).length} record(s)</p>
            <DataTable columns={columns} rows={rowsOf(list)} rowKey={(r, i) => r._id || i} caption="Booking history" />
          </>
        )}
      </QueryView>
    </section>
  )
}

function HallRequestHistory() {
  const [hallName, setHallName] = useState('')
  const [date, setDate] = useState('')
  const requests = useApi(() => filterHallRequests({ hallName: hallName.trim() || undefined, date: date || undefined }), [hallName, date])

  const exportCsv = list => downloadCSV(
    ['User', 'Hall Name', 'Date', 'Start Time', 'End Time', 'Status', 'Requested At'],
    list.map(r => [r.userId, r.hallName, r.date, r.startTime, r.endTime, r.status, formatStamp(r.bookedAt)]),
    'hall_requests.csv',
  )
  const columns = [
    { key: 'userId', label: 'User' },
    { key: 'hallName', label: 'Hall' },
    { key: 'date', label: 'Date' },
    { key: 'time', label: 'Time', render: r => `${r.startTime}–${r.endTime}` },
    { key: 'status', label: 'Status', render: r => <StatusBadge status={r.status} /> },
    { key: 'bookedAt', label: 'Requested at', className: 'text-xs text-slate-600', render: r => formatStamp(r.bookedAt) },
  ]

  return (
    <section aria-labelledby="hall-history">
      <h2 id="hall-history" className="mb-3 text-lg font-bold text-slate-900">Hall requests</h2>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="hall-name" className="text-xs font-semibold text-slate-700">Hall name contains</label>
          <input id="hall-name" type="search" value={hallName} onChange={e => setHallName(e.target.value)} className={INPUT} />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="hall-date" className="text-xs font-semibold text-slate-700">Date</label>
          <input id="hall-date" type="date" value={date} onChange={e => setDate(e.target.value)} className={INPUT} />
        </div>
        <Button variant="secondary" onClick={() => { setHallName(''); setDate('') }}>Clear filters</Button>
        {requests.data?.length > 0 && <Button variant="success" onClick={() => exportCsv(requests.data)}>Download CSV</Button>}
      </div>
      <QueryView
        query={requests}
        loadingMessage="Loading hall requests..."
        errorTitle="Could not load hall requests"
        isEmpty={list => list.length === 0}
        empty={<EmptyState title="No hall requests match these filters" />}
      >
        {list => <DataTable columns={columns} rows={list} rowKey={r => r._id} caption="Hall requests" />}
      </QueryView>
    </section>
  )
}
