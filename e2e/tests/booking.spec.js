const { test, expect, signIn, newUserPage, confirmDialog, toast, periodRow } = require('../support/fixtures')
const { day, tokenOf, call } = require('../support/api')
const { pickDate, showMonth, dayLabel } = require('../support/ui')

const cell = (page, facility, period) => page.getByRole('row', { name: new RegExp(`^${facility}\\b`) }).getByRole('cell').nth(period - 1)

test.describe('Facility Booking (by date)', () => {
  test('faculty books a room period; it is stored and shown to everyone', async ({ page }) => {
    const date = day(1) // Tuesday
    await signIn(page, 'fac1', '/facilitywiseBooking')
    await pickDate(page, date)
    await page.getByRole('button', { name: 'Book KP102 period 2' }).click()
    await expect(toast(page, 'KP102 booked')).toBeVisible()
    await expect(cell(page, 'KP102', 2)).toContainText('fac1')
    await expect(page.getByRole('button', { name: 'Book KP102 period 2' })).toHaveCount(0)

    // Persisted: a reload and another user see the same booking.
    await page.reload()
    await pickDate(page, date)
    await expect(cell(page, 'KP102', 2)).toContainText('fac1')
    const usage = await call(await tokenOf('sec1'), 'GET', `/admin/usage-status?date=${date}`)
    expect(JSON.stringify(usage.data)).toContain('fac1')
  })

  test('two people booking the same slot: the second is refused and sees who has it', async ({ page, browser }) => {
    const date = day(1)
    const other = await newUserPage(browser)
    // Both have the grid open with KP103 period 4 free.
    await signIn(page, 'fac2', '/facilitywiseBooking')
    await pickDate(page, date)
    await signIn(other, 'sec1', '/facilitywiseBooking')
    await pickDate(other, date)
    await expect(page.getByRole('button', { name: 'Book KP103 period 4' })).toBeVisible()

    await other.getByRole('button', { name: 'Book KP103 period 4' }).click()
    await expect(toast(other, 'KP103 booked')).toBeVisible()

    // fac2's page is stale and still offers the slot.
    await page.getByRole('button', { name: 'Book KP103 period 4' }).click()
    await expect(toast(page, /already/i)).toBeVisible()
    await expect(cell(page, 'KP103', 4)).toContainText('sec1')
    await other.context().close()
  })

  test('a Student Rep can choose today and the next 6 days; faculty up to 60', async ({ page }) => {
    await signIn(page, 'rep1', '/facilitywiseBooking')
    await showMonth(page, day(4))
    await expect(page.getByRole('option', { name: dayLabel(day(4)) })).toBeVisible() // Friday, day 5 of 7
    await showMonth(page, day(7))
    await expect(page.getByRole('option', { name: dayLabel(day(7), 'Not available') })).toBeVisible() // next Monday

    await signIn(page, 'fac1', '/facilitywiseBooking')
    await showMonth(page, day(9))
    await expect(page.getByRole('option', { name: dayLabel(day(9)) })).toBeVisible()
    // Weekends are never offered.
    await showMonth(page, day(5))
    await expect(page.getByRole('option', { name: dayLabel(day(5), 'Not available') })).toBeVisible()
  })

  test('the server applies the same window when the page is bypassed', async () => {
    const rep = await tokenOf('rep1')
    const r = await call(rep, 'POST', '/faculty/facilities/book', { date: day(7), slot: 1, facility: 'KP102', type: 'room' })
    expect(r.status).toBe(400)
    expect(r.data.error).toMatch(/today and the next 6 days/)
  })
})

test.describe("Today's Periods", () => {
  test("a Student Rep books a room for a free period; the course's faculty and students see it; only the rep can free it", async ({ page, browser }) => {
    await signIn(page, 'rep1', '/booking')
    await expect(page.getByRole('heading', { level: 1, name: "Today's Periods" })).toBeVisible()

    // Period 1 is fac1's CS101 class: no booking or freeing a timetabled class.
    await expect(periodRow(page, 1)).toContainText('CS101')
    await expect(periodRow(page, 1).getByRole('button', { name: 'Free my booking' })).toHaveCount(0)

    await expect(periodRow(page, 2)).toContainText('Free period')
    await periodRow(page, 2).getByRole('button', { name: 'Book room or lab' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Book a Room or Lab' })).toBeVisible()
    await page.getByRole('button', { name: 'Book room KP103' }).click()
    const dialog = page.getByRole('dialog', { name: 'Book Room KP103' })
    await dialog.getByLabel('Course').selectOption({ label: 'CS101 – Data Structures (Dr. Meena)' })
    await dialog.getByRole('button', { name: 'Confirm booking' }).click()

    await expect(page).toHaveURL(/\/booking$/)
    await expect(periodRow(page, 2)).toContainText('KP103')
    await expect(periodRow(page, 2)).toContainText('Booked by you: KP103')

    // The student of the course sees it in their timetable (read-only).
    const student = await newUserPage(browser)
    await signIn(student, 'stu1', '/booking')
    await expect(student.getByRole('heading', { level: 1, name: 'My Timetable' })).toBeVisible()
    await expect(periodRow(student, 2)).toContainText('KP103')
    await expect(student.getByRole('button')).not.toContainText(['Book room or lab', 'Free my booking'])

    // The course's faculty sees it too, but cannot free the rep's booking.
    const faculty = await newUserPage(browser)
    await signIn(faculty, 'fac1', '/booking')
    await expect(periodRow(faculty, 2)).toContainText('KP103')
    await expect(periodRow(faculty, 2).getByRole('button', { name: 'Free my booking' })).toHaveCount(0)

    // The rep frees it; everyone sees the period free again.
    await periodRow(page, 2).getByRole('button', { name: 'Free my booking' }).click()
    await confirmDialog(page, 'Free booking')
    await expect(toast(page, 'your booking was released')).toBeVisible()
    await expect(periodRow(page, 2)).toContainText('Free period')
    await student.reload()
    await expect(periodRow(student, 2)).toContainText('Free period')
    await student.context().close()
    await faculty.context().close()
  })

  test('faculty adds a projector to a timetabled class', async ({ page }) => {
    await signIn(page, 'fac1', '/booking')
    await periodRow(page, 3).getByRole('button', { name: 'Add projector' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Book a Projector' })).toBeVisible()
    await page.getByRole('button', { name: 'Book projector P1' }).click()
    await expect(page).toHaveURL(/\/booking$/)
    await expect(toast(page, 'Projector P1 booked')).toBeVisible()
    await expect(periodRow(page, 3)).toContainText('Projector P1')
    await expect(periodRow(page, 3).getByRole('button', { name: 'Add projector' })).toHaveCount(0)
  })

  test('cancelling the confirm dialog keeps the booking', async ({ page }) => {
    await signIn(page, 'fac1', '/booking')
    await periodRow(page, 3).getByRole('button', { name: 'Free my booking' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click()
    await expect(periodRow(page, 3)).toContainText('Projector P1')
  })
})
