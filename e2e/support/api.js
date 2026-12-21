/**
 * Direct calls to the E2E backend, used to seed data and to check what was stored after a UI action.
 * The behaviour under test always goes through the browser; this is only setup and verification.
 */
const { ensureClockEnv } = require('./clock.cjs')

const API = `http://localhost:${process.env.E2E_BACKEND_PORT || '8199'}/api`
const PASSWORD = 'Passw0rd!'
const ADMIN = { userId: 'e2eadmin', password: 'E2eAdmin123' }
const PERIOD_TIMES = [['08:30', '09:20'], ['09:25', '10:15'], ['10:30', '11:20'], ['11:25', '12:15'], ['13:10', '14:00'], ['14:05', '14:55'], ['15:00', '15:50'], ['15:55', '16:45']]

async function call(token, method, path, body) {
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData
  const res = await fetch(API + path, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body && !isForm ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  return { status: res.status, data }
}

/** Like call(), but throws unless the response is 2xx, so a broken seed fails loudly. */
async function must(token, method, path, body) {
  const r = await call(token, method, path, body)
  if (r.status >= 300) throw new Error(`${method} ${path} → ${r.status} ${JSON.stringify(r.data)}`)
  return r.data
}

async function login(userId, password = PASSWORD) {
  const { data, status } = await call(null, 'POST', '/login', { userId, password })
  if (status !== 200) throw new Error(`login ${userId} → ${status} ${JSON.stringify(data)}`)
  return data
}
const adminToken = async () => (await login(ADMIN.userId, ADMIN.password)).token
const tokenOf = async (userId, password) => (await login(userId, password)).token

/** Campus dates relative to the pinned E2E "today" (a Monday). */
function day(offset) {
  const { today } = ensureClockEnv()
  const d = new Date(`${today}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + offset)
  return d.toISOString().slice(0, 10)
}

function pdfForm(fields) {
  const form = new FormData()
  for (const [k, v] of Object.entries(fields)) form.append(k, v)
  form.append('pdf', new Blob([Buffer.from('%PDF-1.4\n%EOF\n')], { type: 'application/pdf' }), 'event.pdf')
  return form
}

module.exports = { API, ADMIN, PASSWORD, PERIOD_TIMES, call, must, login, adminToken, tokenOf, day, pdfForm }
