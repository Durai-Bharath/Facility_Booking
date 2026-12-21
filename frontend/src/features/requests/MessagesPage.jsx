import { useState } from 'react'
import { useAuth } from '../../app/auth'
import { ROLES } from '../../constants/roles'
import { canWithdraw } from '../../lib/requests'
import { getErrorMessage } from '../../lib/errors'
import { useApi } from '../../hooks/useApi'
import { useConfirm, useToast } from '../../components/ui/feedback'
import Button from '../../components/ui/Button'
import StatusBadge from '../../components/ui/StatusBadge'
import PageHeader from '../../components/layout/PageHeader'
import { EmptyState, QueryView } from '../../components/ui/States'
import { getMyAuditoriumRequests, getMyHallRequests, withdrawRequest } from './api'
import { downloadAuditoriumReceipt, downloadHallReceipt } from './receipts'

const FILTERS = ['all', 'pending', 'accepted', 'rejected', 'withdrawn']
const FILTER_LABELS = { all: 'All', pending: 'Pending', accepted: 'Accepted', rejected: 'Rejected', withdrawn: 'Withdrawn' }
const CARD_BORDER = {
  pending: 'border-amber-300 bg-amber-50',
  accepted: 'border-green-400 bg-green-50',
  rejected: 'border-red-400 bg-red-50',
  withdrawn: 'border-slate-300 bg-slate-50',
}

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
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Messages" description="Your hall and auditorium requests and their status." />
      <QueryView query={query} loadingMessage="Loading your requests..." errorTitle="Could not load your requests">
        {items => {
          const visible = filter === 'all' ? items : items.filter(i => i.status === filter)
          return (
            <>
              <div role="group" aria-label="Filter by status" className="mb-6 flex flex-wrap gap-2">
                {FILTERS.map(f => (
                  <button
                    key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}
                    className={`rounded-full border px-4 py-1.5 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${filter === f ? 'border-primary bg-primary text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}
                  >
                    {FILTER_LABELS[f]}
                    {f !== 'all' && <span className="ml-1.5 text-xs opacity-80">({items.filter(i => i.status === f).length})</span>}
                  </button>
                ))}
              </div>
              {visible.length === 0
                ? <EmptyState title={items.length === 0 ? 'You have not made any requests yet' : 'No requests with this status'} />
                : (
                  <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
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
      message: `Your request for ${place} on ${item.date} (${item.startTime}–${item.endTime}) will be withdrawn${item.status === 'accepted' ? ' and the venue released' : ''}.`,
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
    <li className={`flex flex-col gap-2 rounded-xl border-2 p-5 shadow-sm ${CARD_BORDER[item.status] || 'border-slate-300 bg-white'}`}>
      <div className="mb-1 flex items-center justify-between gap-2">
        <h2 className="text-xs font-bold uppercase tracking-wide text-slate-700">{isHall ? 'Hall' : 'Auditorium'}</h2>
        <StatusBadge status={item.status} />
      </div>
      <dl className="space-y-1 text-sm text-slate-800">
        <div><dt className="inline font-semibold">{isHall ? 'Hall' : 'Venue'}: </dt><dd className="inline">{place}</dd></div>
        <div><dt className="inline font-semibold">Date: </dt><dd className="inline">{item.date}</dd></div>
        {item.eventName && <div><dt className="inline font-semibold">Event: </dt><dd className="inline">{item.eventName}</dd></div>}
        <div><dt className="inline font-semibold">Time: </dt><dd className="inline">{item.startTime} – {item.endTime}</dd></div>
      </dl>
      <p className="text-xs text-slate-500">Requested {new Date(item.bookedAt).toLocaleString()}</p>
      {item.status === 'accepted' && <Button size="sm" onClick={handleReceipt}>Download receipt</Button>}
      {canWithdraw(item) && <Button size="sm" variant="secondary" loading={busy} onClick={handleWithdraw}>Withdraw request</Button>}
    </li>
  )
}
