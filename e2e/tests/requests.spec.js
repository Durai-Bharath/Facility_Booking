const { test, expect, signIn, newUserPage, confirmDialog, toast } = require('../support/fixtures')
const { day, tokenOf, adminToken, call, must, pdfForm } = require('../support/api')
const { pickDate } = require('../support/ui')

const PDF = { name: 'event.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%EOF\n') }
const requestRow = (page, eventName) => page.getByRole('listitem').filter({ hasText: eventName })
const tableRow = (page, eventName) => page.getByRole('row').filter({ hasText: eventName })

test.describe('Hall requests and approval', () => {
  test('faculty requests a hall; admin accepts; the overlapping request is rejected; history and availability follow', async ({ page, browser }) => {
    const date = day(2) // Wednesday
    // A Student Rep already asked for an overlapping time.
    await must(await tokenOf('rep1'), 'POST', '/hall-request', pdfForm({ hallName: 'Seminar Hall A', date, startTime: '10:30', endTime: '11:30', eventName: 'Robotics club' }))

    await signIn(page, 'fac1', '/halls')
    await page.getByRole('radio', { name: /Seminar Hall A/ }).check()
    await pickDate(page, date)
    await page.getByLabel('Start time').selectOption('10:00')
    await page.getByLabel('End time').selectOption('11:00')
    await page.getByLabel('Event name').fill('Guest lecture')
    await page.getByLabel('Supporting PDF').setInputFiles(PDF)
    await page.getByRole('button', { name: 'Send request' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Request sent for Seminar Hall A' })).toBeVisible()

    await page.getByRole('link', { name: 'My Requests' }).first().click()
    await expect(requestRow(page, 'Guest lecture')).toContainText('Pending')

    // Admin sees both and accepts the lecture.
    const admin = await newUserPage(browser)
    await signIn(admin, 'e2eadmin', '/requests')
    await expect(tableRow(admin, 'Robotics club')).toBeVisible()
    // The uploaded PDF is fetched only when opened, and opens in a new tab.
    const [pdfTab] = await Promise.all([
      admin.context().waitForEvent('page'),
      admin.getByRole('button', { name: 'View PDF for Guest lecture' }).click(),
    ])
    await expect(pdfTab).toHaveURL(/^blob:/)
    await pdfTab.close()
    await admin.getByRole('button', { name: 'Accept Guest lecture by fac1' }).click()
    await confirmDialog(admin, 'Accept')
    await expect(toast(admin, 'Request accepted.')).toBeVisible()
    await expect(tableRow(admin, 'Guest lecture')).toHaveCount(0)
    await expect(tableRow(admin, 'Robotics club')).toHaveCount(0) // rejected because it overlaps

    await page.reload()
    await expect(requestRow(page, 'Guest lecture')).toContainText('Accepted')
    await expect(requestRow(page, 'Guest lecture').getByRole('button', { name: /receipt/i })).toBeVisible()

    const rep = await newUserPage(browser)
    await signIn(rep, 'rep1', '/messages')
    await expect(requestRow(rep, 'Robotics club')).toContainText('Rejected')

    // The accepted time is no longer offered to anyone.
    await signIn(rep, 'sec1', '/halls')
    await rep.getByRole('radio', { name: /Seminar Hall A/ }).check()
    await pickDate(rep, date)
    const starts = await rep.getByLabel('Start time').locator('option').allTextContents()
    expect(starts).not.toContain('10:00')
    expect(starts).not.toContain('10:30')
    expect(starts).toContain('11:00')

    // History shows it.
    await admin.goto('/history')
    await admin.getByRole('tab', { name: 'Hall requests' }).click()
    await expect(tableRow(admin, 'Guest lecture')).toContainText('fac1')
    await expect(tableRow(admin, 'Guest lecture')).toContainText('Accepted')
    await expect(tableRow(admin, 'Robotics club')).toContainText('Rejected')
    await expect(admin.getByText(/^Showing \d+ of \d+ requests$/)).toBeVisible()
    await admin.context().close()
    await rep.context().close()
  })

  test('an admin rejection reaches the requester', async ({ page, browser }) => {
    await must(await tokenOf('sec1'), 'POST', '/hall-request', pdfForm({ hallName: 'Seminar Hall B', date: day(3), startTime: '09:00', endTime: '10:00', eventName: 'Budget review' }))
    await signIn(page, 'e2eadmin', '/requests')
    await page.getByRole('button', { name: 'Reject Budget review by sec1' }).click()
    await confirmDialog(page, 'Reject')
    await expect(toast(page, 'Request rejected.')).toBeVisible()

    const sec = await newUserPage(browser)
    await signIn(sec, 'sec1', '/messages')
    await expect(requestRow(sec, 'Budget review')).toContainText('Rejected')
    await expect(requestRow(sec, 'Budget review').getByRole('button', { name: /withdraw/i })).toHaveCount(0)
    await sec.context().close()
  })
})

test.describe('Auditorium requests', () => {
  test('a secretary requests an auditorium, then withdraws it; the admin no longer sees it', async ({ page }) => {
    await signIn(page, 'sec1', '/auditorium')
    await page.getByRole('radio', { name: /Tag Auditorium/ }).check()
    await page.getByLabel('Date').fill(day(3))
    await page.getByLabel('Start time').fill('14:00')
    await page.getByLabel('End time').fill('16:00')
    await page.getByLabel('Event name').fill('Staff meeting')
    await page.getByLabel('Supporting PDF').setInputFiles(PDF)
    await page.getByRole('button', { name: 'Send request' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Request sent for Tag Auditorium' })).toBeVisible()

    const pending = await call(await adminToken(), 'GET', '/audi-requests?status=pending')
    expect(JSON.stringify(pending.data)).toContain('Staff meeting')

    await page.goto('/messages')
    await requestRow(page, 'Staff meeting').getByRole('button', { name: 'Withdraw request' }).click()
    await confirmDialog(page, 'Withdraw')
    await expect(toast(page, 'Request withdrawn.')).toBeVisible()
    await expect(requestRow(page, 'Staff meeting')).toContainText('Withdrawn')

    await signIn(page, 'e2eadmin', '/requests')
    await expect(page.getByRole('heading', { name: /Auditorium requests/ })).toBeVisible()
    await expect(tableRow(page, 'Staff meeting')).toHaveCount(0)
  })

  test('missing fields and a non-PDF file are caught before sending', async ({ page }) => {
    let sent = 0
    page.on('request', r => { if (r.url().includes('/api/audi-request') && r.method() === 'POST') sent++ })
    await signIn(page, 'fac1', '/auditorium')
    await page.getByRole('button', { name: 'Send request' }).click()
    await expect(page.getByLabel('Event name')).toHaveAttribute('aria-invalid', 'true')
    await page.getByLabel('Supporting PDF').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') })
    await page.getByRole('button', { name: 'Send request' }).click()
    await expect(page.getByText(/PDF/).filter({ hasText: /only|must|choose/i }).first()).toBeVisible()
    expect(sent).toBe(0)
  })
})
