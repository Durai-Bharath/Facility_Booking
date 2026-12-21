import { useId } from 'react'

/**
 * A labelled form control with optional hint and error. The label, hint and error are wired to the
 * control (htmlFor, aria-describedby, aria-invalid), and required fields get a visible marker and
 * aria-required. children is a function receiving the props to spread on the control.
 */
export function Field({ label, hint, error, required = false, className = '', labelHidden = false, children }) {
  const id = useId()
  const hintId = hint ? `${id}-hint` : undefined
  const errorId = error ? `${id}-error` : undefined
  const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined
  return (
    <div className={className}>
      {/* The marker sits outside <label> so the field's name is exactly the label; aria-required says "required". */}
      <div className={labelHidden ? 'sr-only' : 'mb-1 flex items-baseline gap-0.5'}>
        <label htmlFor={id} className="text-sm font-medium text-slate-800">{label}</label>
        {required && <span className="text-sm text-red-700" aria-hidden="true">*</span>}
      </div>
      {children({ id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined, required: required || undefined })}
      {error && <p id={errorId} className="field-error">{error}</p>}
      {hint && <p id={hintId} className="field-hint">{hint}</p>}
    </div>
  )
}

/** Text-like input with label. Accepts every <input> prop. */
export function TextField({ label, hint, error, required, className, labelHidden, inputClassName = '', ...props }) {
  return (
    <Field label={label} hint={hint} error={error} required={required} className={className} labelHidden={labelHidden}>
      {field => <input className={`control ${inputClassName}`} {...field} {...props} />}
    </Field>
  )
}

/** <select> with label. options: [{ value, label }] or pass <option> children. */
export function SelectField({ label, hint, error, required, className, labelHidden, options, placeholder, children, ...props }) {
  return (
    <Field label={label} hint={hint} error={error} required={required} className={className} labelHidden={labelHidden}>
      {field => (
        <select className="control" {...field} {...props}>
          {placeholder !== undefined && <option value="">{placeholder}</option>}
          {options ? options.map(o => <option key={o.value} value={o.value}>{o.label}</option>) : children}
        </select>
      )}
    </Field>
  )
}

/** <textarea> with label. */
export function TextAreaField({ label, hint, error, required, className, labelHidden, rows = 3, ...props }) {
  return (
    <Field label={label} hint={hint} error={error} required={required} className={className} labelHidden={labelHidden}>
      {field => <textarea className="control" rows={rows} {...field} {...props} />}
    </Field>
  )
}
