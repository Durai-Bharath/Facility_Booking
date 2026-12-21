import { useState } from 'react'
import { HALL_SLOTS, PERIOD_TIMES } from '../../constants/periods'
import { formatDate, hasStarted, timesOverlap, todayStr } from '../../lib/campusTime'
import { getErrorMessage } from '../../lib/errors'
import { useApi } from '../../hooks/useApi'
import { useConfirm, useToast } from '../../components/ui/feedback'
import Button from '../../components/ui/Button'
import CampusDatePicker from '../../components/ui/CampusDatePicker'
import PageHeader from '../../components/layout/PageHeader'
import { EmptyState, QueryView } from '../../components/ui/States'
import { getAllFacilities, getBookableDates, getUsage } from '../booking/api'
import { FACILITY_FILTERS, TYPE_STYLES, matchesFilter } from '../booking/facilityFilters'
import { adminFreeHall, adminFreePeriod } from './api'

/** Who uses which facility on a date; the admin can free a booked period or withdraw a hall booking. */
export default function UsageDashboardPage() {
  const setup = useApi(async () => {
    const [dates, facilities] = await Promise.all([getBookableDates(), getAllFacilities()])
    return { dates, facilities }
  }, [])

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Facility Usage" description="Bookings and classes per facility. Freeing a slot emails the people affected." />
      <QueryView
        query={setup}
        loadingMessage="Loading facilities..."
        errorTitle="Could not load the dashboard"
        isEmpty={d => d.dates.length === 0}
        empty={<EmptyState title="No generated dates">Generate week timetables under Timetable first.</EmptyState>}
      >
        {({ dates, facilities }) => <Usage dates={dates} facilities={facilities} />}
      </QueryView>
    </div>
  )
}

function Usage({ dates, facilities }) {
  const today = todayStr()
  const [date, setDate] = useState(dates.includes(today) ? today : dates[0])
  const [filter, setFilter] = useState('')
  const usage = useApi(() => getUsage(date), [date])
  const shown = facilities.filter(f => matchesFilter(f, filter))

  return (
    <>
      <div className="mb-6 flex flex-wrap items-start gap-8">
        <div>
          <p className="mb-1 text-sm font-semibold text-slate-700">Date: {formatDate(date)}</p>
          <CampusDatePicker value={date} dates={dates} onChange={setDate} />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="usage-filter" className="text-sm font-semibold text-slate-700">Facility type</label>
          <select id="usage-filter" value={filter} onChange={e => setFilter(e.target.value)} className="w-48 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40">
            {FACILITY_FILTERS.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
          </select>
        </div>
      </div>
      <QueryView query={usage} loadingMessage="Loading usage..." errorTitle="Could not load usage for this date">
        {byName => (shown.length === 0
          ? <EmptyState title="No facilities match this filter" />
          : (
            <ul className="flex flex-col gap-5">
              {shown.map(f => (
                <FacilityUsage key={f.name} facility={f} date={date} usage={byName[f.name]?.usage || []} onChanged={usage.reload} />
              ))}
            </ul>
          ))}
      </QueryView>
    </>
  )
}

function FacilityUsage({ facility, date, usage, onChanged }) {
  const toast = useToast()
  const confirm = useConfirm()
  const [busy, setBusy] = useState(false)
  const isHall = facility.type === 'hall'
  const slots = isHall ? HALL_SLOTS : PERIOD_TIMES

  const free = async match => {
    const what = isHall
      ? `the whole hall booking ${match.startTime}–${match.endTime} (${match.eventName || 'event'}) by ${match.bookedBy}`
      : `period ${match.periodNo} (${match.bookedBy}${match.courseCode ? `, ${match.courseCode}` : ''})`
    const ok = await confirm({
      title: `Free ${facility.name} on ${formatDate(date)}?`,
      message: `This releases ${what}. The people affected are emailed.`,
      confirmLabel: 'Free slot',
      danger: true,
    })
    if (!ok) return
    setBusy(true)
    try {
      const result = isHall
        ? await adminFreeHall({ hallName: facility.name, date, startTime: match.startTime, endTime: match.endTime, userId: match.bookedBy })
        : await adminFreePeriod({ facilityName: facility.name, type: facility.type, date, periodNo: match.periodNo })
      toast.success(result?.message || 'Slot freed.')
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not free the slot.'))
    } finally {
      setBusy(false)
      onChanged()
    }
  }

  return (
    <li className={`rounded-xl border-2 p-4 ${TYPE_STYLES[facility.type] || 'border-slate-300 bg-slate-50 text-slate-800'}`}>
      <h2 className="mb-3 text-center text-base font-bold">{facility.name}</h2>
      <ol className="flex flex-wrap gap-2">
        {slots.map((slot, i) => {
          const match = isHall
            ? usage.find(u => timesOverlap(u.startTime, u.endTime, slot.start, slot.end))
            : usage.find(u => u.periodNo === i + 1)
          return (
            <li key={slot.start} className={`min-w-[100px] rounded border px-2 py-2 text-center text-xs ${match ? 'border-red-300 bg-red-100' : 'border-slate-200 bg-white'}`}>
              <div className="font-semibold text-slate-900">{slot.start}–{slot.end}</div>
              <div className={match ? 'text-red-700' : 'text-green-700'}>
                {match ? (isHall ? `${match.bookedBy}: ${match.eventName || ''}` : match.bookedBy) : 'Free'}
              </div>
              {match && !hasStarted(date, slot.start) && (
                <Button size="sm" variant="success" className="mt-1 !px-2 !py-0.5" disabled={busy} onClick={() => free(match)}>Free</Button>
              )}
            </li>
          )
        })}
      </ol>
    </li>
  )
}
