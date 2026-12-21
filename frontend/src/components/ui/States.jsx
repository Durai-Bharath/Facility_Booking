import LoadingSpinner from './LoadingSpinner'
import Button from './Button'
import { getErrorMessage } from '../../lib/errors'

/** A failed load, with the reason and a way to try again. */
export function ErrorState({ error, title = 'Could not load this', onRetry }) {
  return (
    <div role="alert" className="mx-auto flex max-w-md flex-col items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-6 py-6 text-center text-red-900">
      <p className="font-semibold text-red-800">{title}</p>
      <p className="text-sm text-red-700">{getErrorMessage(error)}</p>
      {onRetry && <Button variant="secondary" size="sm" onClick={onRetry}>Try again</Button>}
    </div>
  )
}

/** Nothing to show yet; says so instead of leaving a blank area. */
export function EmptyState({ title, children }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-white px-6 py-8 text-center">
      <p className="font-semibold text-slate-700">{title}</p>
      {children && <div className="text-sm text-slate-600">{children}</div>}
    </div>
  )
}

/**
 * Renders the loading / error / empty / data state of a useApi() result.
 * children is a function of the data. An error during a background refresh keeps the old data.
 */
export function QueryView({ query, loadingMessage, errorTitle, isEmpty, empty, children }) {
  if (query.loading) return <LoadingSpinner message={loadingMessage} />
  if (query.error && query.data === undefined) {
    return <ErrorState error={query.error} title={errorTitle} onRetry={query.reload} />
  }
  if (isEmpty?.(query.data)) return empty ?? null
  return children(query.data)
}
