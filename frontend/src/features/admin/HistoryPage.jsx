import { useMemo, useState } from 'react'
import { typeName, useFacilityTypes } from '../../app/facilityTypes'
import { formatDate } from '../../lib/campusTime'
import { requestDate, requestTime, requestTitle } from '../../lib/requests'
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
import { filterRequests, getBookingHistory } from './api'

const userOf = r => r.userId?.userId || r.userId || ''
/** "Dr. John Doe (fac1)", or just the user ID when there is no name. */
const withId = (name, id) => (name && name !== id ? `${name} (${id})` : id)
const formatStamp = value => (value ? new Date(value).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }) : '')

function periodInfo(periodId) {
  const parsed = parsePeriodId(periodId)
  return parsed ? { periodNo: parsed.periodNo, day: WEEKDAY_NAMES[parsed.day] } : { periodNo: '', day: '' }
}

/** Booking history and request history, with filters and CSV export. */
const TABS = [{ key: 'bookings', label: 'Bookings by period' }, { key: 'requests', label: 'Events and requests' }]

export default function HistoryPage() {
  const [tab, setTab] = useState('bookings')
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader description="Every booking made or freed, and every event booking and request. Filter, then download as CSV." />
      <Tabs label="History" tabs={TABS} value={tab} onChange={setTab}>
        {tab === 'bookings' ? <BookingHistory /> : <RequestHistory />}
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
  const { types } = useFacilityTypes()
  const facilities = useApi(getAllFacilities, [])
  const filters = useMemo(() => ({ facilityType: type || undefined, facilityName: name || undefined, date: date || undefined }), [type, name, date])
  const history = usePagedApi(page => getBookingHistory({ ...filters, ...page }), [filters])
  const names = (facilities.data || []).filter(f => !type || f.type === type)

  const csv = useCsvExport(getBookingHistory, filters, list => downloadCSV(
    ['User', 'Name', 'Period ID', 'Day', 'Period', 'Facility', 'Type', 'Usage Date', 'Status', 'Logged At'],
    list.map(r => {
      const p = periodInfo(r.periodId)
      return [userOf(r), r.userId?.name || '', r.periodId, p.day, p.periodNo, r.facility?.name, r.facility?.type, r.usageDate, r.facility?.free === false ? 'Booked' : 'Freed', formatStamp(r.date)]
    }),
    'booking_history.csv',
  ))

  const columns = [
    { key: 'userId', label: 'User', render: r => withId(r.userId?.name, userOf(r)) },
    { key: 'periodId', label: 'Period ID' },
    { key: 'day', label: 'Day', render: r => periodInfo(r.periodId).day },
    { key: 'no', label: 'P#', render: r => periodInfo(r.periodId).periodNo },
    { key: 'facility', label: 'Facility', render: r => r.facility?.name },
    { key: 'type', label: 'Type', render: r => typeName(types, r.facility?.type) },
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
        <SelectField label="Facility type" value={type} onChange={e => { setType(e.target.value); setName('') }} placeholder="All types" options={types.map(t => ({ value: t.key, label: t.name }))} className="w-40" />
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

function RequestHistory() {
  const [name, setName] = useState('')
  const [date, setDate] = useState('')
  const filters = useMemo(() => ({ facilityName: name.trim() || undefined, date: date || undefined }), [name, date])
  const requests = usePagedApi(page => filterRequests({ ...filters, ...page }), [filters])

  const csv = useCsvExport(filterRequests, filters, list => downloadCSV(
    ['User', 'Name', 'Facility', 'Date', 'Start Time', 'End Time', 'For', 'Status', 'Reason', 'Requested At'],
    list.map(r => [r.userId, r.userName, r.facilityName, r.date || requestDate(r), r.startTime, r.endTime, requestTitle(r), r.status, r.decisionReason || '', formatStamp(r.bookedAt)]),
    'events_and_requests.csv',
  ))
  const columns = [
    { key: 'userId', label: 'User', render: r => withId(r.userName, r.userId) },
    { key: 'facilityName', label: 'Facility' },
    { key: 'date', label: 'Date', className: 'whitespace-nowrap', render: requestDate },
    { key: 'time', label: 'Time', className: 'whitespace-nowrap tabular-nums', render: requestTime },
    { key: 'eventName', label: 'For', render: requestTitle },
    { key: 'status', label: 'Status', render: r => <><StatusBadge status={r.status} />{r.decisionReason && <span className="mt-1 block max-w-xs break-words text-xs text-slate-600">{r.decisionReason}</span>}</> },
    { key: 'bookedAt', label: 'Requested at', className: 'text-xs text-slate-600', render: r => formatStamp(r.bookedAt) },
  ]

  return (
    <section aria-label="Event and request history">
      <Filters
        actions={(
          <>
            <Button variant="secondary" onClick={() => { setName(''); setDate('') }}>Clear filters</Button>
            {requests.data?.total > 0 && <Button loading={csv.exporting} onClick={csv.run}>Download CSV</Button>}
          </>
        )}
      >
        <TextField label="Facility name contains" type="search" value={name} onChange={e => setName(e.target.value)} className="w-52" />
        <TextField label="Date" type="date" value={date} onChange={e => setDate(e.target.value)} className="w-44" />
      </Filters>
      <QueryView
        query={requests}
        loadingMessage="Loading events and requests..."
        errorTitle="Could not load events and requests"
        isEmpty={page => page.items.length === 0}
        empty={<EmptyState title="No events or requests match these filters" />}
      >
        {page => (
          <>
            <DataTable columns={columns} rows={page.items} rowKey={r => r._id} caption="Events and requests" />
            <MoreRows query={requests} noun="requests" />
          </>
        )}
      </QueryView>
    </section>
  )
}
