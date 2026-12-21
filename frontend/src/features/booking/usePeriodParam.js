import { useSearchParams } from 'react-router-dom'
import { PERIOD_TIMES, WEEKDAY_NAMES, parsePeriodId } from '../../constants/periods'

/**
 * The period a booking page is for, read from ?period=<periodNo>-<day> so the page survives a
 * refresh or a shared link. Null when the parameter is missing or invalid.
 */
export function usePeriodParam() {
  const [params] = useSearchParams()
  const periodId = params.get('period')
  const parsed = parsePeriodId(periodId)
  if (!parsed) return null
  const times = PERIOD_TIMES[parsed.periodNo - 1]
  return { periodId, ...parsed, dayName: WEEKDAY_NAMES[parsed.day], startTime: times.start, endTime: times.end }
}

/** The period a booking page is for, as a description line. */
export const periodDescription = period =>
  `${period.dayName}, period ${period.periodNo} (${period.startTime}–${period.endTime})`
