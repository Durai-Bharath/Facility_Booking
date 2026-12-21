const { test, expect, signIn, newUserPage, confirmDialog, toast } = require('../support/fixtures')
const { day, tokenOf, adminToken, call, must, PASSWORD } = require('../support/api')
const { pickDate, showMonth, dayLabel } = require('../support/ui')

const userRow = (page, userId) => page.getByRole('row').filter({ has: page.getByRole('cell', { name: userId, exact: true }) })
const gridCell = (page, facility, period) => page.getByRole('row', { name: new RegExp(`^${facility}\\b`) }).getByRole('cell').nth(period - 1)

test.describe('User management', () => {
  test('register a user; a duplicate user ID is refused', async ({ page }) => {
    await signIn(page, 'e2eadmin', '/register')
    const form = page.getByRole('tabpanel')
    await form.getByLabel('User ID').fill('newfac')
    await form.getByLabel('Password').fill(PASSWORD)
    await form.getByLabel('Role').selectOption('faculty')
    await form.getByLabel('Email').fill('newfac@example.test')
    await form.getByRole('button', { name: 'Register user' }).click()
    await expect(toast(page, 'newfac')).toBeVisible()

    await form.getByLabel('User ID').fill('newfac')
    await form.getByLabel('Password').fill(PASSWORD)
    await form.getByLabel('Email').fill('other@example.test')
    await form.getByRole('button', { name: 'Register user' }).click()
    await expect(form.getByRole('alert')).toContainText('A user with ID newfac already exists.')

    // The new account works.
    expect((await tokenOf('newfac')).length).toBeGreaterThan(20)
  })

  test('bulk register from CSV: new users are created, existing ones are reported', async ({ page }) => {
    await signIn(page, 'e2eadmin', '/register')
    await page.getByRole('tab', { name: 'Bulk register' }).click()
    await page.getByLabel('Users as CSV').fill([
      `bulk1,${PASSWORD},student,bulk1@example.test`,
      `bulk2,${PASSWORD},student_rep,bulk2@example.test`,
      `fac1,${PASSWORD},faculty,dup@example.test`,
    ].join('\n'))
    await page.getByRole('button', { name: 'Check and preview' }).click()
    await expect(page.getByRole('table', { name: 'Users to register' }).getByRole('row')).toHaveCount(4)
    await page.getByRole('button', { name: 'Register 3 users' }).click()
    const result = page.getByRole('status').filter({ hasText: 'Created' })
    await expect(result).toContainText('Created (2): bulk1, bulk2')
    await expect(result).toContainText('Not created (1)')
    await expect(result).toContainText('fac1')
    expect((await tokenOf('bulk2')).length).toBeGreaterThan(20)
  })

  test('deleting a user releases their future bookings but keeps history', async ({ page }) => {
    const admin = await adminToken()
    await must(admin, 'POST', '/register', { userId: 'leaver', password: PASSWORD, role: 'secretary', email: 'leaver@example.test' })
    await must(await tokenOf('leaver'), 'POST', '/faculty/facilities/book', { date: day(2), slot: 5, facility: 'P2', type: 'projector' })

    await signIn(page, 'e2eadmin', '/dashboard')
    await pickDate(page, day(2))
    await expect(gridCell(page, 'P2', 6)).toContainText('leaver')

    await page.goto('/register')
    await page.getByRole('tab', { name: 'Manage users' }).click()
    await page.getByLabel('Search').fill('leaver')
    await userRow(page, 'leaver').getByRole('button', { name: 'Delete leaver' }).click()
    await confirmDialog(page, 'Delete user')
    await expect(toast(page, /leaver/)).toBeVisible()
    await expect(userRow(page, 'leaver')).toHaveCount(0)

    await page.goto('/dashboard')
    await pickDate(page, day(2))
    await expect(gridCell(page, 'P2', 6)).not.toContainText('leaver')
    await expect(page.getByRole('button', { name: /Free P2 period 6/ })).toHaveCount(0)

    await page.goto('/history')
    await expect(page.getByRole('row').filter({ hasText: 'leaver' }).first()).toBeVisible()
  })
})

test.describe('Passwords (Q14)', () => {
  test('admin sets a new password: the user is signed out with the reason, then signs in with it', async ({ page, browser }) => {
    await must(await adminToken(), 'POST', '/register', { userId: 'pwuser', password: PASSWORD, role: 'faculty', email: 'pwuser@example.test' })
    const user = await newUserPage(browser)
    await signIn(user, 'pwuser', '/home')
    await expect(user.getByRole('heading', { level: 1, name: 'Welcome, pwuser' })).toBeVisible()

    // Tokens carry whole seconds; make sure the reset is in a later second than the user's sign-in.
    await page.waitForTimeout(1100)
    await signIn(page, 'e2eadmin', '/register')
    await page.getByRole('tab', { name: 'Manage users' }).click()
    await page.getByLabel('Search').fill('pwuser')
    await page.getByRole('button', { name: 'Set new password for pwuser' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('New password', { exact: true }).fill('Reset-456')
    await dialog.getByLabel('Repeat new password').fill('Reset-456')
    await dialog.getByRole('button', { name: 'Set password' }).click()
    await expect(toast(page, 'New password set for pwuser')).toBeVisible()

    // The user's next request ends the old session and says why.
    await user.getByRole('navigation', { name: 'Main menu' }).getByRole('link', { name: 'My Requests' }).click()
    await expect(user.getByRole('alert')).toContainText('Your password was changed')
    await user.getByLabel('User ID').fill('pwuser')
    await user.getByLabel('Password').fill('Reset-456')
    await user.getByRole('button', { name: 'Sign in' }).click()
    await expect(user).toHaveURL(/\/messages$/)
    await user.context().close()
  })

  test('a user changes their own password on the Account page', async ({ page }) => {
    await must(await adminToken(), 'POST', '/register', { userId: 'selfpw', password: PASSWORD, role: 'secretary', email: 'selfpw@example.test' })
    await signIn(page, 'selfpw', '/account')
    await page.getByLabel('Current password').fill('wrong-one')
    await page.getByLabel('New password', { exact: true }).fill('Brand-new-1')
    await page.getByLabel('Repeat new password').fill('Brand-new-1')
    await page.getByRole('button', { name: 'Change password' }).click()
    await expect(page.getByText('This is not your current password.')).toBeVisible()

    await page.getByLabel('Current password').fill(PASSWORD)
    await page.getByRole('button', { name: 'Change password' }).click()
    await expect(toast(page, 'Password changed')).toBeVisible()
    // Still signed in here.
    await page.getByRole('navigation', { name: 'Main menu' }).getByRole('link', { name: 'My Requests' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'My Requests' })).toBeVisible()

    expect((await call(null, 'POST', '/login', { userId: 'selfpw', password: PASSWORD })).status).toBe(401)
    expect((await call(null, 'POST', '/login', { userId: 'selfpw', password: 'Brand-new-1' })).status).toBe(200)
  })
})

test.describe('Facilities (Q13)', () => {
  test('a new auditorium appears for requesters; stopping bookings hides a facility', async ({ page, browser }) => {
    await signIn(page, 'e2eadmin', '/facilities')
    await page.getByLabel('Name', { exact: true }).fill('Open Air Theatre')
    await page.getByLabel('Type', { exact: true }).selectOption('auditorium')
    await page.getByLabel('Location', { exact: true }).fill('Main lawn')
    await page.getByLabel('Capacity (seats)').fill('800')
    await page.getByLabel('Features', { exact: true }).fill('Stage, Lights')
    await page.getByRole('button', { name: 'Add facility' }).click()
    await expect(page.getByRole('row').filter({ hasText: 'Open Air Theatre' })).toContainText('Main lawn · 800 seats · Stage, Lights')

    const fac = await newUserPage(browser)
    await signIn(fac, 'fac1', '/auditorium')
    await expect(fac.getByRole('radio', { name: /Open Air Theatre/ })).toBeVisible()

    await page.getByRole('button', { name: 'Stop bookings for P2' }).click()
    await expect(page.getByRole('button', { name: 'Allow bookings for P2' })).toBeVisible()
    await fac.goto('/facilitywiseBooking')
    await expect(fac.getByRole('row', { name: /^P1\b/ })).toBeVisible()
    await expect(fac.getByRole('row', { name: /^P2\b/ })).toHaveCount(0)
    expect((await call(await tokenOf('fac1'), 'POST', '/faculty/facilities/book', { date: day(1), slot: 7, facility: 'P2', type: 'projector' })).status).toBe(404) // "No bookable projector named P2"

    await page.getByRole('button', { name: 'Allow bookings for P2' }).click()
    await fac.reload()
    await expect(fac.getByRole('row', { name: /^P2\b/ })).toBeVisible()
    await fac.context().close()
  })

  test('a facility still in use cannot be deleted; an unused one can', async ({ page }) => {
    await signIn(page, 'e2eadmin', '/facilities')
    // KP101 hosts fac1's timetabled CS101 classes every weekday.
    await page.getByRole('button', { name: 'Delete KP101' }).click()
    await confirmDialog(page, 'Delete')
    await expect(toast(page, /KP101 can't be deleted: it still has \d+ timetabled class/)).toBeVisible()
    await expect(page.getByRole('row').filter({ hasText: 'KP101' })).toHaveCount(1)

    await page.getByLabel('Name', { exact: true }).fill('Old Store Room')
    await page.getByLabel('Type', { exact: true }).selectOption('room')
    await page.getByRole('button', { name: 'Add facility' }).click()
    await page.getByRole('button', { name: 'Delete Old Store Room' }).click()
    await confirmDialog(page, 'Delete')
    await expect(toast(page, 'Old Store Room deleted.')).toBeVisible()
    await expect(page.getByRole('row').filter({ hasText: 'Old Store Room' })).toHaveCount(0)
  })
})

test.describe('Enrollment, timetable and calendar', () => {
  test("a new faculty member's course and timetable reach their students and the room's availability", async ({ page }) => {
    await must(await adminToken(), 'POST', '/register', { userId: 'fac9', password: PASSWORD, role: 'faculty', email: 'fac9@example.test' })

    await signIn(page, 'e2eadmin', '/enrollment')
    await page.getByLabel('Faculty (login ID)').selectOption('fac9')
    await page.getByLabel('Staff name (shown to users)').fill('Dr. Rao')
    if (!(await page.getByLabel('Course code').first().isVisible())) await page.getByRole('button', { name: '+ Add course' }).click()
    await page.getByLabel('Course code').first().fill('EE201')
    await page.getByLabel('Course name').first().fill('Circuits')
    const students = page.getByLabel(/^Students \(/).first()
    await students.fill('stu1')
    await students.press('Enter')
    await page.getByRole('button', { name: 'Save enrollment' }).click()
    await expect(toast(page, 'Enrollment saved for fac9')).toBeVisible()

    await page.goto('/timetable')
    await page.getByLabel('Faculty').selectOption('fac9')
    await page.getByLabel('Default room').fill('KP102')
    await page.getByRole('group', { name: 'Courses' }).getByRole('button', { name: /^EE201/ }).click()
    await page.getByRole('button', { name: 'Place EE201 on Tue period 6' }).click()
    await page.getByRole('button', { name: 'Save timetable' }).click()
    await expect(toast(page, 'Timetable saved for fac9')).toBeVisible()

    await page.getByRole('tab', { name: 'Generate weeks' }).click()
    await page.getByLabel('Generate up to').fill(day(42))
    await page.getByRole('button', { name: 'Generate' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Done' })).toContainText('Users:')

    // The class occupies KP102 on Tuesdays for everyone.
    await page.goto('/dashboard')
    await pickDate(page, day(1))
    await expect(gridCell(page, 'KP102', 6)).toContainText('fac9')
    await expect(gridCell(page, 'KP102', 6)).toContainText('EE201')

    // The enrolled student has it in their week.
    const week = await call(await tokenOf('stu1'), 'GET', '/weekperiod-details')
    expect(JSON.stringify(week.data)).toContain('EE201')
  })

  test('a holiday is closed for booking', async ({ page }) => {
    const holiday = day(11) // Friday next week
    await signIn(page, 'e2eadmin', '/timetable')
    await page.getByRole('tab', { name: 'Holidays' }).click()
    await page.getByLabel('Date', { exact: true }).fill(holiday)
    await page.getByLabel('Label (optional)').fill('Founders Day')
    await page.getByRole('button', { name: 'Mark as holiday' }).click()
    await expect(toast(page, /holiday/i)).toBeVisible()
    await expect(page.getByText('Founders Day').first()).toBeVisible()

    await signIn(page, 'fac1', '/facilitywiseBooking')
    await showMonth(page, holiday)
    await expect(page.getByRole('option', { name: dayLabel(holiday, 'Not available') })).toBeVisible()
    expect((await call(await tokenOf('fac1'), 'POST', '/faculty/facilities/book', { date: holiday, slot: 1, facility: 'KP103', type: 'room' })).status).toBe(400)
  })
})
