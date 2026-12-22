const { test, expect, signIn, newUserPage, confirmDialog, toast, periodRow, gridCell } = require('../support/fixtures')
const { day, tokenOf, call, must } = require('../support/api')
const { pickDate, showMonth, dayLabel } = require('../support/ui')

test.describe('Classrooms, labs and projectors', () => {
  test('each type has its own page with its capacity', async ({ page }) => {
    await signIn(page, 'csea1', '/classrooms')
    await expect(page.getByRole('row', { name: /^KP101\b/ })).toContainText('60 seats')
    await expect(page.getByRole('row', { name: /^CS Lab 1\b/ })).toHaveCount(0)
    await page.goto('/labs')
    await expect(page.getByRole('row', { name: /^CS Lab 1\b/ })).toContainText('30 seats')
    await expect(page.getByRole('row', { name: /^KP101\b/ })).toHaveCount(0)
    await page.goto('/projectors')
    await expect(page.getByRole('row', { name: /^P1\b/ })).toBeVisible()
  })

  test('faculty books a room; everyone sees it; only the booker and the admin can free it', async ({ page, browser }) => {
    const date = day(1) // Tuesday
    await signIn(page, 'fac1', '/classrooms')
    await pickDate(page, date)
    await page.getByRole('button', { name: 'Book KP102 period 2' }).click()
    await expect(toast(page, 'KP102 booked')).toBeVisible()
    await expect(gridCell(page, 'KP102', 2)).toContainText('Dr. Meena')

    const other = await newUserPage(browser)
    await signIn(other, 'csea1', '/classrooms')
    await pickDate(other, date)
    await expect(gridCell(other, 'KP102', 2)).toContainText('Dr. Meena')
    await expect(other.getByRole('button', { name: 'Free KP102 period 2' })).toHaveCount(0)

    await page.getByRole('button', { name: 'Free KP102 period 2' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click()
    await expect(gridCell(page, 'KP102', 2)).toContainText('Dr. Meena')
    await page.getByRole('button', { name: 'Free KP102 period 2' }).click()
    await confirmDialog(page, 'Free')
    await expect(page.getByRole('button', { name: 'Book KP102 period 2' })).toBeVisible()

    // The admin frees what CSEA booked, but never books.
    await must(await tokenOf('csea1'), 'POST', '/bookings', { date, periodNo: 7, facilityName: 'KP102', type: 'room' })
    await signIn(other, 'e2eadmin', '/classrooms')
    await pickDate(other, date)
    await expect(other.getByRole('button', { name: /^Book / })).toHaveCount(0)
    await other.getByRole('button', { name: 'Free KP102 period 7' }).click()
    await confirmDialog(other, 'Free')
    await expect(toast(other, 'Booking freed')).toBeVisible()
    await other.context().close()
  })

  test('two people booking the same slot: the second is refused and sees who has it', async ({ page, browser }) => {
    const date = day(1)
    const other = await newUserPage(browser)
    await signIn(page, 'fac2', '/classrooms')
    await pickDate(page, date)
    await signIn(other, 'csea1', '/classrooms')
    await pickDate(other, date)
    await expect(page.getByRole('button', { name: 'Book KP103 period 4' })).toBeVisible()
    await other.getByRole('button', { name: 'Book KP103 period 4' }).click()
    await expect(toast(other, 'KP103 booked')).toBeVisible()

    await page.getByRole('button', { name: 'Book KP103 period 4' }).click()
    await expect(toast(page, /already/i)).toBeVisible()
    await expect(gridCell(page, 'KP103', 4)).toContainText('csea1')
    await other.context().close()
  })

  test('a Student Rep can choose today and the next 6 days; faculty up to 60', async ({ page }) => {
    await signIn(page, 'rep1', '/classrooms')
    await showMonth(page, day(4))
    await expect(page.getByRole('option', { name: dayLabel(day(4)) })).toBeVisible()
    await showMonth(page, day(7))
    await expect(page.getByRole('option', { name: dayLabel(day(7), 'Not available') })).toBeVisible()
    await signIn(page, 'fac1', '/classrooms')
    await showMonth(page, day(9))
    await expect(page.getByRole('option', { name: dayLabel(day(9)) })).toBeVisible()
    await showMonth(page, day(5))
    await expect(page.getByRole('option', { name: dayLabel(day(5), 'Not available') })).toBeVisible() // weekend

    const bypass = await call(await tokenOf('rep1'), 'POST', '/bookings', { date: day(7), periodNo: 2, facilityName: 'KP102', type: 'room' })
    expect(bypass.status).toBe(400)
  })
})

test.describe("Today's Periods", () => {
  test('the faculty member frees a class for today; the reps see it, the room opens up, and a rep takes it back', async ({ page, browser }) => {
    await signIn(page, 'fac1', '/booking')
    await expect(periodRow(page, 3)).toContainText('CS101 Data Structures')
    await expect(periodRow(page, 3)).toContainText('BE CSE · Year 2 · Batch P')
    await page.getByRole('button', { name: 'Free KP101 period 3' }).click()
    await confirmDialog(page, 'Free')
    await expect(periodRow(page, 3)).toContainText('Freed on this date')

    const rep = await newUserPage(browser)
    await signIn(rep, 'rep2', '/booking')
    await expect(periodRow(rep, 3)).toContainText('Freed on this date')

    const csea = await newUserPage(browser)
    await signIn(csea, 'csea1', '/classrooms')
    await expect(csea.getByRole('button', { name: 'Book KP101 period 3' })).toBeVisible()
    await expect(gridCell(csea, 'KP101', 1)).toContainText('CS101')

    await rep.getByRole('button', { name: 'Restore CS101 period 3' }).click()
    await confirmDialog(rep, 'Restore class')
    await expect(rep.getByRole('button', { name: 'Free KP101 period 3' })).toBeVisible()
    await csea.reload()
    await expect(gridCell(csea, 'KP101', 3)).toContainText('CS101')
    await rep.context().close()
    await csea.context().close()
  })

  test("a rep's booking is shown to the class's other rep, who cannot free it", async ({ page }) => {
    await must(await tokenOf('rep1'), 'POST', '/bookings', { date: day(0), periodNo: 7, facilityName: 'CS Lab 2', type: 'lab' })
    await signIn(page, 'rep2', '/booking')
    await expect(periodRow(page, 7)).toContainText('Booked by rep1')
    await expect(periodRow(page, 7).getByRole('button')).toHaveCount(0)
    await signIn(page, 'rep1', '/booking')
    await expect(periodRow(page, 7).getByRole('button', { name: 'Free CS Lab 2 period 7' })).toBeVisible()
  })

  test('every role opens on today and can look at another date', async ({ page }) => {
    // Batch P has its lab in period 5 on Mondays and Wednesdays, not Tuesdays.
    await signIn(page, 'rep1', '/booking')
    await expect(page.getByLabel('Date')).toHaveValue(day(0))
    await expect(periodRow(page, 5)).toContainText('CS102L')
    await page.getByRole('button', { name: 'Next day' }).click()
    await expect(page.getByRole('heading', { level: 1, name: /^Periods on Tue/ })).toBeVisible()
    await expect(periodRow(page, 5)).toContainText('Free period')
    await page.getByLabel('Date').fill(day(9))
    await expect(periodRow(page, 5)).toContainText('CS102L')
    await page.reload() // the date is kept
    await expect(page.getByLabel('Date')).toHaveValue(day(9))
    await page.getByLabel('Date').fill(day(5))
    await expect(page.getByText("It's a weekend.")).toBeVisible()
    await page.getByRole('button', { name: 'Back to today' }).click()
    await expect(page.getByRole('heading', { level: 1, name: "Today's Periods" })).toBeVisible()

    for (const userId of ['e2eadmin', 'csea1']) {
      await signIn(page, userId, `/booking?date=${day(9)}`)
      await page.getByLabel('Program').selectOption({ label: 'BE CSE' })
      await page.getByLabel('Year').selectOption('2')
      await page.getByLabel('Batch').selectOption('P')
      await expect(periodRow(page, 5)).toContainText('CS102L')
      await expect(periodRow(page, 5).getByRole('button', { name: /^Free/ })).toHaveCount(userId === 'e2eadmin' ? 1 : 0)
    }
  })
})
