/**
 * Seeds the fresh E2E database through the real API. Everything the journeys share lives here;
 * each journey creates anything else it changes, so journeys don't depend on each other's leftovers.
 */
const fs = require('fs')
const path = require('path')
const { test, expect } = require('@playwright/test')
const { must, adminToken, tokenOf, PASSWORD, day } = require('../support/api')

test('the frontend build talks only to its own /api proxy', () => {
  // The developer's frontend/.env may point at a real backend; the E2E build must not contain it.
  const envFile = path.resolve(__dirname, '../../frontend/.env')
  const configured = fs.existsSync(envFile)
    ? (fs.readFileSync(envFile, 'utf8').match(/^\s*VITE_BACKEND_URL\s*=\s*(\S+)/m) || [])[1]
    : undefined
  const assets = path.resolve(__dirname, '..', process.env.E2E_DIST_DIR || '.dist', 'assets')
  const bundle = fs.readdirSync(assets).filter(f => f.endsWith('.js')).map(f => fs.readFileSync(path.join(assets, f), 'utf8')).join('\n')
  expect(bundle.length).toBeGreaterThan(1000)
  if (configured) expect(bundle.includes(configured), 'configured VITE_BACKEND_URL found in the E2E bundle').toBe(false)
})

test('seed the shared data', async () => {
  const admin = await adminToken()

  for (const f of [
    { name: 'KP101', type: 'room', capacity: 60 }, { name: 'KP102', type: 'room', capacity: 60 }, { name: 'KP103', type: 'room', capacity: 40 },
    { name: 'CS Lab 1', type: 'lab', capacity: 30 }, { name: 'CS Lab 2', type: 'lab', capacity: 30 },
    { name: 'P1', type: 'projector' }, { name: 'P2', type: 'projector' },
    { name: 'Seminar Hall A', type: 'hall', location: 'Block C', capacity: 120, features: ['Projector'] },
    { name: 'Seminar Hall B', type: 'hall', capacity: 80 },
  ]) await must(admin, 'POST', '/facilities', f)

  await must(admin, 'POST', '/programs', { name: 'BE CSE', years: 4, batches: ['P', 'Q', 'N'] })
  await must(admin, 'POST', '/programs', { name: 'ME CSE', years: 2 })
  for (const [code, name] of [['CS101', 'Data Structures'], ['CS102L', 'Data Structures Lab'], ['CS201', 'DBMS']]) await must(admin, 'POST', '/courses', { code, name })
  const semester = await must(admin, 'POST', '/semesters', { name: 'E2E Semester', startDate: day(-14), endDate: day(100) })

  const register = (userId, role, extra) => must(admin, 'POST', '/register', { userId, password: PASSWORD, role, email: `${userId}@example.test`, ...extra })
  await register('fac1', 'faculty', { name: 'Dr. Meena' })
  await register('fac2', 'faculty', { name: 'Dr. Arjun' })
  await register('csea1', 'csea', { name: 'Ravi Menon' })
  // rep1 and rep2 represent the same class; rep3 another one.
  await register('rep1', 'student_rep', { name: 'Asha Kumar', program: 'BE CSE', year: 2, batch: 'P' })
  await register('rep2', 'student_rep', { name: 'Vikram Rao', program: 'BE CSE', year: 2, batch: 'P' })
  await register('rep3', 'student_rep', { name: 'Nila Devi', program: 'BE CSE', year: 2, batch: 'Q' })

  // Batch P: CS101 by fac1 in KP101 in periods 1 and 3 every weekday, and its lab in period 5 on Mon/Wed/Fri.
  const rep1 = await tokenOf('rep1')
  const add = (d, periodNo, courseCode, facilityName) => must(rep1, 'POST', '/timetable/entries', { semesterId: semester._id, day: d, periodNo, courseCode, facultyId: 'fac1', facilityName })
  for (let d = 1; d <= 5; d++) {
    await add(d, 1, 'CS101', 'KP101')
    await add(d, 3, 'CS101', 'KP101')
    if (d % 2 === 1) await add(d, 5, 'CS102L', 'CS Lab 1')
  }

  // Sanity: the server's "today" is the pinned Monday.
  expect((await must(rep1, 'GET', `/my-day?date=${day(0)}`)).items).toHaveLength(3)
})
