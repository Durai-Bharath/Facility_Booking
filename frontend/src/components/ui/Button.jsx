const VARIANTS = {
  primary: 'bg-brand-700 text-white hover:bg-brand-800 active:bg-brand-900',
  secondary: 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 active:bg-slate-100',
  danger: 'bg-red-700 text-white hover:bg-red-800 active:bg-red-900',
  success: 'bg-green-700 text-white hover:bg-green-800 active:bg-green-900',
  ghost: 'text-brand-700 hover:bg-brand-50 active:bg-brand-100',
  // Row-level destructive actions: quiet in a list; the confirm dialog that follows uses `danger`.
  'danger-ghost': 'text-red-700 hover:bg-red-50 active:bg-red-100',
}
// md is 40px tall: a comfortable target on touch screens (WCAG 2.5.8 asks for at least 24px).
const SIZES = {
  sm: 'h-8 px-3 text-xs',
  md: 'h-10 px-4 text-sm',
}

/**
 * The app's button. `loading` disables it and shows progress, which also prevents double submits.
 * Defaults to type="button" so it never submits a form by accident.
 */
export default function Button({ variant = 'primary', size = 'md', loading = false, disabled, className = '', children, type = 'button', ref, ...props }) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
      {...props}
    >
      {loading && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />}
      {children}
    </button>
  )
}
