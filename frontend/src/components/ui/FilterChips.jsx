/** A row of toggle buttons for picking one filter. options: [{ value, label, count? }]. */
export default function FilterChips({ label, options, value, onChange }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map(o => (
        <button
          key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}
          className={`h-8 rounded-full border px-3.5 text-xs font-semibold transition-colors ${value === o.value ? 'border-brand-700 bg-brand-700 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}
        >
          {o.label}{o.count !== undefined && <span className="ml-1 opacity-80">({o.count})</span>}
        </button>
      ))}
    </div>
  )
}
