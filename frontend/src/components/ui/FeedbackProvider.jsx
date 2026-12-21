import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ConfirmContext, ToastContext } from './feedback'
import Button from './Button'

const TOAST_MS = 5000
const TOAST_STYLES = {
  success: 'border-green-300 bg-green-50 text-green-800',
  error: 'border-red-300 bg-red-50 text-red-800',
  info: 'border-slate-300 bg-white text-slate-800',
}

/** Provides useToast() and useConfirm() to the whole app. */
export default function FeedbackProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const [dialog, setDialog] = useState(null)
  const nextId = useRef(0)

  const dismiss = useCallback(id => setToasts(list => list.filter(t => t.id !== id)), [])

  const show = useCallback((kind, text) => {
    if (!text) return
    const id = ++nextId.current
    setToasts(list => [...list.slice(-3), { id, kind, text }])
    setTimeout(() => dismiss(id), TOAST_MS)
  }, [dismiss])

  const toast = useMemo(() => ({
    success: text => show('success', text),
    error: text => show('error', text),
    info: text => show('info', text),
  }), [show])

  const confirm = useCallback(options => new Promise(resolve => {
    setDialog({ ...options, resolve })
  }), [])

  const close = useCallback(answer => {
    setDialog(current => {
      current?.resolve(answer)
      return null
    })
  }, [])

  return (
    <ToastContext.Provider value={toast}>
      <ConfirmContext.Provider value={confirm}>
        {children}
        {dialog && <ConfirmDialog {...dialog} onClose={close} />}
        <div className="fixed bottom-4 right-4 z-[1100] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2">
          {toasts.map(t => (
            <div
              key={t.id}
              role={t.kind === 'error' ? 'alert' : 'status'}
              className={`flex items-start gap-3 rounded-lg border px-4 py-3 text-sm shadow-md ${TOAST_STYLES[t.kind]}`}
            >
              <p className="flex-1">{t.text}</p>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                className="rounded px-1 text-lg leading-none opacity-70 hover:opacity-100 focus-visible:outline focus-visible:outline-2"
                aria-label="Dismiss message"
              >
                ×
              </button>
            </div>
          ))}
        </div>
      </ConfirmContext.Provider>
    </ToastContext.Provider>
  )
}

function ConfirmDialog({ title = 'Are you sure?', message, confirmLabel = 'Confirm', cancelLabel = 'Cancel', danger = false, onClose }) {
  const cancelRef = useRef(null)
  const panelRef = useRef(null)

  useEffect(() => {
    const previous = document.activeElement
    cancelRef.current?.focus()
    return () => previous?.focus?.()
  }, [])

  const onKeyDown = e => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      onClose(false)
    }
    if (e.key === 'Tab') {
      // Keep focus inside the dialog.
      const items = panelRef.current.querySelectorAll('button')
      const first = items[0]
      const last = items[items.length - 1]
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
    }
  }

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/40 px-4" onKeyDown={onKeyDown}>
      <div
        ref={panelRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby={message ? 'confirm-message' : undefined}
        className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl"
      >
        <h2 id="confirm-title" className="text-lg font-semibold text-slate-900">{title}</h2>
        {message && <p id="confirm-message" className="mt-2 text-sm text-slate-600">{message}</p>}
        <div className="mt-6 flex justify-end gap-3">
          <Button ref={cancelRef} variant="secondary" onClick={() => onClose(false)}>{cancelLabel}</Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={() => onClose(true)}>{confirmLabel}</Button>
        </div>
      </div>
    </div>
  )
}
