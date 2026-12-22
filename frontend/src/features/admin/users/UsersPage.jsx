import { useState } from 'react'
import { useApi } from '../../../hooks/useApi'
import PageHeader from '../../../components/layout/PageHeader'
import Tabs from '../../../components/ui/Tabs'
import { getPrograms, getUsers } from '../api'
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
  const programs = useApi(getPrograms, [])

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader description="Register users one at a time or from a CSV file, edit them, set new passwords, and delete users." />
      <Tabs label="User management" tabs={TABS} value={tab} onChange={setTab}>
        {tab === 'single' && <RegisterUserForm programs={programs} onDone={users.reload} />}
        {tab === 'bulk' && <BulkRegister onDone={users.reload} />}
        {tab === 'manage' && <ManageUsers query={users} programs={programs.data || []} />}
      </Tabs>
    </div>
  )
}
