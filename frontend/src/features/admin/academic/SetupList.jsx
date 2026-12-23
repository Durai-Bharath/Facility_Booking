import { useState } from 'react'
import { getErrorMessage } from '../../../lib/errors'
import { useApi } from '../../../hooks/useApi'
import { useConfirm, useToast } from '../../../components/ui/feedback'
import Button from '../../../components/ui/Button'
import Card from '../../../components/ui/Card'
import DataTable from '../../../components/ui/DataTable'
import Dialog from '../../../components/ui/Dialog'
import Notice from '../../../components/ui/Notice'
import { SelectField, TextField } from '../../../components/ui/Field'
import { EmptyState, QueryView } from '../../../components/ui/States'
import { createOne, deleteOne, getAll, updateOne } from '../api'

/**
 * Add, edit and delete one kind of record (programs, courses, semesters or facility types).
 * fields: [{ name, label, required?, fixed?, options?, ...input props }]; `fixed` fields can't change once
 * added, and `options` makes a dropdown. isFixed(item) marks records without Edit and Delete.
 * bulk(reload) may add another way to add records, and onChanged runs after every change.
 * toForm(item) and fromForm(values) convert between a record and the form's strings.
 */
export default function SetupList({ kind, noun, intro, fields, columns, toForm, fromForm, nameOf, isFixed = () => false, keyOf = i => i._id, bulk, onChanged = () => {} }) {
  const query = useApi(() => getAll(kind), [kind])
  const toast = useToast()
  const confirm = useConfirm()
  const [editing, setEditing] = useState(null)
  const [busy, setBusy] = useState(false)

  const changed = () => {
    query.reload()
    onChanged()
  }
  const add = async values => {
    await createOne(kind, fromForm(values))
    toast.success(`${noun} added.`)
    changed()
  }
  const save = async values => {
    await updateOne(kind, editing._id, fromForm(values))
    toast.success(`${noun} saved.`)
    setEditing(null)
    changed()
  }
  const remove = async item => {
    const ok = await confirm({ title: `Delete ${nameOf(item)}?`, message: 'Only possible while nothing uses it.', confirmLabel: 'Delete', danger: true })
    if (!ok) return
    setBusy(true)
    try {
      await deleteOne(kind, item._id)
      toast.success(`${nameOf(item)} deleted.`)
    } catch (err) {
      toast.error(getErrorMessage(err, `Could not delete ${nameOf(item)}.`))
    } finally {
      setBusy(false)
      changed()
    }
  }

  const actions = {
    key: 'actions', label: <span className="sr-only">Actions</span>,
    render: item => (isFixed(item) ? <span className="block text-right text-xs text-slate-500">Built in</span> : (
      <div className="flex justify-end gap-1 whitespace-nowrap">
        <Button size="sm" variant="ghost" onClick={() => setEditing(item)} aria-label={`Edit ${nameOf(item)}`}>Edit</Button>
        <Button size="sm" variant="danger-ghost" disabled={busy} onClick={() => remove(item)} aria-label={`Delete ${nameOf(item)}`}>Delete</Button>
      </div>
    )),
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Card title={`Add a ${noun.toLowerCase()}`}>
        <p className="mb-4 text-sm text-slate-600">{intro}</p>
        <RecordForm fields={fields} submitLabel={`Add ${noun.toLowerCase()}`} onSubmit={add} resetAfter />
      </Card>
      {bulk?.(changed)}
      <QueryView
        query={query} loadingMessage="Loading..." errorTitle="Could not load the list"
        isEmpty={list => list.length === 0} empty={<EmptyState title={`No ${kind} yet`}>Add the first one above.</EmptyState>}
      >
        {list => <DataTable columns={[...columns, actions]} rows={list} rowKey={keyOf} caption={kind} />}
      </QueryView>
      {editing && (
        <Dialog title={`Edit ${nameOf(editing)}`} onClose={() => setEditing(null)} size="lg">
          <RecordForm fields={fields} initial={toForm(editing)} submitLabel="Save" onSubmit={save} onCancel={() => setEditing(null)} />
        </Dialog>
      )}
    </div>
  )
}

function RecordForm({ fields, initial, submitLabel, onSubmit, onCancel, resetAfter = false }) {
  const empty = Object.fromEntries(fields.map(f => [f.name, '']))
  const [values, setValues] = useState(initial || empty)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  const handleSubmit = async e => {
    e.preventDefault()
    const problems = {}
    for (const f of fields) if (f.required && !values[f.name].trim()) problems[f.name] = `Enter the ${f.label.toLowerCase()}.`
    setErrors(problems)
    if (Object.keys(problems).length) return
    setSaving(true)
    try {
      await onSubmit(values)
      if (resetAfter) setValues(empty)
    } catch (err) {
      setErrors({ form: getErrorMessage(err, 'Could not save.') })
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {errors.form && <Notice kind="error">{errors.form}</Notice>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {fields.map(({ name, fixed, ...props }) => {
          const Input = props.options ? SelectField : TextField
          return (
            <Input
              key={name} {...props} value={values[name]} error={errors[name]} disabled={Boolean(fixed && initial)}
              onChange={e => setValues(v => ({ ...v, [name]: e.target.value }))}
            />
          )
        })}
      </div>
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        {onCancel && <Button variant="secondary" onClick={onCancel}>Cancel</Button>}
        <Button type="submit" loading={saving}>{submitLabel}</Button>
      </div>
    </form>
  )
}
