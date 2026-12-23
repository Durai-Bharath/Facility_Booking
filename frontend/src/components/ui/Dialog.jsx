import { useEffect, useId, useRef } from 'react'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Modal dialog: focus moves in (to initialFocus or the first control), Tab stays inside, Escape
 * and the backdrop close it, focus returns to where it was. role="alertdialog" for confirmations.
 */
export default function Dialog({ title, description, onClose, children, footer, role = 'dialog', initialFocus, size = 'md' }) {
  const titleId = useId()
  const descId = useId()
  const panelRef = useRef(null)

  useEffect(() => {
    const previous = document.activeElement
    const target = initialFocus?.current || panelRef.current?.querySelector(FOCUSABLE) || panelRef.current
    target?.focus()
    return () => previous?.focus?.()
    // Focus once on open only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const onKeyDown = e => {
    if (e.key === 'Escape') { e.stopPropagation(); onClose() }
    if (e.key !== 'Tab') return
    const items = [...panelRef.current.querySelectorAll(FOCUSABLE)]
    if (!items.length) return
    const first = items[0]
    const last = items[items.length - 1]
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
  }

  return (
    <div className="fixed inset-0 z-dialog !m-0 flex items-end justify-center bg-slate-900/40 p-4 sm:items-center" onKeyDown={onKeyDown}>
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        className={`relative max-h-[90vh] w-full overflow-y-auto rounded-xl bg-white p-6 shadow-overlay ${size === 'lg' ? 'max-w-2xl' : 'max-w-md'}`}
      >
        <h2 id={titleId} className="text-lg font-semibold text-slate-900">{title}</h2>
        {description && <p id={descId} className="mt-2 text-sm text-slate-600">{description}</p>}
        {children && <div className="mt-4">{children}</div>}
        {footer && <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">{footer}</div>}
      </div>
    </div>
  )
}
