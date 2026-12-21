/** Loading indicator; announced to screen readers as a status. */
export default function LoadingSpinner({ message = 'Loading...' }) {
  return (
    <div role="status" className="flex min-h-[100px] flex-col items-center justify-center gap-3">
      <div className="h-9 w-9 animate-spin rounded-full border-4 border-brand-100 border-t-brand-700" aria-hidden="true" />
      <p className="text-sm font-medium text-slate-600">{message}</p>
    </div>
  )
}
