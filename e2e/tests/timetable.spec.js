const { test, expect, signIn, newUserPage, toast, gridCell } = require('../support/fixtures')
const { day, tokenOf, must } = require('../support/api')
const { pickDate } = require('../support/ui')

const add = page => page.getByRole('dialog').getByRole('button', { name: 'Add class' })

test.describe('Class timetable', () => {
  test('a rep adds a class from dropdowns; another class cannot take its room or faculty; freeing one date opens only that date', async ({ page, browser }) => {
    await signIn(page, 'rep1', '/timetable')
    await expect(page.getByRole('heading', { name: 'BE CSE · Year 2 · Batch P' })).toBeVisible()
    await page.getByRole('button', { name: 'Add a class on Tuesday period 6' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('Course').selectOption('CS201')
    await dialog.getByLabel('Faculty').selectOption({ label: 'Dr. Arjun' })
    await dialog.getByLabel('Room or lab').selectOption('KP102')
    await add(page).click()
    await expect(toast(page, 'CS201 added')).toBeVisible()
    const cell = page.getByRole('button', { name: 'CS201 on Tuesday period 6: edit or free' })
    await expect(cell).toContainText('Dr. Arjun')

    // Batch Q sees both as taken, by name, and can't choose them.
    const other = await newUserPage(browser)
    await signIn(other, 'rep3', '/timetable')
    await expect(other.getByRole('heading', { name: 'BE CSE · Year 2 · Batch Q' })).toBeVisible()
    await other.getByRole('button', { name: 'Add a class on Tuesday period 6' }).click()
    await expect(other.getByRole('option', { name: /KP102.*used by BE CSE · Year 2 · Batch P/ })).toBeDisabled()
    await expect(other.getByRole('option', { name: /Dr\. Arjun.*teaches BE CSE · Year 2 · Batch P/ })).toBeDisabled()

    // Every Tuesday is reserved.
    await signIn(other, 'csea1', '/classrooms')
    for (const date of [day(1), day(8)]) {
      await pickDate(other, date)
      await expect(gridCell(other, 'KP102', 6)).toContainText('CS201')
    }

    await cell.click()
    await dialog.getByRole('combobox', { name: 'Date' }).selectOption(day(1))
    await dialog.getByRole('button', { name: 'Free this date' }).click()
    await expect(dialog.getByRole('status')).toContainText('KP102 is free on')
    await expect(dialog.getByRole('button', { name: 'Restore this date' })).toBeVisible()
    await other.reload()
    await pickDate(other, day(1))
    await expect(other.getByRole('button', { name: 'Book KP102 period 6' })).toBeVisible()
    await pickDate(other, day(8))
    await expect(gridCell(other, 'KP102', 6)).toContainText('CS201')
    await other.context().close()
  })

  test("the admin edits any class, the class's other rep sees it, and removing releases the room", async ({ page, browser }) => {
    await signIn(page, 'e2eadmin', '/timetable')
    await page.getByLabel('Program').selectOption({ label: 'BE CSE' })
    await page.getByLabel('Year').selectOption('2')
    await page.getByLabel('Batch').selectOption('Q')
    await page.getByRole('button', { name: 'Add a class on Thursday period 8' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('Course').selectOption('CS201')
    await dialog.getByLabel('Faculty').selectOption({ label: 'Dr. Arjun' })
    await dialog.getByLabel('Room or lab').selectOption('CS Lab 2')
    await add(page).click()

    const entry = page.getByRole('button', { name: /^CS201 on Thursday period 8/ })
    await entry.click()
    await dialog.getByRole('tab', { name: 'Edit' }).click()
    await dialog.getByLabel('Room or lab').selectOption('KP103')
    await dialog.getByRole('button', { name: 'Save changes' }).click()
    await expect(entry).toContainText('KP103')

    const rep = await newUserPage(browser)
    await signIn(rep, 'rep3', '/timetable')
    await expect(rep.getByRole('button', { name: /^CS201 on Thursday period 8/ })).toContainText('KP103')
    await rep.context().close()

    await entry.click()
    await dialog.getByRole('tab', { name: 'Remove' }).click()
    await dialog.getByRole('button', { name: 'Remove for the semester' }).click()
    await expect(toast(page, 'CS201 removed')).toBeVisible()
    await expect(entry).toHaveCount(0)
  })

  test('a class added over an existing booking keeps the booking and says so', async ({ page }) => {
    await must(await tokenOf('csea1'), 'POST', '/bookings', { date: day(4), periodNo: 8, facilityName: 'KP103', type: 'room' })
    await signIn(page, 'rep3', '/timetable')
    await page.getByRole('button', { name: 'Add a class on Friday period 8' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('Course').selectOption('CS201')
    await dialog.getByLabel('Faculty').selectOption({ label: 'Dr. Arjun' })
    await dialog.getByLabel('Room or lab').selectOption('KP103')
    await add(page).click()
    await expect(page.getByText(/these bookings stay: .*csea1/)).toBeVisible()
  })
})
