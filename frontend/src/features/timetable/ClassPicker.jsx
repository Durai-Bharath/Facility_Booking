import { SelectField } from '../../components/ui/Field'

/**
 * Program, year and batch dropdowns that together choose one class. The batch appears only for
 * programs that have batches. value: { programId, year, batch }; errors has the same keys.
 * optional: no program is a valid choice; once there is one, year and batch are needed.
 */
export default function ClassPicker({ programs, value, onChange, errors = {}, optional = false }) {
  const program = programs.find(p => p._id === value.programId)
  const required = !optional || Boolean(program)
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      <SelectField
        label="Program" required={!optional} placeholder={optional ? 'None' : 'Choose'} value={value.programId} error={errors.programId}
        onChange={e => onChange({ programId: e.target.value, year: '', batch: '' })}
        options={programs.map(p => ({ value: p._id, label: p.name }))}
      />
      <SelectField
        label="Year" required={required} placeholder="Choose" value={value.year} error={errors.year} disabled={!program}
        onChange={e => onChange({ ...value, year: e.target.value })}
        options={Array.from({ length: program?.years ?? 0 }, (_, i) => ({ value: String(i + 1), label: `Year ${i + 1}` }))}
      />
      {program?.batches.length > 0 && (
        <SelectField
          label="Batch" required placeholder="Choose" value={value.batch} error={errors.batch}
          onChange={e => onChange({ ...value, batch: e.target.value })}
          options={program.batches.map(b => ({ value: b, label: `Batch ${b}` }))}
        />
      )}
    </div>
  )
}
