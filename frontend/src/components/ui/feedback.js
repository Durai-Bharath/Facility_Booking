import { createContext, useContext } from 'react'

export const ToastContext = createContext(null)
export const ConfirmContext = createContext(null)

/** toast.success(text) / toast.error(text) / toast.info(text): a short message that fades out. */
export function useToast() {
  const value = useContext(ToastContext)
  if (!value) throw new Error('useToast must be used inside <FeedbackProvider>')
  return value
}

/**
 * confirm({ title, message, confirmLabel, danger }) → Promise<boolean>.
 * Replaces window.confirm with an accessible dialog.
 */
export function useConfirm() {
  const value = useContext(ConfirmContext)
  if (!value) throw new Error('useConfirm must be used inside <FeedbackProvider>')
  return value
}
