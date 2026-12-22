import { todayStr } from '../../lib/campusTime'

/** A class is a program + year + batch; the server identifies it by this key. */
export const classKeyOf = ({ programId, year, batch }) => `${programId}|${year}|${batch || ''}`

export const EMPTY_CLASS = { programId: '', year: '', batch: '' }

/** Whether program, year and (when the program has batches) batch are all chosen. */
export function isCompleteClass({ programId, year, batch }, programs) {
  const program = programs.find(p => p._id === programId)
  return Boolean(program && year && (batch || program.batches.length === 0))
}

/** Semesters whose timetables can still change, the current one first. */
export const openSemesters = (semesters, today = todayStr()) => semesters.filter(s => s.endDate >= today)
