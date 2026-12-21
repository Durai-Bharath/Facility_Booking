import { useState } from 'react'
import { ROLE_LABELS, ROLES, roleLabel } from '../../constants/roles'
import { getErrorMessage } from '../../lib/errors'
import { openBase64Pdf } from '../../lib/download'
import { useApi } from '../../hooks/useApi'
import { useConfirm, useToast } from '../../components/ui/feedback'
import Button from '../../components/ui/Button'
import DataTable from '../../components/ui/DataTable'
import FilterChips from '../../components/ui/FilterChips'
import PageHeader from '../../components/layout/PageHeader'
import { EmptyState, QueryView } from '../../components/ui/States'
import { decideRequest, getRequests, getUsers } from './api'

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
      <PageHeader title="Pending Requests" description="Accepting a request rejects any other pending request that overlaps it." />
      <QueryView query={query} loadingMessage="Loading requests..." errorTitle="Could not load requests">
        {({ halls, audis, roles }) => (
          <>
            <HallRequests requests={halls} roles={roles} onChanged={query.reload} />
            <section className="rounded-xl bg-white p-6 shadow" aria-labelledby="audi-heading">
              <h2 id="audi-heading" className="mb-4 text-xl font-bold text-slate-900">Auditorium requests</h2>
              <RequestTable type="audi" requests={audis} roles={roles} onChanged={query.reload} />
            </section>
          </>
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
    <section className="mb-8 rounded-xl bg-white p-6 shadow" aria-labelledby="hall-heading">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h2 id="hall-heading" className="text-xl font-bold text-slate-900">Hall requests</h2>
        <FilterChips label="Filter by requester role" options={options} value={role} onChange={setRole} />
      </div>
      <RequestTable type="hall" requests={shown} roles={roles} onChanged={onChanged} />
    </section>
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
      message: `${req.userId}: ${place}, ${req.date} ${req.startTime}–${req.endTime} (${req.eventName}).`,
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

  const columns = [
    { key: 'place', label: type === 'hall' ? 'Hall' : 'Auditorium', render: r => (type === 'hall' ? r.hallName : r.venue) },
    { key: 'userId', label: 'User' },
    { key: 'role', label: 'Role', render: r => roleLabel(roles[r.userId]) },
    { key: 'date', label: 'Date' },
    { key: 'eventName', label: 'Event' },
    { key: 'time', label: 'Time', render: r => `${r.startTime}–${r.endTime}` },
    {
      key: 'pdf', label: 'Document',
      render: r => (r.pdf?.data
        ? <Button size="sm" variant="secondary" onClick={() => openBase64Pdf(r.pdf.data)}>View PDF</Button>
        : <span className="text-xs text-slate-500">No file</span>),
    },
    {
      key: 'actions', label: 'Decision',
      render: r => (
        <div className="flex gap-2">
          <Button size="sm" variant="success" loading={busyId === r._id} disabled={busyId !== null} onClick={() => decide(r, 'accepted')}>Accept</Button>
          <Button size="sm" variant="danger" disabled={busyId !== null} onClick={() => decide(r, 'rejected')}>Reject</Button>
        </div>
      ),
    },
  ]
  return <DataTable columns={columns} rows={requests} rowKey={r => r._id} caption={`Pending ${type === 'hall' ? 'hall' : 'auditorium'} requests`} />
}
