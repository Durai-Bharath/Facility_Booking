import { useId, useRef, useState } from 'react'
import { getErrorMessage } from '../../lib/errors'
import Button from '../../components/ui/Button'
import DataTable from '../../components/ui/DataTable'

/**
 * Add many records from CSV: upload or paste, check and preview, then save.
 * parse(text) returns { rows, errors: [message] }. save(rows) resolves to { created: [id], failed: [{ [idKey], reason }] }.
 */
export default function BulkImport({ noun, sample, hint, columns, parse, save, idKey, submitVerb = 'Add', onDone }) {
  const [text, setText] = useState('')
  const [parsed, setParsed] = useState(null)
  const [result, setResult] = useState(null)
  const [saving, setSaving] = useState(false)
  const fileRef = useRef(null)
  const textId = useId()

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
      const res = await save(parsed.rows)
      setResult(res)
      if (res.created.length > 0) {
        setText('')
        setParsed(null)
        onDone()
      }
    } catch (err) {
      setResult({ created: [], failed: [{ [idKey]: 'all', reason: getErrorMessage(err, 'Server error') }] })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="rounded-lg bg-slate-50 p-4 text-sm text-slate-700">
        <p className="mb-1 font-semibold">CSV format, one {noun} per line:</p>
        <pre className="overflow-x-auto rounded border border-slate-200 bg-white px-2 py-1 font-mono text-xs">{sample}</pre>
        {hint && <p className="mt-1.5 text-xs text-slate-600">{hint}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => fileRef.current.click()}>Upload CSV file</Button>
        <input ref={fileRef} type="file" accept=".csv,.txt,text/csv" onChange={onFile} className="hidden" aria-hidden="true" tabIndex={-1} />
        <span className="text-sm text-slate-500">or paste below</span>
      </div>
      <label htmlFor={textId} className="sr-only">{`${noun[0].toUpperCase()}${noun.slice(1)}s as CSV`}</label>
      <textarea id={textId} rows={6} value={text} onChange={e => reset(e.target.value)} placeholder={sample} className="control resize-y font-mono" />
      <Button variant="secondary" className="w-fit" disabled={!text.trim()} onClick={() => setParsed(parse(text))}>Check and preview</Button>

      {parsed?.errors.length > 0 && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          <p className="mb-1 font-semibold">These lines will be skipped:</p>
          <ul className="list-disc pl-5 text-xs">{parsed.errors.map(e => <li key={e}>{e}</li>)}</ul>
        </div>
      )}
      {parsed?.rows.length > 0 && (
        <>
          <DataTable columns={columns} rows={parsed.rows} rowKey={(r, i) => `${r[idKey]}-${i}`} caption={`${noun}s to add`} />
          <Button className="w-fit" loading={saving} onClick={submit}>
            {submitVerb} {parsed.rows.length} {noun}{parsed.rows.length > 1 ? 's' : ''}
          </Button>
        </>
      )}
      {result && (
        <div role="status" className={`rounded-lg border p-4 text-sm ${result.failed.length === 0 ? 'border-green-200 bg-green-50' : 'border-amber-200 bg-amber-50'}`}>
          {result.created.length > 0 && <p className="mb-1 font-semibold text-green-800">Created ({result.created.length}): {result.created.join(', ')}</p>}
          {result.failed.length > 0 && (
            <>
              <p className="mb-1 font-semibold text-red-800">Not created ({result.failed.length}):</p>
              <ul className="list-disc pl-5 text-xs text-red-700">{result.failed.map((f, i) => <li key={i}>{f[idKey]}: {f.reason}</li>)}</ul>
            </>
          )}
        </div>
      )}
    </div>
  )
}
