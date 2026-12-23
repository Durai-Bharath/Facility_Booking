import Button from '../../components/ui/Button'

/**
 * Facilities as cards with their details and one button each; the whole card can be clicked.
 * noteFor(facility) adds a line, e.g. what is booked. unavailable(facility) says why it can't be chosen, in a word
 * for the button ("Full", "Closed"), or nothing when it can.
 */
export function FacilityCards({ facilities, actionLabel, onChoose, noteFor, unavailable = () => '' }) {
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {facilities.map(f => {
        const reason = unavailable(f)
        const about = [f.capacity && `${f.capacity} seats`, f.location].filter(Boolean).join(' · ')
        return (
          <li key={f.name} className={`card relative flex items-start justify-between gap-3 p-4 text-sm ${reason ? '' : 'transition-colors hover:border-brand-300 hover:bg-brand-50/40'}`}>
            <div className="min-w-0">
              <p className="break-words font-semibold text-slate-900">{f.name}</p>
              {about && <p className="text-slate-600">{about}</p>}
              {f.features?.length > 0 && <p className="text-slate-600">{f.features.join(', ')}</p>}
              {noteFor(f)}
            </div>
            <Button size="sm" variant="secondary" disabled={Boolean(reason)} onClick={() => onChoose(f)} className="shrink-0 after:absolute after:inset-0" aria-label={reason ? `${f.name}: ${reason.toLowerCase()}` : `${actionLabel} ${f.name}`}>
              {reason || actionLabel}
            </Button>
          </li>
        )
      })}
    </ul>
  )
}
