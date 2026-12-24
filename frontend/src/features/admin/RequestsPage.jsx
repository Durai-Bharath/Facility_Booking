import { useState } from 'react'
import { ROLE_LABELS, ROLES, roleLabel } from '../../constants/roles'
import { getErrorMessage } from '../../lib/errors'
import { requestDate, requestFacility, requestTime, requestTitle } from '../../lib/requests'
import { openPdf } from '../../lib/download'
import { useApi } from '../../hooks/useApi'
import { useConfirm, useToast } from '../../components/ui/feedback'
import Button from '../../components/ui/Button'
import DataTable from '../../components/ui/DataTable'
import FilterChips from '../../components/ui/FilterChips'
import Card from '../../components/ui/Card'
import PageHeader from '../../components/layout/PageHeader'
import { EmptyState, QueryView } from '../../components/ui/States'
import { decideRequest, getRequests, getRequestPdf, getUsers } from './api'

const ROLE_FILTERS = ['all', ROLES.STUDENT_REP, ROLES.CSEA]

/** Pending requests for the admin to accept or reject (Q1): CSEA's for events, student reps' for a hall for a class. */
export default function RequestsPage() {
  const query = useApi(async () => {
    const [requests, users] = await Promise.all([getRequests({ status: 'pending' }), getUsers()])
    return { requests, users: Object.fromEntries(users.map(u => [u.userId, u])) }
  }, [])

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader description="Requests waiting for a decision: events of CSEA, and halls student reps need for a class. Accepting one rejects any other pending request that overlaps it. Faculty book directly, so theirs don't appear here." />
      <QueryView query={query} loadingMessage="Loading requests..." errorTitle="Could not load requests">
        {({ requests, users }) => <PendingRequests requests={requests} users={users} onChanged={query.reload} />}
      </QueryView>
    </div>
  )
}

function PendingRequests({ requests, users, onChanged }) {
  const [role, setRole] = useState('all')
  const having = value => (value === 'all' ? requests : requests.filter(r => users[r.userId]?.role === value))
  const options = ROLE_FILTERS.map(value => ({ value, label: value === 'all' ? 'All' : ROLE_LABELS[value], count: having(value).length }))
  return (
    <Card title={`Requests (${requests.length})`}>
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
    const answer = await confirm({
      title: `${status === 'accepted' ? 'Accept' : 'Reject'} this request?`,
      message: `${req.userName || req.userId}: ${requestFacility(req)}, ${requestDate(req)}, ${requestTime(req)}: ${requestTitle(req)}.${req.weekly && status === 'accepted' ? ` It is reserved every week of the semester${req.movesFrom ? `, and ${req.movesFrom} is released` : ''}.` : ''}`,
      confirmLabel: status === 'accepted' ? 'Accept' : 'Reject',
      danger: status === 'rejected',
      reasonFor: status === 'rejected' ? 'The requester' : undefined,
    })
    if (!answer) return
    setBusyId(req._id)
    try {
      await decideRequest(req._id, status, answer.reason)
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
    { key: 'facilityName', label: 'Facility', render: r => <>{r.facilityName}{r.movesFrom && <span className="block text-xs text-slate-500">instead of {r.movesFrom}</span>}</> },
    { key: 'userId', label: 'User', render: r => <>{r.userName || r.userId}{r.userName && r.userName !== r.userId && <span className="block text-xs text-slate-500">{r.userId}</span>}</> },
    { key: 'role', label: 'Role', render: r => [roleLabel(users[r.userId]?.role), users[r.userId]?.classLabel].filter(Boolean).join(', ') },
    { key: 'date', label: 'Date', className: 'whitespace-nowrap', render: requestDate },
    { key: 'eventName', label: 'For', render: r => <>{requestTitle(r)}{r.facultyName && <span className="block text-xs text-slate-500">{r.facultyName}</span>}</> },
    { key: 'time', label: 'Time', className: 'whitespace-nowrap tabular-nums', render: requestTime },
    {
      key: 'pdf', label: 'Document',
      render: r => (r.hasPdf
        ? <Button size="sm" variant="ghost" onClick={() => viewPdf(r)} aria-label={`View PDF for ${requestTitle(r)}`}>View PDF</Button>
        : <span className="text-xs text-slate-500">No file</span>),
    },
    {
      key: 'actions', label: <span className="sr-only">Decision</span>,
      render: r => (
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="success" loading={busyId === r._id} disabled={busyId !== null} onClick={() => decide(r, 'accepted')} aria-label={`Accept ${requestTitle(r)} by ${r.userId}`}>Accept</Button>
          <Button size="sm" variant="danger" disabled={busyId !== null} onClick={() => decide(r, 'rejected')} aria-label={`Reject ${requestTitle(r)} by ${r.userId}`}>Reject</Button>
        </div>
      ),
    },
  ]
  return <DataTable columns={columns} rows={requests} rowKey={r => r._id} caption="Pending requests" />
}
