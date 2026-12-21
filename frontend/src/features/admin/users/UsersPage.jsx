import { useState } from 'react'
import { useApi } from '../../../hooks/useApi'
import PageHeader from '../../../components/layout/PageHeader'
import { getUsers } from '../api'
import RegisterUserForm from './RegisterUserForm'
import BulkRegister from './BulkRegister'
import ManageUsers from './ManageUsers'

const TABS = [
  { key: 'single', label: 'Register user' },
  { key: 'bulk', label: 'Bulk register' },
  { key: 'manage', label: 'Manage users' },
]

/** Register users one at a time or from CSV, and list or delete users. */
export default function UsersPage() {
  const [tab, setTab] = useState('single')
  const users = useApi(getUsers, [])

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="User Management" />
      <div role="tablist" aria-label="User management" className="mx-auto mb-6 flex w-fit gap-1 rounded-xl bg-white p-1 shadow">
        {TABS.map(t => (
          <button
            key={t.key} id={`tab-${t.key}`} type="button" role="tab" aria-selected={tab === t.key} aria-controls={`panel-${t.key}`}
            onClick={() => setTab(t.key)}
            className={`rounded-lg px-5 py-2 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${tab === t.key ? 'bg-primary text-white' : 'text-slate-700 hover:bg-slate-50'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'single' && <RegisterUserForm onDone={users.reload} />}
        {tab === 'bulk' && <BulkRegister onDone={users.reload} />}
        {tab === 'manage' && <ManageUsers query={users} />}
      </div>
    </div>
  )
}
