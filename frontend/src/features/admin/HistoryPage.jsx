import { useMemo, useState } from 'react'
import { formatDate } from '../../lib/campusTime'
import { WEEKDAY_NAMES, parsePeriodId } from '../../constants/periods'
import { downloadCSV } from '../../lib/download'
import { useApi } from '../../hooks/useApi'
import { usePagedApi } from '../../hooks/usePagedApi'
import { fetchAllPages } from '../../lib/paging'
import { getErrorMessage } from '../../lib/errors'
import { useToast } from '../../components/ui/feedback'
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

/** "Showing N of M" and a button for the next page. */
function MoreRows({ query, noun }) {
  const { data, hasMore, loadMore, loadingMore, moreError } = query
  return (
    <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-slate-600">
      <span aria-live="polite">Showing {data.items.length} of {data.total} {noun}</span>
      {hasMore && <Button size="sm" variant="secondary" loading={loadingMore} onClick={loadMore}>Show more</Button>}
      {moreError && <span role="alert" className="text-red-700">{getErrorMessage(moreError, 'Could not load more.')}</span>}
    </div>
  )
}

/** Downloads every row matching the filters (not just the loaded pages) as CSV. */
function useCsvExport(fetchPage, filters, toCsv) {
  const toast = useToast()
  const [exporting, setExporting] = useState(false)
  const run = async () => {
    setExporting(true)
    try {
      toCsv(await fetchAllPages(fetchPage, filters))
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not download the CSV.'))
    } finally {
      setExporting(false)
    }
  }
  return { exporting, run }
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
  const filters = useMemo(() => ({ facilityType: type || undefined, facilityName: name || undefined, date: date || undefined }), [type, name, date])
  const history = usePagedApi(page => getBookingHistory({ ...filters, ...page }), [filters])
  const names = (facilities.data || []).filter(f => !type || f.type === type)

  const csv = useCsvExport(getBookingHistory, filters, list => downloadCSV(
    ['User', 'Period ID', 'Day', 'Period', 'Facility', 'Type', 'Usage Date', 'Status', 'Logged At'],
    list.map(r => {
      const p = periodInfo(r.periodId)
      return [userOf(r), r.periodId, p.day, p.periodNo, r.facility?.name, r.facility?.type, r.usageDate, r.facility?.free === false ? 'Booked' : 'Freed', formatStamp(r.date)]
    }),
    'booking_history.csv',
  ))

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
            {history.data?.total > 0 && <Button loading={csv.exporting} onClick={csv.run}>Download CSV</Button>}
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
        isEmpty={page => page.items.length === 0}
        empty={<EmptyState title="No booking history matches these filters" />}
      >
        {page => (
          <>
            <DataTable columns={columns} rows={page.items} rowKey={(r, i) => r._id || i} caption="Booking history" />
            <MoreRows query={history} noun="records" />
          </>
        )}
      </QueryView>
    </section>
  )
}

function HallRequestHistory() {
  const [hallName, setHallName] = useState('')
  const [date, setDate] = useState('')
  const filters = useMemo(() => ({ hallName: hallName.trim() || undefined, date: date || undefined }), [hallName, date])
  const requests = usePagedApi(page => filterHallRequests({ ...filters, ...page }), [filters])

  const csv = useCsvExport(filterHallRequests, filters, list => downloadCSV(
    ['User', 'Hall Name', 'Date', 'Start Time', 'End Time', 'Event', 'Status', 'Requested At'],
    list.map(r => [r.userId, r.hallName, r.date, r.startTime, r.endTime, r.eventName, r.status, formatStamp(r.bookedAt)]),
    'hall_requests.csv',
  ))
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
            {requests.data?.total > 0 && <Button loading={csv.exporting} onClick={csv.run}>Download CSV</Button>}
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
        isEmpty={page => page.items.length === 0}
        empty={<EmptyState title="No hall requests match these filters" />}
      >
        {page => (
          <>
            <DataTable columns={columns} rows={page.items} rowKey={r => r._id} caption="Hall requests" />
            <MoreRows query={requests} noun="requests" />
          </>
        )}
      </QueryView>
    </section>
  )
}
