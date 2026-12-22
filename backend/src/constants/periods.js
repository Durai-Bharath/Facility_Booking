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

module.exports = { PERIOD_TIMES, PERIODS_PER_DAY };
