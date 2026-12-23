import { useCallback, useMemo, useRef, useState } from 'react'
import { ConfirmContext, ToastContext } from './feedback'
import Button from './Button'
import Dialog from './Dialog'
import { TextAreaField } from './Field'

const TOAST_MS = 5000
const TOAST_STYLES = {
  success: 'border-green-300 bg-green-50 text-green-900',
  error: 'border-red-300 bg-red-50 text-red-900',
  info: 'border-slate-300 bg-white text-slate-900',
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
        <div aria-live="polite" className="fixed bottom-4 right-4 z-toast flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2">
          {toasts.map(t => (
            <div
              key={t.id}
              role={t.kind === 'error' ? 'alert' : 'status'}
              className={`flex items-start gap-3 rounded-lg border px-4 py-3 text-sm shadow-overlay ${TOAST_STYLES[t.kind]}`}
            >
              <p className="flex-1">{t.text}</p>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                className="-m-1 rounded p-1 text-lg leading-none opacity-70 hover:opacity-100"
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

function ConfirmDialog({ title = 'Are you sure?', message, confirmLabel = 'Confirm', cancelLabel = 'Cancel', danger = false, reasonFor, onClose }) {
  const cancelRef = useRef(null)
  const [reason, setReason] = useState('')
  return (
    <Dialog
      role="alertdialog"
      title={title}
      description={message}
      initialFocus={cancelRef}
      onClose={() => onClose(false)}
      footer={(
        <>
          <Button ref={cancelRef} variant="secondary" onClick={() => onClose(false)}>{cancelLabel}</Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={() => onClose(reasonFor ? { reason: reason.trim() } : true)}>{confirmLabel}</Button>
        </>
      )}
    >
      {reasonFor && (
        <TextAreaField
          label="Reason (optional)" hint={`${reasonFor} can read it.`} rows={2} maxLength={300}
          value={reason} onChange={e => setReason(e.target.value)}
        />
      )}
    </Dialog>
  )
}
