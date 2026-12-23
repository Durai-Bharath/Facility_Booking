import { useState } from 'react'
import { ROLE_LABELS, ROLES, roleLabel } from '../../constants/roles'
import { getErrorMessage } from '../../lib/errors'
import { formatDate } from '../../lib/campusTime'
import { openPdf } from '../../lib/download'
import { useApi } from '../../hooks/useApi'
import { useConfirm, useToast } from '../../components/ui/feedback'
import Button from '../../components/ui/Button'
import DataTable from '../../components/ui/DataTable'
import FilterChips from '../../components/ui/FilterChips'
import Card from '../../components/ui/Card'
import PageHeader from '../../components/layout/PageHeader'
import { EmptyState, QueryView } from '../../components/ui/States'
import { decideHallRequest, getHallRequests, getRequestPdf, getUsers } from './api'

const ROLE_FILTERS = ['all', ROLES.STUDENT_REP, ROLES.CSEA]

/** Pending hall requests of CSEA and student reps for the admin to accept or reject (Q1). */
export default function RequestsPage() {
  const query = useApi(async () => {
    const [requests, users] = await Promise.all([getHallRequests({ status: 'pending' }), getUsers()])
    return { requests, users: Object.fromEntries(users.map(u => [u.userId, u])) }
  }, [])

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader description="Hall requests waiting for a decision. Accepting one rejects any other pending request that overlaps it. Admins and faculty book halls directly, so theirs don't appear here." />
      <QueryView query={query} loadingMessage="Loading requests..." errorTitle="Could not load requests">
        {({ requests, users }) => <HallRequests requests={requests} users={users} onChanged={query.reload} />}
      </QueryView>
    </div>
  )
}

function HallRequests({ requests, users, onChanged }) {
  const [role, setRole] = useState('all')
  const having = value => (value === 'all' ? requests : requests.filter(r => users[r.userId]?.role === value))
  const options = ROLE_FILTERS.map(value => ({ value, label: value === 'all' ? 'All' : ROLE_LABELS[value], count: having(value).length }))
  return (
    <Card title={`Hall requests (${requests.length})`}>
      <div className="mb-4"><FilterChips label="Filter by requester role" options={options} value={role} onChange={setRole} /></div>
      <RequestTable requests={having(role)} users={users} onChanged={onChanged} />
    </Card>
  )
}

function RequestTable({ requests, users, onChanged }) {
  const toast = useToast()
  const confirm = useConfirm()
  const [busyId, setBusyId] = useState(null)

  if (requests.length === 0) return <EmptyState title="No pending requests" />

  const decide = async (req, status) => {
    const ok = await confirm({
      title: `${status === 'accepted' ? 'Accept' : 'Reject'} this request?`,
      message: `${req.userName || req.userId}: ${req.hallName}, ${formatDate(req.date)} ${req.startTime}–${req.endTime} (${req.eventName}).`,
      confirmLabel: status === 'accepted' ? 'Accept' : 'Reject',
      danger: status === 'rejected',
    })
    if (!ok) return
    setBusyId(req._id)
    try {
      await decideHallRequest(req._id, status)
      toast.success(`Request ${status}.`)
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not update the request.'))
    } finally {
      setBusyId(null)
      onChanged()
    }
  }

  const viewPdf = async req => {
    try {
      await openPdf(() => getRequestPdf(req._id))
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not open the document.'))
    }
  }

  const columns = [
    { key: 'hallName', label: 'Hall' },
    { key: 'userId', label: 'User', render: r => <>{r.userName || r.userId}{r.userName && r.userName !== r.userId && <span className="block text-xs text-slate-500">{r.userId}</span>}</> },
    { key: 'role', label: 'Role', render: r => [roleLabel(users[r.userId]?.role), users[r.userId]?.classLabel].filter(Boolean).join(', ') },
    { key: 'date', label: 'Date', className: 'whitespace-nowrap', render: r => formatDate(r.date) },
    { key: 'eventName', label: 'Event' },
    { key: 'time', label: 'Time', className: 'whitespace-nowrap tabular-nums', render: r => `${r.startTime}–${r.endTime}` },
    {
      key: 'pdf', label: 'Document',
      render: r => (r.hasPdf
        ? <Button size="sm" variant="ghost" onClick={() => viewPdf(r)} aria-label={`View PDF for ${r.eventName}`}>View PDF</Button>
        : <span className="text-xs text-slate-500">No file</span>),
    },
    {
      key: 'actions', label: <span className="sr-only">Decision</span>,
      render: r => (
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="success" loading={busyId === r._id} disabled={busyId !== null} onClick={() => decide(r, 'accepted')} aria-label={`Accept ${r.eventName} by ${r.userId}`}>Accept</Button>
          <Button size="sm" variant="danger" disabled={busyId !== null} onClick={() => decide(r, 'rejected')} aria-label={`Reject ${r.eventName} by ${r.userId}`}>Reject</Button>
        </div>
      ),
    },
  ]
  return <DataTable columns={columns} rows={requests} rowKey={r => r._id} caption="Pending hall requests" />
}
