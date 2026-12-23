const { test, expect, signIn, newUserPage, confirmDialog, toast, gridCell } = require('../support/fixtures')
const { day, tokenOf, call, must, pdfForm, PDF } = require('../support/api')
const { pickDate, dayLabel } = require('../support/ui')

const requestRow = (page, eventName) => page.getByRole('listitem').filter({ hasText: eventName })
const tableRow = (page, eventName) => page.getByRole('row').filter({ hasText: eventName })
const event = async (who, fields) => must(await tokenOf(who), 'POST', '/event-bookings', pdfForm(fields))

async function chooseTime(page, facility, date, start, end) {
  await pickDate(page, date)
  await page.getByRole('radio', { name: new RegExp(facility) }).check()
  await page.getByLabel('Start time').selectOption(start)
  await page.getByLabel('End time').selectOption(end)
}

test.describe('Events', () => {
  test('faculty books directly with a PDF; the pending request it overlaps is counted, then rejected', async ({ page, browser }) => {
    const date = day(2) // Wednesday
    await event('csea1', { facilityName: 'Seminar Hall A', date, startTime: '10:30', endTime: '11:30', eventName: 'Robotics club' })

    await signIn(page, 'fac1', '/events/hall')
    await pickDate(page, date)
    await expect(page.getByRole('radio', { name: /Seminar Hall A.*1 pending/ })).toBeVisible()
    await chooseTime(page, 'Seminar Hall A', date, '10:00', '11:00')
    await expect(page.getByText('1 pending request overlaps this time.')).toBeVisible()
    await page.getByLabel('Event name').fill('Guest lecture')
    await page.getByRole('button', { name: 'Book for event' }).click()
    await expect(page.getByText('Please attach a supporting PDF.')).toBeVisible()
    await page.getByLabel('Supporting PDF').setInputFiles(PDF)
    await page.getByRole('button', { name: 'Book for event' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Booked: Seminar Hall A' })).toBeVisible()
    await page.goto('/messages')
    await expect(requestRow(page, 'Guest lecture')).toContainText('Accepted')
    await expect(requestRow(page, 'Guest lecture').getByRole('button', { name: /receipt/i })).toBeVisible()

    const other = await newUserPage(browser)
    await signIn(other, 'csea1', '/messages')
    await expect(requestRow(other, 'Robotics club')).toContainText('Rejected')
    await other.goto('/events/hall')
    await pickDate(other, date)
    await other.getByRole('radio', { name: /Seminar Hall A/ }).check()
    const starts = await other.getByLabel('Start time').locator('option').allTextContents()
    expect(starts).not.toContain('10:30')
    expect(starts).toContain('11:00')

    // The admin sees it among the bookings, not among the requests, and can cancel it.
    await signIn(other, 'e2eadmin', '/requests')
    await expect(tableRow(other, 'Guest lecture')).toHaveCount(0)
    await other.goto(`/book/hall?date=${date}`)
    await expect(gridCell(other, 'Seminar Hall A', 2)).toContainText('Guest lecture')
    await other.getByRole('button', { name: 'Cancel Guest lecture in Seminar Hall A' }).click()
    await confirmDialog(other, 'Cancel event')
    await expect(toast(other, 'Seminar Hall A released')).toBeVisible()
    await page.reload()
    await expect(requestRow(page, 'Guest lecture')).toContainText('Withdrawn')
    await other.context().close()
  })

  test('an event in a classroom blocks the periods it overlaps, and cannot be put over a class', async ({ page }) => {
    const date = day(1) // Tuesday: KP101 has classes in periods 1 and 3
    await signIn(page, 'fac2', '/events/room')
    await chooseTime(page, 'KP101', date, '13:00', '14:30')
    expect(await page.getByLabel('Start time').locator('option').allTextContents()).not.toContain('10:30')
    await page.getByLabel('Event name').fill('Placement talk')
    await page.getByLabel('Supporting PDF').setInputFiles(PDF)
    await page.getByRole('button', { name: 'Book for event' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Booked: KP101' })).toBeVisible()
    await page.goto(`/book/room?date=${date}`)
    for (const period of [5, 6]) await expect(gridCell(page, 'KP101', period)).toContainText('Placement talk')
    await expect(page.getByRole('button', { name: 'Book KP101 period 7' })).toBeVisible()
  })

  test('the admin books an event without a PDF, further ahead than anyone else', async ({ page }) => {
    const date = day(72) // Wednesday
    await signIn(page, 'e2eadmin', '/events/hall')
    for (let i = 0; i < 4 && !(await page.getByRole('option', { name: dayLabel(date) }).count()); i++) await page.getByRole('button', { name: 'Next Month' }).click()
    await page.getByRole('option', { name: dayLabel(date) }).click()
    await page.getByRole('radio', { name: /Seminar Hall B/ }).check()
    await page.getByLabel('Start time').selectOption('10:00')
    await page.getByLabel('End time').selectOption('11:00')
    await page.getByLabel('Event name').fill('Convocation rehearsal')
    await page.getByRole('button', { name: 'Book for event' }).click()
    await page.getByRole('status').filter({ hasText: 'Booked: Seminar Hall B' }).getByRole('link', { name: 'Facility Bookings' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Facility Bookings · Seminar Halls' })).toBeVisible()
    await expect(page.getByText('Convocation rehearsal').first()).toBeVisible()
  })

  test('CSEA requests a classroom with a PDF; the booking page counts it; the admin opens it and accepts', async ({ page, browser }) => {
    const date = day(3)
    await signIn(page, 'csea1', '/events')
    await page.getByRole('group', { name: 'Facility type' }).getByRole('button', { name: 'Classrooms' }).click()
    await chooseTime(page, 'KP102', date, '14:00', '15:00')
    await page.getByLabel('Event name').fill('Tech talk')
    await page.getByRole('button', { name: 'Send request' }).click()
    await expect(page.getByLabel('Supporting PDF')).toHaveAttribute('aria-invalid', 'true')
    await page.getByLabel('Supporting PDF').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') })
    await page.getByRole('button', { name: 'Send request' }).click()
    await expect(page.getByLabel('Supporting PDF')).toHaveAttribute('aria-invalid', 'true')
    await page.getByLabel('Supporting PDF').setInputFiles(PDF)
    await page.getByRole('button', { name: 'Send request' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Request sent for KP102' })).toBeVisible()

    const admin = await newUserPage(browser)
    await signIn(admin, 'fac2', `/book/room?date=${date}`)
    await expect(admin.getByRole('button', { name: 'Book KP102 period 6, 1 pending' })).toBeVisible()
    await expect(admin.getByRole('button', { name: 'Book KP102 period 7', exact: true })).toBeVisible()

    await signIn(admin, 'e2eadmin', '/requests')
    const [pdfTab] = await Promise.all([
      admin.context().waitForEvent('page'),
      admin.getByRole('button', { name: 'View PDF for Tech talk' }).click(),
    ])
    await expect(pdfTab).toHaveURL(/^blob:/)
    await pdfTab.close()
    await admin.getByRole('button', { name: 'Accept Tech talk by csea1' }).click()
    await confirmDialog(admin, 'Accept')
    await expect(toast(admin, 'Request accepted.')).toBeVisible()
    await page.goto('/messages')
    await expect(requestRow(page, 'Tech talk')).toContainText('Accepted')
    await admin.goto('/history')
    await admin.getByRole('tab', { name: 'Events and requests' }).click()
    await expect(tableRow(admin, 'Tech talk')).toContainText('Accepted')
    await admin.context().close()
  })

  test('an admin rejection reaches CSEA; a pending request can be withdrawn', async ({ page, browser }) => {
    await event('csea1', { facilityName: 'Seminar Hall B', date: day(4), startTime: '09:00', endTime: '10:00', eventName: 'Quiz' })
    await event('csea1', { facilityName: 'P1', date: day(4), startTime: '11:00', endTime: '12:00', eventName: 'Rehearsal' })
    const admin = await newUserPage(browser)
    await signIn(admin, 'e2eadmin', '/requests')
    await admin.getByRole('button', { name: 'Reject Quiz by csea1' }).click()
    await confirmDialog(admin, 'Reject')
    await expect(toast(admin, 'Request rejected.')).toBeVisible()
    await admin.context().close()

    await signIn(page, 'csea1', '/messages')
    await expect(requestRow(page, 'Quiz')).toContainText('Rejected')
    await expect(requestRow(page, 'Quiz').getByRole('button')).toHaveCount(0)
    await requestRow(page, 'Rehearsal').getByRole('button', { name: 'Withdraw' }).click()
    await confirmDialog(page, 'Withdraw')
    await expect(requestRow(page, 'Rehearsal')).toContainText('Withdrawn')
    expect(JSON.stringify((await call(await tokenOf('csea1'), 'GET', '/requests?status=withdrawn')).data)).toContain('Rehearsal')
  })
})
