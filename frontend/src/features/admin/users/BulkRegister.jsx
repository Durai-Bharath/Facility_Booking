import { useRef, useState } from 'react'
import { ALL_ROLES, roleLabel } from '../../../constants/roles'
import { getErrorMessage } from '../../../lib/errors'
import Button from '../../../components/ui/Button'
import DataTable from '../../../components/ui/DataTable'
import { registerUsers } from '../api'
import { CSV_COLUMNS, parseUsersCsv } from './csv'

const SAMPLE = `${CSV_COLUMNS.join(',')}
faculty4,pass123,faculty,faculty4@ceg.ac.in,Dr. John Doe
rep4,pass123,student_rep,rep4@ceg.ac.in,,BE CSE,2,P
csea2,pass123,csea,csea2@ceg.ac.in`

export default function BulkRegister({ onDone }) {
  const [text, setText] = useState('')
  const [parsed, setParsed] = useState(null)
  const [result, setResult] = useState(null)
  const [saving, setSaving] = useState(false)
  const fileRef = useRef(null)

  const reset = value => { setText(value); setParsed(null); setResult(null) }

  const onFile = e => {
    const file = e.target.files[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = ev => reset(String(ev.target.result))
    reader.readAsText(file)
    e.target.value = ''
  }

  const submit = async () => {
    setSaving(true)
    setResult(null)
    try {
      const res = await registerUsers(parsed.users)
      setResult(res)
      if (res.created.length > 0) {
        setText('')
        setParsed(null)
        onDone()
      }
    } catch (err) {
      setResult({ created: [], failed: [{ userId: 'all', reason: getErrorMessage(err, 'Server error') }] })
    } finally {
      setSaving(false)
    }
  }

  const columns = [
    { key: 'userId', label: 'User ID', className: 'font-medium' },
    { key: 'password', label: 'Password', render: u => <span aria-label="hidden">{'•'.repeat(Math.min(u.password.length, 12))}</span> },
    { key: 'role', label: 'Role', render: u => roleLabel(u.role) },
    { key: 'email', label: 'Email' },
    { key: 'details', label: 'Name or class', render: u => u.name || [u.program, u.year && `Year ${u.year}`, u.batch].filter(Boolean).join(' · ') },
  ]

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5 card card-body">
      <div className="rounded-lg bg-slate-50 p-4 text-sm text-slate-700">
        <p className="mb-1 font-semibold">CSV format, one user per line:</p>
        <pre className="overflow-x-auto rounded border border-slate-200 bg-white px-2 py-1 font-mono text-xs">{SAMPLE}</pre>
        <p className="mt-1.5 text-xs text-slate-600">Valid roles: {ALL_ROLES.join(', ')}. Faculty need a name. Student reps need a program and year, and a batch if the program has batches.</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => fileRef.current.click()}>Upload CSV file</Button>
        <input ref={fileRef} type="file" accept=".csv,.txt,text/csv" onChange={onFile} className="hidden" aria-hidden="true" tabIndex={-1} />
        <span className="text-sm text-slate-500">or paste below</span>
      </div>
      <label htmlFor="bulk-csv" className="sr-only">Users as CSV</label>
      <textarea
        id="bulk-csv" rows={6} value={text} onChange={e => reset(e.target.value)} placeholder={SAMPLE}
        className="control resize-y font-mono"
      />
      <Button variant="secondary" className="w-fit" disabled={!text.trim()} onClick={() => setParsed(parseUsersCsv(text))}>Check and preview</Button>

      {parsed?.errors.length > 0 && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          <p className="mb-1 font-semibold">These lines will be skipped:</p>
          <ul className="list-disc pl-5 text-xs">{parsed.errors.map(e => <li key={e}>{e}</li>)}</ul>
        </div>
      )}
      {parsed?.users.length > 0 && (
        <>
          <DataTable columns={columns} rows={parsed.users} rowKey={(u, i) => `${u.userId}-${i}`} caption="Users to register" />
          <Button className="w-fit" loading={saving} onClick={submit}>
            Register {parsed.users.length} user{parsed.users.length > 1 ? 's' : ''}
          </Button>
        </>
      )}
      {result && (
        <div role="status" className={`rounded-lg border p-4 text-sm ${result.failed.length === 0 ? 'border-green-200 bg-green-50' : 'border-amber-200 bg-amber-50'}`}>
          {result.created.length > 0 && <p className="mb-1 font-semibold text-green-800">Created ({result.created.length}): {result.created.join(', ')}</p>}
          {result.failed.length > 0 && (
            <>
              <p className="mb-1 font-semibold text-red-800">Not created ({result.failed.length}):</p>
              <ul className="list-disc pl-5 text-xs text-red-700">{result.failed.map((f, i) => <li key={i}>{f.userId}: {f.reason}</li>)}</ul>
            </>
          )}
        </div>
      )}
    </div>
  )
}
