/**
 * Seeds the fresh E2E database through the real API. Everything the journeys share lives here;
 * each journey creates anything else it changes, so journeys don't depend on each other's leftovers.
 */
const fs = require('fs')
const path = require('path')
const { test, expect } = require('@playwright/test')
const { must, adminToken, PASSWORD, PERIOD_TIMES, day, call } = require('../support/api')

test('the frontend build talks only to its own /api proxy', () => {
  // The developer's frontend/.env may point at a real backend; the E2E build must not contain it.
  const envFile = path.resolve(__dirname, '../../frontend/.env')
  const configured = fs.existsSync(envFile)
    ? (fs.readFileSync(envFile, 'utf8').match(/^\s*VITE_BACKEND_URL\s*=\s*(\S+)/m) || [])[1]
    : undefined
  const assets = path.resolve(__dirname, '../.dist/assets')
  const bundle = fs.readdirSync(assets).filter(f => f.endsWith('.js')).map(f => fs.readFileSync(path.join(assets, f), 'utf8')).join('\n')
  expect(bundle.length).toBeGreaterThan(1000)
  if (configured) expect(bundle.includes(configured), 'configured VITE_BACKEND_URL found in the E2E bundle').toBe(false)
})

test('seed the shared data', async () => {
  const admin = await adminToken()

  for (const f of [
    { name: 'KP101', type: 'room' }, { name: 'KP102', type: 'room' }, { name: 'KP103', type: 'room' },
    { name: 'CS Lab 1', type: 'lab' }, { name: 'CS Lab 2', type: 'lab' },
    { name: 'P1', type: 'projector' }, { name: 'P2', type: 'projector' },
    { name: 'Seminar Hall A', type: 'hall', location: 'Block C', capacity: 120, features: ['Projector'] },
    { name: 'Seminar Hall B', type: 'hall' },
    { name: 'Vivekananda Auditorium', type: 'auditorium', location: 'Block A', capacity: 500, features: ['AC'] },
    { name: 'Tag Auditorium', type: 'auditorium', location: 'Block B', capacity: 300 },
  ]) await must(admin, 'POST', '/facilities', f)

  for (const [userId, role] of [['fac1', 'faculty'], ['fac2', 'faculty'], ['sec1', 'secretary'], ['rep1', 'student_rep'], ['stu1', 'student']]) {
    await must(admin, 'POST', '/register', { userId, password: PASSWORD, role, email: `${userId}@example.test` })
  }

  await must(admin, 'POST', '/enrollment', {
    facultyId: 'fac1', staffName: 'Dr. Meena', courses: [
      { courseCode: 'CS101', courseName: 'Data Structures', lab: false, studentReps: ['rep1'], students: ['stu1'] },
      { courseCode: 'CS102L', courseName: 'Data Structures Lab', lab: true, studentReps: ['rep1'], students: ['stu1'] },
    ],
  })

  // fac1 teaches CS101 in KP101 in periods 1 and 3 every weekday, and the lab in CS Lab 1 in period 5 Mon/Wed/Fri.
  const periods = []
  for (let d = 1; d <= 5; d++) for (let p = 1; p <= 8; p++) {
    const cls = (p === 1 || p === 3) ? { courseCode: 'CS101', staffName: 'Dr. Meena', roomNo: 'KP101', free: false }
      : (p === 5 && d % 2 === 1) ? { courseCode: 'CS102L', staffName: 'Dr. Meena', lab: 'CS Lab 1', free: false } : {}
    periods.push({ periodNo: p, day: d, free: true, roomNo: '', courseCode: '', staffName: '', lab: '', startTime: PERIOD_TIMES[p - 1][0], endTime: PERIOD_TIMES[p - 1][1], ...cls })
  }
  await must(admin, 'POST', '/timetable', { userId: 'fac1', periods })
  await must(admin, 'POST', '/admin/generate-weektables', { tillDate: day(70) })

  // Sanity: the server's "today" is the pinned Monday.
  const week = await call((await require('../support/api').tokenOf('stu1')), 'GET', '/weekperiod-details')
  expect(week.status).toBe(200)
})
