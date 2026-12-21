import { pdfFileError } from '../../lib/pdfFile'

/** Problems with the request form, by field. */
export function requestErrors(form, pdf) {
  const errors = {}
  if (!form.date) errors.date = 'Choose a date.'
  if (!form.startTime) errors.startTime = 'Choose a start time.'
  if (!form.endTime) errors.endTime = 'Choose an end time.'
  else if (form.startTime && form.endTime <= form.startTime) errors.endTime = 'The end time must be after the start time.'
  if (!form.eventName.trim()) errors.eventName = 'Enter the event name.'
  const pdfProblem = pdfFileError(pdf)
  if (pdfProblem) errors.pdf = pdfProblem
  return errors
}
