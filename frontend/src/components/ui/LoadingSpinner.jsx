/** Loading indicator; announced to screen readers as a status. */
export default function LoadingSpinner({ message = 'Loading...' }) {
  return (
    <div role="status" className="flex min-h-[100px] flex-col items-center justify-center gap-3">
      <div className="h-9 w-9 animate-spin rounded-full border-4 border-beige-100 border-t-primary" aria-hidden="true" />
      <p className="text-sm font-semibold text-primary">{message}</p>
    </div>
  )
}
