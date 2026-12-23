/**
 * Screenshots for the user manuals, taken from the real app on the seeded test stack.
 * Saved to manuals/images/<name>.jpg; the Markdown sources refer to them by name.
 */
const path = require('path')
const { test, expect, signIn } = require('../support/fixtures')
const { must, adminToken, tokenOf, day, pdfForm } = require('../support/api')

const OUT = path.resolve(__dirname, '../../manuals/images')
const shot = (page, name, options = {}) => page.screenshot({ path: path.join(OUT, `${name}.jpg`), type: 'jpeg', quality: 82, ...options })
const settled = async page => {
  await page.waitForLoadState('networkidle')
  await expect(page.getByText(/^Loading/)).toHaveCount(0)
}

test.describe.configure({ mode: 'serial' })

test('extra data for realistic screens', async () => {
  const admin = await adminToken()
  const [fac1, rep1, csea1] = await Promise.all(['fac1', 'rep1', 'csea1'].map(u => tokenOf(u)))
  const [semester] = await must(admin, 'GET', '/semesters')
  const add = (d, periodNo, facilityName) => must(rep1, 'POST', '/timetable/entries', { semesterId: semester._id, day: d, periodNo, courseCode: 'CS201', facultyId: 'fac2', facilityName })
  for (const [d, p] of [[1, 2], [2, 4], [3, 2], [4, 6]]) await add(d, p, 'KP102')
  await must(fac1, 'POST', '/bookings', { date: day(0), periodNo: 7, facilityName: 'KP103' })
  await must(fac1, 'POST', '/bookings', { date: day(0), periodNo: 3, facilityName: 'P1' })
  await must(csea1, 'POST', '/event-bookings', pdfForm({ facilityName: 'KP103', date: day(0), startTime: '13:00', endTime: '14:00', eventName: 'Club meeting' }))
  await must(rep1, 'POST', '/bookings', { date: day(0), periodNo: 6, facilityName: 'CS Lab 2', courseCode: 'CS201', facultyId: 'fac2' })
  await must(fac1, 'POST', '/event-bookings', pdfForm({ facilityName: 'Seminar Hall A', date: day(0), startTime: '14:00', endTime: '15:30', eventName: 'Department seminar' }))
  await must(csea1, 'POST', '/event-bookings', pdfForm({ facilityName: 'Seminar Hall A', date: day(2), startTime: '10:00', endTime: '11:00', eventName: 'Tech talk' }))
  await must(rep1, 'POST', '/class-requests', { semesterId: semester._id, day: 5, periodNo: 7, courseCode: 'CS201', facultyId: 'fac2', facilityName: 'Seminar Hall B' })
  await must(admin, 'POST', '/facility-types', { name: 'Smart Board', kind: 'equipment' })
  await must(admin, 'POST', '/admin/holidays', { dates: [day(17)], label: 'Pongal' })
})

/** Opens each [path, name] as the user and takes its picture. */
async function shots(page, userId, pages) {
  await signIn(page, userId, '/home')
  for (const [path, name, options] of pages) {
    await page.goto(path)
    await settled(page)
    await shot(page, name, options)
  }
}
const full = { fullPage: true }

test('everyone: sign in, account', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: /sign in/i })).toBeVisible()
  await shot(page, 'login')
  await page.getByRole('link', { name: 'Forgot password?' }).click()
  await shot(page, 'forgot-password')
  await shots(page, 'fac1', [['/account', 'account']])
})

test('faculty screens', async ({ page }) => {
  await shots(page, 'fac1', [['/home', 'home-faculty'], ['/booking', 'my-schedule', full], ['/book/room', 'academic-booking', full], ['/messages', 'my-event-bookings']])
  await page.goto('/book/room')
  await page.getByRole('button', { name: 'Book KP102 period 5' }).click()
  await page.getByLabel('Program').selectOption({ label: 'BE CSE' })
  await page.waitForTimeout(300)
  await shot(page, 'academic-details')
  await page.getByRole('button', { name: 'Cancel' }).click()
  await page.getByRole('button', { name: 'Free KP101 period 1' }).click()
  await expect(page.getByRole('alertdialog')).toBeVisible()
  await page.waitForTimeout(300) // let the backdrop finish painting
  await shot(page, 'free-class-dialog')
  await page.goto('/events/hall')
  await settled(page)
  await shot(page, 'event-booking')
  await page.getByRole('button', { name: 'Book Seminar Hall A' }).click()
  await page.waitForTimeout(300)
  await shot(page, 'event-details')
})

test('CSEA and student rep screens', async ({ page }) => {
  await shots(page, 'csea1', [['/home', 'home-csea'], ['/messages', 'my-requests']])
  await page.goto('/events/room')
  await settled(page)
  await shot(page, 'event-request')
  await page.getByRole('button', { name: 'Request KP103' }).click()
  await page.waitForTimeout(300)
  await shot(page, 'event-request-details')

  await shots(page, 'rep1', [['/home', 'home-rep'], ['/timetable', 'class-timetable', full]])
  await page.getByRole('button', { name: 'Add on Wednesday period 4' }).click()
  await expect(page.getByRole('dialog').getByLabel('Course')).toBeVisible()
  await page.waitForTimeout(300)
  await shot(page, 'timetable-add')
  await page.getByRole('dialog').getByRole('tab', { name: 'One date only' }).click()
  await expect(page.getByRole('dialog').getByLabel('Course')).toBeVisible()
  await page.waitForTimeout(300)
  await shot(page, 'timetable-once')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: /^CS101 on Wednesday period 1/ }).click()
  const date = page.getByRole('dialog').getByRole('combobox', { name: 'Date' })
  await date.selectOption({ index: 1 })
  await page.waitForTimeout(300)
  await shot(page, 'timetable-free')
})

test('finding a free facility, rejecting with a reason, maintenance', async ({ page }) => {
  await signIn(page, 'fac1', '/find')
  await page.getByLabel('Date').fill(day(1))
  await page.getByLabel('Seats needed').fill('50')
  await settled(page)
  await shot(page, 'find-free', full)
  await signIn(page, 'csea1', '/find')
  await page.getByLabel('Date').fill(day(1))
  await page.getByLabel('Start time').selectOption('10:00')
  await page.getByLabel('End time').selectOption('12:00')
  await settled(page)
  await shot(page, 'find-free-csea', full)
  await signIn(page, 'e2eadmin', '/requests')
  await page.getByRole('button', { name: 'Reject Tech talk by csea1' }).click()
  await page.getByLabel('Reason (optional)').fill('The hall is kept free for exams that week.')
  await page.waitForTimeout(300)
  await shot(page, 'admin-reject')
  await page.goto('/facilities')
  await page.getByRole('button', { name: 'Maintenance of KP101' }).click()
  await page.getByLabel('First day').fill(day(3))
  await page.getByLabel('Last day').fill(day(4))
  await page.getByLabel('Reason').fill('AC repair')
  await page.getByRole('button', { name: 'Add maintenance' }).click()
  await expect(page.getByText('This was already planned')).toBeVisible()
  await page.waitForTimeout(300)
  await shot(page, 'admin-maintenance')
  await page.getByRole('button', { name: /^Remove maintenance/ }).click()
  await expect(page.getByText('Planned', { exact: true })).toHaveCount(0)
})

test('admin screens', async ({ page }) => {
  await shots(page, 'e2eadmin', [
    ['/home', 'home-admin'], ['/book/room', 'admin-bookings', full], ['/requests', 'admin-requests'],
    ['/history', 'admin-history'], ['/facilities', 'admin-facilities', full], ['/academic', 'admin-academic'], ['/register', 'admin-users'],
  ])
  await page.getByRole('tab', { name: 'Manage users' }).click()
  await settled(page)
  await page.waitForTimeout(300) // the tab's underline
  await shot(page, 'admin-manage-users')
  await page.goto('/academic')
  await page.getByRole('tab', { name: 'Programs' }).click()
  await settled(page)
  await shot(page, 'admin-programs')
  await page.getByRole('tab', { name: 'Courses' }).click()
  await page.getByLabel('Courses as CSV').fill('code,name\nCS301,Computer Networks\nCS302,Operating Systems')
  await page.getByRole('button', { name: 'Check and preview' }).click()
  await settled(page)
  await page.evaluate(() => window.scrollTo(0, 0))
  await shot(page, 'admin-courses', full)
  await page.goto('/facilities')
  await page.getByRole('tab', { name: 'Facility types' }).click()
  await settled(page)
  await shot(page, 'admin-facility-types')
  await shot(page, 'admin-setup-menu', { clip: { x: 0, y: 56, width: 256, height: 480 } })
  await page.goto('/timetable')
  await page.getByLabel('Program').selectOption({ label: 'BE CSE' })
  await page.getByLabel('Year').selectOption('2')
  await page.getByLabel('Batch').selectOption('P')
  await settled(page)
  await shot(page, 'admin-timetable', full)
})

test('phone: menu drawer', async ({ browser }) => {
  const { shiftClock, ensureClockEnv } = require('../support/clock.cjs')
  const context = await browser.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Asia/Kolkata', locale: 'en-IN' })
  await context.addInitScript(shiftClock, ensureClockEnv().offsetMs)
  const page = await context.newPage()
  await signIn(page, 'fac1', '/home')
  await settled(page)
  await page.getByRole('button', { name: /menu/i }).click()
  await page.waitForTimeout(300)
  await shot(page, 'phone-menu')
  await context.close()
})
