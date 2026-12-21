const STYLES = {
  pending: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  accepted: 'bg-green-50 text-green-800 ring-green-600/20',
  rejected: 'bg-red-50 text-red-800 ring-red-600/20',
  withdrawn: 'bg-slate-100 text-slate-700 ring-slate-500/20',
}
const DOTS = { pending: 'bg-amber-500', accepted: 'bg-green-600', rejected: 'bg-red-600', withdrawn: 'bg-slate-400' }
const LABELS = { pending: 'Pending', accepted: 'Accepted', rejected: 'Rejected', withdrawn: 'Withdrawn' }

/** A request status as a coloured label with text, so it never relies on colour alone. */
export default function StatusBadge({ status }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${STYLES[status] || 'bg-slate-100 text-slate-700 ring-slate-500/20'}`}>
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${DOTS[status] || 'bg-slate-400'}`} />
      {LABELS[status] || status}
    </span>
  )
}
