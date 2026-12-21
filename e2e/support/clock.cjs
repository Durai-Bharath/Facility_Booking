/**
 * The E2E clock. Booking rules depend on "now" in IST (periods that have started, 7/60-day windows),
 * so the tests pin "now" to a known campus moment: the next Monday, 08:00 IST. The backend process and
 * every browser page are shifted by the same offset, then time moves normally. No application code
 * knows about this; it only replaces the global Date in the test processes.
 */
const CAMPUS_START = '08:00'

function isoDate(instant) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant)
}

/** Next Monday after today in IST, 'YYYY-MM-DD'. */
function nextCampusMonday(now = Date.now()) {
  const today = new Date(`${isoDate(now)}T00:00:00Z`)
  const ahead = ((8 - today.getUTCDay()) % 7) || 7
  return new Date(today.getTime() + ahead * 86400000).toISOString().slice(0, 10)
}

/** Sets E2E_TODAY and E2E_CLOCK_OFFSET_MS once; child processes and workers inherit them. */
function ensureClockEnv() {
  if (!process.env.E2E_CLOCK_OFFSET_MS) {
    const today = nextCampusMonday()
    process.env.E2E_TODAY = today
    process.env.E2E_CLOCK_OFFSET_MS = String(Date.parse(`${today}T${CAMPUS_START}:00+05:30`) - Date.now())
  }
  return { today: process.env.E2E_TODAY, offsetMs: Number(process.env.E2E_CLOCK_OFFSET_MS) }
}

/** Replaces globalThis.Date with one shifted by offsetMs. Runs in Node and, as a string, in the browser. */
function shiftClock(offsetMs) {
  const RealDate = Date
  if (RealDate.__e2eShifted) return
  class ShiftedDate extends RealDate {
    constructor(...args) {
      if (args.length === 0) super(RealDate.now() + offsetMs)
      else super(...args)
    }
    static now() { return RealDate.now() + offsetMs }
    // Dates made before the shift, or by code holding the original Date, still count as dates.
    static [Symbol.hasInstance](value) { return value instanceof RealDate }
  }
  // Libraries such as Mongoose recognise the Date type by name.
  Object.defineProperty(ShiftedDate, 'name', { value: 'Date' })
  ShiftedDate.__e2eShifted = true
  globalThis.Date = ShiftedDate
}

module.exports = { ensureClockEnv, shiftClock, nextCampusMonday }
