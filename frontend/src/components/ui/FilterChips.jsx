/** A row of toggle buttons for picking one filter. options: [{ value, label, count? }]. */
export default function FilterChips({ label, options, value, onChange }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map(o => (
        <button
          key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}
          className={`rounded-full border px-4 py-1.5 text-xs font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${value === o.value ? 'border-primary bg-primary text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}
        >
          {o.label}{o.count !== undefined && <span className="ml-1 opacity-80">({o.count})</span>}
        </button>
      ))}
    </div>
  )
}
