const { test, expect, signIn, newUserPage, confirmDialog, toast } = require('../support/fixtures')
const { day, tokenOf, call, must, pdfForm } = require('../support/api')
const { pickDate, dayLabel } = require('../support/ui')

const PDF = { name: 'event.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%EOF\n') }
const requestRow = (page, eventName) => page.getByRole('listitem').filter({ hasText: eventName })
const tableRow = (page, eventName) => page.getByRole('row').filter({ hasText: eventName })

async function chooseTime(page, hall, date, start, end) {
  await page.getByRole('radio', { name: new RegExp(hall) }).check()
  await pickDate(page, date)
  await page.getByLabel('Start time').selectOption(start)
  await page.getByLabel('End time').selectOption(end)
}

test.describe('Halls', () => {
  test('faculty books a hall directly; overlapping pending requests are rejected and the time is gone', async ({ page, browser }) => {
    const date = day(2) // Wednesday
    await must(await tokenOf('rep1'), 'POST', '/hall-request', pdfForm({ hallName: 'Seminar Hall A', date, startTime: '10:30', endTime: '11:30', eventName: 'Robotics club' }))

    await signIn(page, 'fac1', '/halls')
    await chooseTime(page, 'Seminar Hall A', date, '10:00', '11:00')
    await expect(page.getByLabel('Supporting PDF')).toHaveCount(0)
    await page.getByLabel('Event name').fill('Guest lecture')
    await page.getByRole('button', { name: 'Book hall' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Booked: Seminar Hall A' })).toBeVisible()
    await page.goto('/messages')
    await expect(requestRow(page, 'Guest lecture')).toContainText('Accepted')
    await expect(requestRow(page, 'Guest lecture').getByRole('button', { name: /receipt/i })).toBeVisible()

    const other = await newUserPage(browser)
    await signIn(other, 'rep1', '/messages')
    await expect(requestRow(other, 'Robotics club')).toContainText('Rejected')
    await signIn(other, 'csea1', '/halls')
    await other.getByRole('radio', { name: /Seminar Hall A/ }).check()
    await pickDate(other, date)
    const starts = await other.getByLabel('Start time').locator('option').allTextContents()
    expect(starts).not.toContain('10:30')
    expect(starts).toContain('11:00')

    // The admin sees it under Hall Bookings, not among the requests, and can withdraw it.
    await signIn(other, 'e2eadmin', '/requests')
    await expect(tableRow(other, 'Guest lecture')).toHaveCount(0)
    await other.goto('/hall-usage')
    await pickDate(other, date)
    await other.getByRole('button', { name: 'Withdraw Seminar Hall A booking at 10:00' }).click()
    await confirmDialog(other, 'Withdraw booking')
    await expect(toast(other, 'Hall booking withdrawn')).toBeVisible()
    await page.reload()
    await expect(requestRow(page, 'Guest lecture')).toContainText('Withdrawn')
    await other.context().close()
  })

  test('the admin books a hall directly, further ahead than anyone else', async ({ page }) => {
    const date = day(72) // Wednesday
    await signIn(page, 'e2eadmin', '/halls')
    await page.getByRole('radio', { name: /Seminar Hall B/ }).check()
    for (let i = 0; i < 4 && !(await page.getByRole('option', { name: dayLabel(date) }).count()); i++) await page.getByRole('button', { name: 'Next Month' }).click()
    await page.getByRole('option', { name: dayLabel(date) }).click()
    await page.getByLabel('Start time').selectOption('10:00')
    await page.getByLabel('End time').selectOption('11:00')
    await expect(page.getByLabel('Supporting PDF')).toHaveCount(0)
    await page.getByLabel('Event name').fill('Convocation rehearsal')
    await page.getByRole('button', { name: 'Book hall' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Booked: Seminar Hall B' })).toBeVisible()
    await page.getByRole('link', { name: 'Hall Bookings' }).last().click()
    await expect(page.getByRole('heading', { level: 1, name: 'Hall Bookings' })).toBeVisible()
  })

  test('CSEA requests a hall with a PDF; the admin opens it and accepts; history shows it', async ({ page, browser }) => {
    const date = day(3)
    await signIn(page, 'csea1', '/halls')
    await chooseTime(page, 'Seminar Hall B', date, '14:00', '15:00')
    await page.getByLabel('Event name').fill('Tech talk')
    await page.getByRole('button', { name: 'Send request' }).click()
    await expect(page.getByLabel('Supporting PDF')).toHaveAttribute('aria-invalid', 'true')
    await page.getByLabel('Supporting PDF').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') })
    await page.getByRole('button', { name: 'Send request' }).click()
    await expect(page.getByLabel('Supporting PDF')).toHaveAttribute('aria-invalid', 'true')
    await page.getByLabel('Supporting PDF').setInputFiles(PDF)
    await page.getByRole('button', { name: 'Send request' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Request sent for Seminar Hall B' })).toBeVisible()

    const admin = await newUserPage(browser)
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
    await admin.getByRole('tab', { name: 'Hall requests' }).click()
    await expect(tableRow(admin, 'Tech talk')).toContainText('Accepted')
    await admin.context().close()
  })

  test('an admin rejection reaches the student rep; a pending request can be withdrawn', async ({ page, browser }) => {
    const rep = await tokenOf('rep1')
    await must(rep, 'POST', '/hall-request', pdfForm({ hallName: 'Seminar Hall B', date: day(4), startTime: '09:00', endTime: '10:00', eventName: 'Quiz' }))
    await must(rep, 'POST', '/hall-request', pdfForm({ hallName: 'Seminar Hall B', date: day(4), startTime: '11:00', endTime: '12:00', eventName: 'Rehearsal' }))
    const admin = await newUserPage(browser)
    await signIn(admin, 'e2eadmin', '/requests')
    await admin.getByRole('button', { name: 'Reject Quiz by rep1' }).click()
    await confirmDialog(admin, 'Reject')
    await expect(toast(admin, 'Request rejected.')).toBeVisible()
    await admin.context().close()

    await signIn(page, 'rep1', '/messages')
    await expect(requestRow(page, 'Quiz')).toContainText('Rejected')
    await expect(requestRow(page, 'Quiz').getByRole('button')).toHaveCount(0)
    await requestRow(page, 'Rehearsal').getByRole('button', { name: 'Withdraw' }).click()
    await confirmDialog(page, 'Withdraw')
    await expect(requestRow(page, 'Rehearsal')).toContainText('Withdrawn')
    expect(JSON.stringify((await call(rep, 'GET', '/hall-requests?status=withdrawn')).data)).toContain('Rehearsal')
  })
})
