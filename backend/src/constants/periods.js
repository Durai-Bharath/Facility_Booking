/** The eight teaching periods of a working day (same table as frontend/src/constants/periods.js). */
const PERIOD_TIMES = Object.freeze([
  { startTime: '08:30', endTime: '09:20' },
  { startTime: '09:25', endTime: '10:15' },
  { startTime: '10:30', endTime: '11:20' },
  { startTime: '11:25', endTime: '12:15' },
  { startTime: '13:10', endTime: '14:00' },
  { startTime: '14:05', endTime: '14:55' },
  { startTime: '15:00', endTime: '15:50' },
  { startTime: '15:55', endTime: '16:45' },
]);
const PERIODS_PER_DAY = PERIOD_TIMES.length;

/** Whether two time ranges ({ startTime, endTime }, 'HH:MM') share any time. Touching ends don't. */
const timesOverlap = (a, b) => a.startTime < b.endTime && b.startTime < a.endTime;

/** The numbers of the periods a time range touches. */
const periodsDuring = (range) => PERIOD_TIMES.flatMap((p, i) => (timesOverlap(p, range) ? [i + 1] : []));

module.exports = { PERIOD_TIMES, PERIODS_PER_DAY, timesOverlap, periodsDuring };
