import { studentRequests } from '../../lib/requests'

/** How many requests for a slot are waiting for the administrator. Nothing when there are none. */
export default function PendingBadge({ count, className = '' }) {
  if (!count) return null
  return (
    <span className={`inline-block rounded-xl border border-amber-300 bg-amber-50 px-2 text-xs font-semibold text-amber-900 ${className}`}>
      {studentRequests(count)}
    </span>
  )
}
