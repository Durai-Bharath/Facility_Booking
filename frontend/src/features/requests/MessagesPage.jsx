import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../app/auth'
import { ROLES } from '../../constants/roles'
import { canWithdraw, requestDate, requestFacility, requestTime, requestTitle } from '../../lib/requests'
import { getErrorMessage } from '../../lib/errors'
import { useApi } from '../../hooks/useApi'
import { useConfirm, useToast } from '../../components/ui/feedback'
import Button from '../../components/ui/Button'
import FilterChips from '../../components/ui/FilterChips'
import StatusBadge from '../../components/ui/StatusBadge'
import PageHeader from '../../components/layout/PageHeader'
import { EmptyState, QueryView } from '../../components/ui/States'
import { getMyRequests, withdrawRequest } from './api'
import { downloadReceipt } from './receipts'

const FILTERS = ['all', 'pending', 'accepted', 'rejected', 'withdrawn']
const FILTER_LABELS = { all: 'All', pending: 'Pending', accepted: 'Accepted', rejected: 'Rejected', withdrawn: 'Withdrawn' }

const DESCRIPTIONS = {
  [ROLES.FACULTY]: 'Your event bookings, newest first. Withdraw one you no longer need, or download its receipt.',
  [ROLES.CSEA]: 'Your event requests, newest first. Withdraw a request or download the receipt of an accepted one.',
  [ROLES.STUDENT_REP]: 'Your requests for a hall for your class, newest first. An accepted one is in the class timetable.',
}

/** The signed-in user's event bookings and requests in every status (Q5, Q6). */
export default function MessagesPage() {
  const { user } = useAuth()
  const [filter, setFilter] = useState('all')

  const query = useApi(getMyRequests, []) // newest first

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader description={DESCRIPTIONS[user.role]} />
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
                ? <EmptyState title={items.length === 0 ? 'Nothing here yet' : 'Nothing with this status'} />
                : (
                  <ul className="card divide-y divide-slate-100">
                    {visible.map(item => <RequestCard key={item._id} item={item} onChanged={query.reload} />)}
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
  const accepted = item.status === 'accepted'
  const isClass = item.purpose === 'class'

  const handleWithdraw = async () => {
    const ok = await confirm({
      title: `Withdraw this ${accepted ? 'booking' : 'request'}?`,
      message: `${item.facilityName}, ${requestDate(item)} (${requestTime(item)}) will be withdrawn${accepted ? ' and the facility released' : ''}.`,
      confirmLabel: 'Withdraw',
      danger: true,
    })
    if (!ok) return
    setBusy(true)
    try {
      await withdrawRequest(item._id)
      toast.success(`${item.facilityName} withdrawn.`)
      onChanged()
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not withdraw the request.'))
    } finally {
      setBusy(false)
    }
  }

  const handleReceipt = async () => {
    try {
      await downloadReceipt(item)
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not create the receipt.'))
    }
  }

  return (
    <li className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-start sm:gap-6 sm:px-6">
      <div className="min-w-0 flex-1">
        <StatusBadge status={item.status} />
        <h2 className="mt-1 font-semibold text-slate-900">{requestTitle(item)}</h2>
        <p className="text-sm text-slate-700"><span>{requestFacility(item)}</span> · {requestDate(item)}, {requestTime(item)}</p>
        {item.decisionReason && <p className="mt-1 break-words text-sm text-slate-900"><span className="font-medium">Reason:</span> {item.decisionReason}</p>}
        <p className="mt-0.5 text-xs text-slate-500">Requested {new Date(item.bookedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })}</p>
      </div>
      {accepted && isClass && <p className="text-sm">In your <Link to="/timetable">class timetable</Link>; free or remove it there.</p>}
      {((accepted && !isClass) || canWithdraw(item)) && (
        <div className="flex flex-wrap gap-2 sm:justify-end">
          {accepted && !isClass && <Button size="sm" variant="secondary" onClick={handleReceipt}>Download receipt</Button>}
          {canWithdraw(item) && <Button size="sm" variant="danger-ghost" loading={busy} onClick={handleWithdraw}>Withdraw</Button>}
        </div>
      )}
    </li>
  )
}
