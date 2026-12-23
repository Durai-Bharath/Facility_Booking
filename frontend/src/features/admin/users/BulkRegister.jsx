import { ALL_ROLES, roleLabel } from '../../../constants/roles'
import BulkImport from '../BulkImport'
import { registerUsers } from '../api'
import { CSV_COLUMNS, parseUsersCsv } from './csv'

const SAMPLE = `${CSV_COLUMNS.join(',')}
faculty4,pass123,faculty,faculty4@ceg.ac.in,Dr. John Doe
rep4,pass123,student_rep,rep4@ceg.ac.in,Asha Kumar,BE CSE,2,P
csea2,pass123,csea,csea2@ceg.ac.in,Ravi Menon`

const COLUMNS = [
  { key: 'userId', label: 'User ID', className: 'font-medium' },
  { key: 'name', label: 'Name' },
  { key: 'password', label: 'Password', render: u => <span aria-label="hidden">{'•'.repeat(Math.min(u.password.length, 12))}</span> },
  { key: 'role', label: 'Role', render: u => roleLabel(u.role) },
  { key: 'email', label: 'Email' },
  { key: 'class', label: 'Class', render: u => [u.program, u.year && `Year ${u.year}`, u.batch].filter(Boolean).join(' · ') },
]

export default function BulkRegister({ onDone }) {
  return (
    <div className="mx-auto max-w-3xl card card-body">
      <BulkImport
        noun="user" idKey="userId" submitVerb="Register" sample={SAMPLE} columns={COLUMNS}
        hint={`Valid roles: ${ALL_ROLES.join(', ')}. Everyone needs a name. Student reps also need a program and year, and a batch if the program has batches.`}
        parse={parseUsersCsv} save={registerUsers} onDone={onDone}
      />
    </div>
  )
}
