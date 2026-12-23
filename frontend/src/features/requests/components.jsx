import Button from '../../components/ui/Button'

/**
 * Facilities as cards with their details and one button each; the whole card can be clicked.
 * noteFor(facility) adds a line, e.g. what is booked. isFull(facility): nothing is left to book.
 */
export function FacilityCards({ facilities, actionLabel, onChoose, noteFor, isFull }) {
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {facilities.map(f => {
        const full = isFull(f)
        const about = [f.capacity && `${f.capacity} seats`, f.location].filter(Boolean).join(' · ')
        return (
          <li key={f.name} className={`card relative flex items-start justify-between gap-3 p-4 text-sm ${full ? '' : 'transition-colors hover:border-brand-300 hover:bg-brand-50/40'}`}>
            <div className="min-w-0">
              <p className="break-words font-semibold text-slate-900">{f.name}</p>
              {about && <p className="text-slate-600">{about}</p>}
              {f.features?.length > 0 && <p className="text-slate-600">{f.features.join(', ')}</p>}
              {noteFor(f)}
            </div>
            <Button size="sm" variant="secondary" disabled={full} onClick={() => onChoose(f)} className="shrink-0 after:absolute after:inset-0" aria-label={full ? `${f.name}: no free time` : `${actionLabel} ${f.name}`}>
              {full ? 'Full' : actionLabel}
            </Button>
          </li>
        )
      })}
    </ul>
  )
}
