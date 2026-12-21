const STYLES = {
  info: 'border-sky-200 bg-sky-50 text-sky-900',
  success: 'border-green-200 bg-green-50 text-green-900',
  warning: 'border-amber-200 bg-amber-50 text-amber-900',
  error: 'border-red-200 bg-red-50 text-red-900',
}
const ICONS = { info: 'ℹ', success: '✓', warning: '!', error: '!' }

/**
 * An inline message that stays on the page (unlike a toast). Errors are announced (role=alert);
 * other kinds are plain text, so they are not read out on every render. Pass role to override.
 */
export default function Notice({ kind = 'info', title, children, className = '', role }) {
  return (
    <div role={role ?? (kind === 'error' ? 'alert' : undefined)} className={`flex gap-3 rounded-lg border px-4 py-3 text-sm ${STYLES[kind]} ${className}`}>
      <span aria-hidden="true" className="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-current text-xs font-bold">{ICONS[kind]}</span>
      <div className="min-w-0">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={title ? 'mt-0.5' : ''}>{children}</div>}
      </div>
    </div>
  )
}
