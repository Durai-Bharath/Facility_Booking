/**
 * Choose one facility from cards with their details. noteFor(venue) adds a line, e.g. what is booked. A real radio group, so it
 * works with the keyboard and screen readers. venues: [{ name, location?, capacity?, features? }].
 */
export function VenueRadioGroup({ legend, name, venues, value, onChange, error, noteFor }) {
  return (
    <fieldset>
      <legend className="mb-3 section-title">{legend} <span aria-hidden="true" className="text-red-700">*</span></legend>
      {error && <p className="field-error mb-2" role="alert">{error}</p>}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {venues.map(v => (
          <label
            key={v.name}
            className={`card flex cursor-pointer gap-3 p-4 transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-600 ${value === v.name ? 'border-brand-600 bg-brand-50 ring-1 ring-brand-600' : 'hover:border-slate-300'}`}
          >
            <input type="radio" name={name} value={v.name} checked={value === v.name} onChange={() => onChange(v.name)} className="mt-1 h-4 w-4 focus-visible:outline-none" />
            <span className="min-w-0 text-sm">
              <span className="block font-semibold text-slate-900">{v.name}</span>
              {v.location && <span className="block text-slate-600">{v.location}</span>}
              {v.capacity && <span className="block text-slate-600">{v.capacity} seats</span>}
              {noteFor?.(v)}
              {v.features?.length > 0 && <span className="block text-slate-600">{v.features.join(', ')}</span>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
