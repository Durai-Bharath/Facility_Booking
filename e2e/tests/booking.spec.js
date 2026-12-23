const { test, expect, signIn, newUserPage, confirmDialog, toast, periodRow, gridCell, bookPeriod } = require('../support/fixtures')
const { day, tokenOf, call, must } = require('../support/api')
const { pickDate, showMonth, dayLabel } = require('../support/ui')

test.describe('Academic booking', () => {
  test('every facility type has its own page with its capacity', async ({ page }) => {
    await signIn(page, 'fac1', '/book/room')
    await expect(page.getByRole('row', { name: /^KP101\b/ })).toContainText('60 seats')
    await expect(page.getByRole('row', { name: /^CS Lab 1\b/ })).toHaveCount(0)
    await page.goto('/book/lab')
    await expect(page.getByRole('row', { name: /^CS Lab 1\b/ })).toContainText('30 seats')
    await expect(page.getByRole('row', { name: /^KP101\b/ })).toHaveCount(0)
    await page.goto('/book/projector')
    await expect(page.getByRole('row', { name: /^P1\b/ })).toBeVisible()
    await page.goto('/book/hall')
    await expect(page.getByRole('row', { name: /^Seminar Hall A\b/ })).toContainText('120 seats')
  })

  test('faculty books a room; everyone sees it; only the booker and the admin can free it', async ({ page, browser }) => {
    const date = day(1) // Tuesday
    await signIn(page, 'fac1', '/book/room')
    await pickDate(page, date)
    await bookPeriod(page, 'KP102', 2)
    await expect(toast(page, 'KP102 booked')).toBeVisible()
    await expect(gridCell(page, 'KP102', 2)).toContainText('Dr. Meena')

    const other = await newUserPage(browser)
    await signIn(other, 'fac2', '/book/room')
    await pickDate(other, date)
    await expect(gridCell(other, 'KP102', 2)).toContainText('Dr. Meena')
    await expect(other.getByRole('button', { name: 'Free KP102 period 2' })).toHaveCount(0)

    await page.getByRole('button', { name: 'Free KP102 period 2' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click()
    await expect(gridCell(page, 'KP102', 2)).toContainText('Dr. Meena')
    await page.getByRole('button', { name: 'Free KP102 period 2' }).click()
    await confirmDialog(page, 'Free')
    await expect(page.getByRole('button', { name: 'Book KP102 period 2' })).toBeVisible()

    // The admin frees what someone else booked, and books several rooms in one period.
    await must(await tokenOf('fac2'), 'POST', '/bookings', { date, periodNo: 7, facilityName: 'KP102' })
    await signIn(other, 'e2eadmin', '/book/room')
    await pickDate(other, date)
    await other.getByRole('button', { name: 'Free KP102 period 7' }).click()
    await confirmDialog(other, 'Free')
    await expect(toast(other, 'Booking freed')).toBeVisible()
    for (const room of ['KP102', 'KP103']) {
      await bookPeriod(other, room, 8)
      await expect(gridCell(other, room, 8)).toContainText('Administrator')
    }
    await other.context().close()
  })

  test('a course and class can be named; the class\'s reps then see the booking', async ({ page, browser }) => {
    const date = day(3)
    await signIn(page, 'fac2', '/book/room')
    await pickDate(page, date)
    await bookPeriod(page, 'KP103', 6, { 'Course (optional)': 'CS201', Program: { label: 'BE CSE' }, Year: '2', Batch: 'P' })
    await expect(toast(page, 'KP103 booked')).toBeVisible()
    await expect(gridCell(page, 'KP103', 6)).toContainText('CS201')
    await expect(gridCell(page, 'KP103', 6)).toContainText('BE CSE · Year 2 · Batch P')

    const rep = await newUserPage(browser)
    await signIn(rep, 'rep1', `/booking?date=${date}`)
    await expect(periodRow(rep, 6)).toContainText('KP103')
    await expect(periodRow(rep, 6).getByRole('button', { name: /^Free KP103/ })).toHaveCount(0)
    await rep.context().close()
  })

  test('two people booking the same slot: the second is refused and sees who has it', async ({ page, browser }) => {
    const date = day(1)
    const other = await newUserPage(browser)
    await signIn(page, 'fac2', '/book/room')
    await pickDate(page, date)
    await signIn(other, 'fac1', '/book/room')
    await pickDate(other, date)
    await expect(page.getByRole('button', { name: 'Book KP103 period 4' })).toBeVisible()
    await bookPeriod(other, 'KP103', 4)
    await expect(toast(other, 'KP103 booked')).toBeVisible()

    await bookPeriod(page, 'KP103', 4)
    await expect(page.getByRole('dialog', { name: 'Book KP103' })).toContainText(/already/i)
    await expect(gridCell(page, 'KP103', 4)).toContainText('Dr. Meena')
    await other.context().close()
  })

  test('faculty can book up to 60 days ahead, never at weekends; a student rep only 6', async ({ page }) => {
    await signIn(page, 'fac1', '/book/room')
    await showMonth(page, day(9))
    await expect(page.getByRole('option', { name: dayLabel(day(9)) })).toBeVisible()
    await showMonth(page, day(5))
    await expect(page.getByRole('option', { name: dayLabel(day(5), 'Not available') })).toBeVisible() // weekend

    const bypass = await call(await tokenOf('rep1'), 'POST', '/bookings', { date: day(7), periodNo: 2, facilityName: 'KP102', courseCode: 'CS201', facultyId: 'fac2' })
    expect(bypass.status).toBe(400)
    expect(bypass.data.error).toMatch(/next 6 days/)
  })
})

test.describe('My Schedule', () => {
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

    const viewer = await newUserPage(browser)
    await signIn(viewer, 'fac2', '/book/room')
    await expect(viewer.getByRole('button', { name: 'Book KP101 period 3' })).toBeVisible()
    await expect(gridCell(viewer, 'KP101', 1)).toContainText('CS101')

    await rep.getByRole('button', { name: 'Restore CS101 period 3' }).click()
    await confirmDialog(rep, 'Restore class')
    await expect(rep.getByRole('button', { name: 'Free KP101 period 3' })).toBeVisible()
    await viewer.reload()
    await expect(gridCell(viewer, 'KP101', 3)).toContainText('CS101')
    await rep.context().close()
    await viewer.context().close()
  })

  test("a rep's extra class is shown to the class's other rep and the faculty member; only the rep who booked it and the faculty member can free it", async ({ page }) => {
    await must(await tokenOf('rep1'), 'POST', '/bookings', { date: day(0), periodNo: 7, facilityName: 'CS Lab 2', courseCode: 'CS201', facultyId: 'fac2' })
    await signIn(page, 'rep2', '/booking')
    await expect(periodRow(page, 7)).toContainText('CS201 DBMS')
    await expect(periodRow(page, 7)).toContainText('Booked by Asha Kumar')
    await expect(periodRow(page, 7).getByRole('button')).toHaveCount(0)
    await signIn(page, 'rep1', '/booking')
    await expect(periodRow(page, 7).getByRole('button', { name: 'Free CS Lab 2 period 7' })).toBeVisible()
    await signIn(page, 'fac2', '/booking')
    await expect(periodRow(page, 7).getByRole('button', { name: 'Free CS Lab 2 period 7' })).toBeVisible()
  })

  test('a projector is added to a class without leaving the page', async ({ page }) => {
    const add = async () => {
      await page.getByRole('button', { name: 'Add a projector to CS101 period 3' }).click()
      return page.getByRole('dialog')
    }
    await signIn(page, 'fac1', `/booking?date=${day(9)}`)
    const dialog = await add()
    await dialog.getByLabel('Equipment').selectOption('P1')
    await dialog.getByRole('button', { name: 'Add', exact: true }).click()
    await expect(toast(page, 'P1 added to CS101')).toBeVisible()
    await expect(periodRow(page, 3)).toContainText('Projector P1')

    // A rep does the same for the class; a second projector in the period is refused with the reason.
    await signIn(page, 'rep1', `/booking?date=${day(2)}`)
    await add()
    await dialog.getByLabel('Equipment').selectOption('P2')
    await dialog.getByRole('button', { name: 'Add', exact: true }).click()
    await expect(periodRow(page, 3)).toContainText('For CS101 · BE CSE · Year 2 · Batch P · Booked by you')
    await add()
    await dialog.getByLabel('Equipment').selectOption('P1')
    await dialog.getByRole('button', { name: 'Add', exact: true }).click()
    await expect(dialog.getByText('You already have a projector in this period')).toBeVisible()
  })

  test('opens on today and can show another date', async ({ page }) => {
    // Batch P has its lab in period 5 on Mondays and Wednesdays, not Tuesdays.
    await signIn(page, 'rep1', '/booking')
    await expect(page.getByLabel('Date')).toHaveValue(day(0))
    await expect(periodRow(page, 5)).toContainText('CS102L')
    await page.getByRole('button', { name: 'Next day' }).click()
    await expect(page.getByText(/^Tue, /)).toBeVisible()
    await expect(periodRow(page, 5)).toContainText('Nothing scheduled')
    await page.getByLabel('Date').fill(day(9))
    await expect(periodRow(page, 5)).toContainText('CS102L')
    await page.reload() // the date is kept
    await expect(page.getByLabel('Date')).toHaveValue(day(9))
    await page.getByLabel('Date').fill(day(5))
    await expect(page.getByText("It's a weekend.")).toBeVisible()
    await page.getByRole('button', { name: 'Back to today' }).click()
    await expect(page.getByLabel('Date')).toHaveValue(day(0))
    await expect(page.getByRole('heading', { level: 1, name: 'My Schedule' })).toBeVisible()
  })
})
