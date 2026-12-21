import { useState } from 'react'
import { useAuth } from '../../app/auth'
import { ROLES } from '../../constants/roles'
import { canWithdraw } from '../../lib/requests'
import { formatDate } from '../../lib/campusTime'
import { getErrorMessage } from '../../lib/errors'
import { useApi } from '../../hooks/useApi'
import { useConfirm, useToast } from '../../components/ui/feedback'
import Button from '../../components/ui/Button'
import FilterChips from '../../components/ui/FilterChips'
import StatusBadge from '../../components/ui/StatusBadge'
import PageHeader from '../../components/layout/PageHeader'
import { EmptyState, QueryView } from '../../components/ui/States'
import { getMyAuditoriumRequests, getMyHallRequests, withdrawRequest } from './api'
import { downloadAuditoriumReceipt, downloadHallReceipt } from './receipts'

const FILTERS = ['all', 'pending', 'accepted', 'rejected', 'withdrawn']
const FILTER_LABELS = { all: 'All', pending: 'Pending', accepted: 'Accepted', rejected: 'Rejected', withdrawn: 'Withdrawn' }

/** The signed-in user's hall and auditorium requests in every status (Q5, Q6). */
export default function MessagesPage() {
  const { user } = useAuth()
  const mayRequestAuditorium = [ROLES.FACULTY, ROLES.SECRETARY].includes(user.role)
  const [filter, setFilter] = useState('all')

  const query = useApi(async () => {
    const [halls, audis] = await Promise.all([
      getMyHallRequests(),
      mayRequestAuditorium ? getMyAuditoriumRequests() : [],
    ])
    return [...halls.map(r => ({ ...r, type: 'hall' })), ...audis.map(r => ({ ...r, type: 'audi' }))]
      .sort((a, b) => new Date(b.bookedAt) - new Date(a.bookedAt))
  }, [mayRequestAuditorium])

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader description="Your hall and auditorium requests, newest first. Withdraw a request or download the receipt of an accepted one." />
      <QueryView query={query} loadingMessage="Loading your requests..." errorTitle="Could not load your requests">
        {items => {
          const visible = filter === 'all' ? items : items.filter(i => i.status === filter)
          return (
            <>
              <div className="mb-4">
                <FilterChips
                  label="Filter by status"
                  value={filter}
                  onChange={setFilter}
                  options={FILTERS.map(f => ({ value: f, label: FILTER_LABELS[f], count: f === 'all' ? undefined : items.filter(i => i.status === f).length }))}
                />
              </div>
              {visible.length === 0
                ? <EmptyState title={items.length === 0 ? 'You have not made any requests yet' : 'No requests with this status'} />
                : (
                  <ul className="card divide-y divide-slate-100">
                    {visible.map(item => <RequestCard key={`${item.type}-${item._id}`} item={item} onChanged={query.reload} />)}
                  </ul>
                )}
            </>
          )
        }}
      </QueryView>
    </div>
  )
}

function RequestCard({ item, onChanged }) {
  const toast = useToast()
  const confirm = useConfirm()
  const [busy, setBusy] = useState(false)
  const isHall = item.type === 'hall'
  const place = isHall ? item.hallName : item.venue

  const handleWithdraw = async () => {
    const ok = await confirm({
      title: 'Withdraw this request?',
      message: `Your request for ${place} on ${formatDate(item.date)} (${item.startTime}–${item.endTime}) will be withdrawn${item.status === 'accepted' ? ' and the venue released' : ''}.`,
      confirmLabel: 'Withdraw',
      danger: true,
    })
    if (!ok) return
    setBusy(true)
    try {
      await withdrawRequest(item.type, item._id)
      toast.success('Request withdrawn.')
      onChanged()
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not withdraw the request.'))
    } finally {
      setBusy(false)
    }
  }

  const handleReceipt = async () => {
    try {
      await (isHall ? downloadHallReceipt(item) : downloadAuditoriumReceipt(item))
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not create the receipt.'))
    }
  }

  return (
    <li className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-start sm:gap-6 sm:px-6">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={item.status} />
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">{isHall ? 'Hall' : 'Auditorium'}</span>
        </div>
        <h2 className="mt-1 font-semibold text-slate-900">{item.eventName || 'Event'}</h2>
        <p className="text-sm text-slate-700"><span>{place}</span> · {formatDate(item.date)}, {item.startTime}–{item.endTime}</p>
        <p className="mt-0.5 text-xs text-slate-500">Requested {new Date(item.bookedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })}</p>
      </div>
      {(item.status === 'accepted' || canWithdraw(item)) && (
        <div className="flex flex-wrap gap-2 sm:justify-end">
          {item.status === 'accepted' && <Button size="sm" variant="secondary" onClick={handleReceipt}>Download receipt</Button>}
          {canWithdraw(item) && <Button size="sm" variant="danger-ghost" loading={busy} onClick={handleWithdraw}>Withdraw request</Button>}
        </div>
      )}
    </li>
  )
}
