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
import { decideRequest, getRequestPdf, getRequests, getUsers } from './api'

const HALL_ROLE_FILTERS = ['all', ROLES.FACULTY, ROLES.STUDENT_REP, ROLES.SECRETARY]

/** Pending hall and auditorium requests for the admin to accept or reject (Q1). */
export default function RequestsPage() {
  const query = useApi(async () => {
    const [halls, audis, users] = await Promise.all([
      getRequests('hall', { status: 'pending' }),
      getRequests('audi', { status: 'pending' }),
      getUsers(),
    ])
    return { halls, audis, roles: Object.fromEntries(users.map(u => [u.userId, u.role])) }
  }, [])

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader description="Requests waiting for a decision. Accepting one rejects any other pending request that overlaps it." />
      <QueryView query={query} loadingMessage="Loading requests..." errorTitle="Could not load requests">
        {({ halls, audis, roles }) => (
          <div className="space-y-6">
            <HallRequests requests={halls} roles={roles} onChanged={query.reload} />
            <Card title={`Auditorium requests (${audis.length})`}>
              <RequestTable type="audi" requests={audis} roles={roles} onChanged={query.reload} />
            </Card>
          </div>
        )}
      </QueryView>
    </div>
  )
}

function HallRequests({ requests, roles, onChanged }) {
  const [role, setRole] = useState('all')
  const shown = role === 'all' ? requests : requests.filter(r => roles[r.userId] === role)
  const options = HALL_ROLE_FILTERS.map(value => ({
    value,
    label: value === 'all' ? 'All' : ROLE_LABELS[value],
    count: value === 'all' ? requests.length : requests.filter(r => roles[r.userId] === value).length,
  }))
  return (
    <Card title={`Hall requests (${requests.length})`}>
      <div className="mb-4"><FilterChips label="Filter by requester role" options={options} value={role} onChange={setRole} /></div>
      <RequestTable type="hall" requests={shown} roles={roles} onChanged={onChanged} />
    </Card>
  )
}

function RequestTable({ type, requests, roles, onChanged }) {
  const toast = useToast()
  const confirm = useConfirm()
  const [busyId, setBusyId] = useState(null)

  if (requests.length === 0) return <EmptyState title="No pending requests" />

  const decide = async (req, status) => {
    const place = type === 'hall' ? req.hallName : req.venue
    const ok = await confirm({
      title: `${status === 'accepted' ? 'Accept' : 'Reject'} this request?`,
      message: `${req.userId}: ${place}, ${formatDate(req.date)} ${req.startTime}–${req.endTime} (${req.eventName}).`,
      confirmLabel: status === 'accepted' ? 'Accept' : 'Reject',
      danger: status === 'rejected',
    })
    if (!ok) return
    setBusyId(req._id)
    try {
      await decideRequest(type, req._id, status)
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
      await openPdf(() => getRequestPdf(type, req._id))
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not open the document.'))
    }
  }

  const columns = [
    { key: 'place', label: type === 'hall' ? 'Hall' : 'Auditorium', render: r => (type === 'hall' ? r.hallName : r.venue) },
    { key: 'userId', label: 'User' },
    { key: 'role', label: 'Role', render: r => roleLabel(roles[r.userId]) },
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
  return <DataTable columns={columns} rows={requests} rowKey={r => r._id} caption={`Pending ${type === 'hall' ? 'hall' : 'auditorium'} requests`} />
}
