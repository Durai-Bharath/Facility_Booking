/**
 * Screenshots for the user manuals, taken from the real app on the seeded test stack.
 * Saved to manuals/images/<name>.jpg; the Markdown sources refer to them by name.
 */
const path = require('path')
const { test, expect, signIn, confirmDialog } = require('../support/fixtures')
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
  const fac1 = await tokenOf('fac1')
  const rep1 = await tokenOf('rep1')
  const sec1 = await tokenOf('sec1')
  await must(fac1, 'POST', '/book-room', { periodId: '2-1', roomName: 'KP102' })
  await must(fac1, 'POST', '/book-projector', { periodId: '3-1', projectorName: 'P1' })
  await must(rep1, 'POST', '/faculty/facilities/book', { date: day(1), slot: 5, facility: 'CS Lab 2', type: 'lab' })
  await must(fac1, 'POST', '/hall-request', pdfForm({ hallName: 'Seminar Hall A', date: day(2), startTime: '10:00', endTime: '11:00', eventName: 'Guest lecture' }))
  await must(rep1, 'POST', '/hall-request', pdfForm({ hallName: 'Seminar Hall B', date: day(3), startTime: '14:00', endTime: '16:00', eventName: 'Robotics club meet' }))
  await must(sec1, 'POST', '/audi-request', pdfForm({ venue: 'Vivekananda Auditorium', date: day(10), startTime: '09:30', endTime: '13:00', eventName: 'Annual Day', additionalInfo: 'Stage lighting needed' }))
  await must(fac1, 'POST', '/hall-request', pdfForm({ hallName: 'Seminar Hall A', date: day(1), startTime: '14:00', endTime: '15:30', eventName: 'Department seminar' }))
  const { data: list } = await require('../support/api').call(admin, 'GET', '/hall-requests?status=pending')
  const seminar = list.find(r => r.eventName === 'Department seminar')
  await must(admin, 'POST', `/hall-requests/${seminar._id}/status`, { status: 'accepted' })
  await must(admin, 'POST', '/admin/holidays', { dates: [day(17)], label: 'Pongal' })
})

test('everyone: sign in, menu, account', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: /sign in/i })).toBeVisible()
  await shot(page, 'login')
  await signIn(page, 'fac1', '/account')
  await settled(page)
  await shot(page, 'account')
})

test('faculty screens', async ({ page }) => {
  await signIn(page, 'fac1', '/home')
  await settled(page)
  await shot(page, 'home-faculty')

  await page.goto('/booking')
  await settled(page)
  await shot(page, 'todays-periods', { fullPage: true })

  await page.goto('/rooms?period=6-1')
  await settled(page)
  await shot(page, 'book-room')
  await page.getByRole('button', { name: /KP103/ }).first().click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.waitForTimeout(300) // let the backdrop finish painting
  await shot(page, 'book-room-dialog')
  await page.keyboard.press('Escape')

  await page.goto('/projectorlisting?period=6-1')
  await settled(page)
  await shot(page, 'book-projector')

  await page.goto('/facilitywiseBooking')
  await settled(page)
  await shot(page, 'facility-booking')
  // Book books at once (no dialog); the toast confirms it.
  await page.getByRole('button', { name: 'Book KP103 period 4', exact: true }).click()
  await expect(page.locator('[aria-live] [role="status"]').filter({ hasText: 'KP103 booked' })).toBeVisible()
  await shot(page, 'facility-booking-booked')

  await page.goto('/halls')
  await settled(page)
  await page.getByRole('radio', { name: /Seminar Hall A/ }).check()
  await settled(page)
  await shot(page, 'hall-booking', { fullPage: true })

  await page.goto('/auditorium')
  await settled(page)
  await shot(page, 'auditorium-request', { fullPage: true })

  await page.goto('/messages')
  await settled(page)
  await shot(page, 'my-requests')
})

test('secretary, student rep and student screens', async ({ page }) => {
  await signIn(page, 'sec1', '/home')
  await settled(page)
  await shot(page, 'home-secretary')
  await page.goto('/messages')
  await settled(page)
  await shot(page, 'my-requests-secretary')

  await signIn(page, 'rep1', '/home')
  await settled(page)
  await shot(page, 'home-rep')
  await page.goto('/booking')
  await settled(page)
  await shot(page, 'todays-periods-rep')

  await signIn(page, 'stu1', '/home')
  await settled(page)
  await shot(page, 'home-student')
  await page.goto('/booking')
  await settled(page)
  await shot(page, 'my-timetable', { fullPage: true })
})

test('admin screens', async ({ page }) => {
  await signIn(page, 'e2eadmin', '/home')
  await settled(page)
  await shot(page, 'home-admin')
  for (const [path, name] of [['/requests', 'admin-requests'], ['/dashboard', 'admin-usage'], ['/facilities', 'admin-facilities'], ['/enrollment', 'admin-enrollment'], ['/timetable', 'admin-timetable'], ['/register', 'admin-users']]) {
    await page.goto(path)
    await settled(page)
    await shot(page, name)
  }
  await page.goto('/history')
  await settled(page)
  await shot(page, 'admin-history')

  await page.goto('/requests')
  await settled(page)
  await page.getByRole('button', { name: /^Accept Guest lecture/ }).click()
  await expect(page.getByRole('alertdialog')).toBeVisible()
  await page.waitForTimeout(300)
  await shot(page, 'admin-accept-dialog')
  await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click()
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
