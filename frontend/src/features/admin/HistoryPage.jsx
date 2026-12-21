import { useState } from 'react'
import { formatDate } from '../../lib/campusTime'
import { WEEKDAY_NAMES, parsePeriodId } from '../../constants/periods'
import { downloadCSV } from '../../lib/download'
import { useApi } from '../../hooks/useApi'
import Button from '../../components/ui/Button'
import DataTable from '../../components/ui/DataTable'
import StatusBadge from '../../components/ui/StatusBadge'
import PageHeader from '../../components/layout/PageHeader'
import Tabs from '../../components/ui/Tabs'
import { SelectField, TextField } from '../../components/ui/Field'
import { EmptyState, QueryView } from '../../components/ui/States'
import { getAllFacilities } from '../booking/api'
import { filterHallRequests, getBookingHistory } from './api'

const TYPE_LABELS = { room: 'Room', lab: 'Lab', projector: 'Projector' }
const userOf = r => r.userId?.userId || r.userId || ''
const formatStamp = value => (value ? new Date(value).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }) : '')

function periodInfo(periodId) {
  const parsed = parsePeriodId(periodId)
  return parsed ? { periodNo: parsed.periodNo, day: WEEKDAY_NAMES[parsed.day] } : { periodNo: '', day: '' }
}

/** Booking history and hall-request history, with filters and CSV export. */
const TABS = [{ key: 'bookings', label: 'Bookings' }, { key: 'halls', label: 'Hall requests' }]

export default function HistoryPage() {
  const [tab, setTab] = useState('bookings')
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader description="Every booking made or freed, and every hall request. Filter, then download as CSV." />
      <Tabs label="History" tabs={TABS} value={tab} onChange={setTab}>
        {tab === 'bookings' ? <BookingHistory /> : <HallRequestHistory />}
      </Tabs>
    </div>
  )
}

function Filters({ children, actions }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div className="flex flex-wrap items-end gap-3">{children}</div>
      <div className="flex flex-wrap gap-2">{actions}</div>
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
    { key: 'usageDate', label: 'Usage date', className: 'whitespace-nowrap', render: r => (r.usageDate ? formatDate(String(r.usageDate).slice(0, 10)) : '') },
    { key: 'status', label: 'Status', render: r => (r.facility?.free === false ? 'Booked' : 'Freed') },
    { key: 'logged', label: 'Logged at', className: 'text-xs text-slate-600', render: r => formatStamp(r.date) },
  ]

  return (
    <section aria-label="Booking history">
      <Filters
        actions={(
          <>
            <Button variant="secondary" onClick={() => { setType(''); setName(''); setDate('') }}>Clear filters</Button>
            {history.data && rowsOf(history.data).length > 0 && <Button onClick={() => exportCsv(history.data)}>Download CSV</Button>}
          </>
        )}
      >
        <SelectField label="Facility type" value={type} onChange={e => { setType(e.target.value); setName('') }} placeholder="All types" options={Object.entries(TYPE_LABELS).map(([value, label]) => ({ value, label }))} className="w-40" />
        <SelectField label="Facility" value={name} onChange={e => setName(e.target.value)} placeholder="All facilities" options={names.map(f => ({ value: f.name, label: f.name }))} className="w-44" />
        <TextField label="Usage date" type="date" value={date} onChange={e => setDate(e.target.value)} className="w-44" />
      </Filters>
      <QueryView
        query={history}
        loadingMessage="Loading booking history..."
        errorTitle="Could not load booking history"
        isEmpty={list => rowsOf(list).length === 0}
        empty={<EmptyState title="No booking history matches these filters" />}
      >
        {list => (
          <>
            <p className="mb-2 text-sm text-slate-600" aria-live="polite">{rowsOf(list).length} record{rowsOf(list).length === 1 ? '' : 's'}</p>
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
    ['User', 'Hall Name', 'Date', 'Start Time', 'End Time', 'Event', 'Status', 'Requested At'],
    list.map(r => [r.userId, r.hallName, r.date, r.startTime, r.endTime, r.eventName, r.status, formatStamp(r.bookedAt)]),
    'hall_requests.csv',
  )
  const columns = [
    { key: 'userId', label: 'User' },
    { key: 'hallName', label: 'Hall' },
    { key: 'date', label: 'Date', className: 'whitespace-nowrap', render: r => formatDate(r.date) },
    { key: 'time', label: 'Time', className: 'whitespace-nowrap tabular-nums', render: r => `${r.startTime}–${r.endTime}` },
    { key: 'eventName', label: 'Event' },
    { key: 'status', label: 'Status', render: r => <StatusBadge status={r.status} /> },
    { key: 'bookedAt', label: 'Requested at', className: 'text-xs text-slate-600', render: r => formatStamp(r.bookedAt) },
  ]

  return (
    <section aria-label="Hall request history">
      <Filters
        actions={(
          <>
            <Button variant="secondary" onClick={() => { setHallName(''); setDate('') }}>Clear filters</Button>
            {requests.data?.length > 0 && <Button onClick={() => exportCsv(requests.data)}>Download CSV</Button>}
          </>
        )}
      >
        <TextField label="Hall name contains" type="search" value={hallName} onChange={e => setHallName(e.target.value)} className="w-52" />
        <TextField label="Date" type="date" value={date} onChange={e => setDate(e.target.value)} className="w-44" />
      </Filters>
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
