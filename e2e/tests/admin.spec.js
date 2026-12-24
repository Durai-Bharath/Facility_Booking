const { test, expect, signIn, newUserPage, confirmDialog, toast, gridCell, bookPeriod } = require('../support/fixtures')
const { day, tokenOf, adminToken, call, must, PASSWORD, PDF } = require('../support/api')
const { pickDate, showMonth, dayLabel } = require('../support/ui')

const userRow = (page, userId) => page.getByRole('row').filter({ has: page.getByRole('cell', { name: userId, exact: true }) })

test.describe('User management', () => {
  test('register a user; a duplicate user ID is refused', async ({ page }) => {
    await signIn(page, 'e2eadmin', '/register')
    const form = page.getByRole('tabpanel')
    await form.getByLabel('Role').selectOption('faculty')
    await form.getByLabel('Name').fill('Dr. New')
    await form.getByLabel('User ID').fill('newfac')
    await form.getByLabel('Password').fill(PASSWORD)
    await form.getByLabel('Email').fill('newfac@example.test')
    await form.getByRole('button', { name: 'Register user' }).click()
    await expect(toast(page, 'newfac')).toBeVisible()

    await form.getByLabel('Name').fill('Dr. New')
    await form.getByLabel('User ID').fill('newfac')
    await form.getByLabel('Password').fill(PASSWORD)
    await form.getByLabel('Email').fill('other@example.test')
    await form.getByRole('button', { name: 'Register user' }).click()
    await expect(form.getByRole('alert')).toContainText('A user with ID newfac already exists.')

    // The new account works.
    expect((await tokenOf('newfac')).length).toBeGreaterThan(20)
  })

  test('student reps are registered for a class, several per class, and can be moved', async ({ page }) => {
    await signIn(page, 'e2eadmin', '/register')
    const form = page.getByRole('tabpanel')
    await expect(form.getByLabel('Role').locator('option')).toHaveText(['Admin', 'CSEA', 'Faculty', 'Student Rep'])
    await form.getByLabel('Role').selectOption('student_rep')
    await form.getByLabel('Program').selectOption({ label: 'ME CSE' })
    await expect(form.getByLabel('Batch')).toHaveCount(0)
    await form.getByLabel('Program').selectOption({ label: 'BE CSE' })
    await form.getByLabel('Year').selectOption('3')
    await form.getByLabel('Batch').selectOption('N')
    for (const userId of ['repn1', 'repn2']) {
      await form.getByLabel('Name').fill('Rep of N')
      await form.getByLabel('User ID').fill(userId)
      await form.getByLabel('Password').fill(PASSWORD)
      await form.getByLabel('Email').fill(`${userId}@example.test`)
      await form.getByRole('button', { name: 'Register user' }).click()
      await expect(toast(page, `User ${userId} registered`)).toBeVisible()
    }
    await page.getByRole('tab', { name: 'Manage users' }).click()
    await page.getByLabel('Search').fill('repn')
    await expect(userRow(page, 'repn1')).toContainText('BE CSE · Year 3 · Batch N')
    await expect(userRow(page, 'repn2')).toContainText('BE CSE · Year 3 · Batch N')
    await page.getByRole('button', { name: 'Edit repn2' }).click()
    await page.getByRole('dialog').getByLabel('Year').selectOption('4')
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
    await expect(userRow(page, 'repn2')).toContainText('BE CSE · Year 4 · Batch N')
  })

  test('bulk register from CSV: new users are created, existing ones are reported', async ({ page }) => {
    await signIn(page, 'e2eadmin', '/register')
    await page.getByRole('tab', { name: 'Bulk register' }).click()
    await page.getByLabel('Users as CSV').fill([
      `bulk1,${PASSWORD},csea,bulk1@example.test,Bulk One`,
      `bulk2,${PASSWORD},student_rep,bulk2@example.test,Bulk Two,BE CSE,1,P`,
      `fac1,${PASSWORD},faculty,dup@example.test,Dr. Dup`,
    ].join('\n'))
    await page.getByRole('button', { name: 'Check and preview' }).click()
    await expect(page.getByRole('table', { name: 'users to add' }).getByRole('row')).toHaveCount(4)
    await page.getByRole('button', { name: 'Register 3 users' }).click()
    const result = page.getByRole('status').filter({ hasText: 'Created' })
    await expect(result).toContainText('Created (2): bulk1, bulk2')
    await expect(result).toContainText('Not created (1)')
    await expect(result).toContainText('fac1')
    expect((await tokenOf('bulk2')).length).toBeGreaterThan(20)
  })

  test('deleting a user releases their future bookings but keeps history', async ({ page }) => {
    const admin = await adminToken()
    await must(admin, 'POST', '/register', { userId: 'leaver', name: 'L. Eaver', password: PASSWORD, role: 'faculty', email: 'leaver@example.test' })
    await must(await tokenOf('leaver'), 'POST', '/bookings', { date: day(2), periodNo: 6, facilityName: 'P2' })

    await signIn(page, 'e2eadmin', '/book/projector')
    await pickDate(page, day(2))
    await expect(gridCell(page, 'P2', 6)).toContainText('L. Eaver')

    await page.goto('/register')
    await page.getByRole('tab', { name: 'Manage users' }).click()
    await page.getByLabel('Search').fill('leaver')
    await userRow(page, 'leaver').getByRole('button', { name: 'Delete leaver' }).click()
    await confirmDialog(page, 'Delete user')
    await expect(toast(page, /leaver/)).toBeVisible()
    await expect(userRow(page, 'leaver')).toHaveCount(0)

    await page.goto('/book/projector')
    await pickDate(page, day(2))
    await expect(gridCell(page, 'P2', 6)).not.toContainText('Eaver')
    await expect(page.getByRole('button', { name: /Free P2 period 6/ })).toHaveCount(0)

    await page.goto('/history')
    await expect(page.getByRole('row').filter({ hasText: 'leaver' }).first()).toBeVisible()
  })
})

test.describe('Passwords (Q14)', () => {
  test('admin sets a new password: the user is signed out with the reason, then signs in with it', async ({ page, browser }) => {
    await must(await adminToken(), 'POST', '/register', { userId: 'pwuser', password: PASSWORD, role: 'faculty', name: 'Dr. P', email: 'pwuser@example.test' })
    const user = await newUserPage(browser)
    await signIn(user, 'pwuser', '/home')
    await expect(user.getByRole('heading', { level: 1, name: 'Welcome, Dr. P' })).toBeVisible()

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
    await user.getByRole('navigation', { name: 'Main menu' }).getByRole('link', { name: 'My Event Bookings' }).click()
    await expect(user.getByRole('alert')).toContainText('Your password was changed')
    await user.getByLabel('User ID').fill('pwuser')
    await user.getByLabel('Password').fill('Reset-456')
    await user.getByRole('button', { name: 'Sign in' }).click()
    await expect(user).toHaveURL(/\/messages$/)
    await user.context().close()
  })

  test('a user changes their own password on the Account page', async ({ page }) => {
    await must(await adminToken(), 'POST', '/register', { userId: 'selfpw', name: 'S. Elf', password: PASSWORD, role: 'csea', email: 'selfpw@example.test' })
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

test.describe('Facilities', () => {
  test('every type can be edited; stopping bookings hides a facility', async ({ page, browser }) => {
    await signIn(page, 'e2eadmin', '/facilities')
    await expect(page.getByRole('combobox', { name: 'Type' }).locator('option')).toHaveText(['Classroom', 'Laboratory', 'Projector', 'Seminar hall'])
    for (const [name, changes] of [['CS Lab 2', { 'Capacity (seats)': '36' }], ['P2', { Location: 'Store room' }]]) {
      await page.getByRole('button', { name: `Edit ${name}`, exact: true }).click()
      const dialog = page.getByRole('dialog')
      for (const [label, value] of Object.entries(changes)) await dialog.getByLabel(label).fill(value)
      await dialog.getByRole('button', { name: 'Save' }).click()
      await expect(dialog).toHaveCount(0)
      await expect(page.getByRole('row').filter({ hasText: name })).toContainText(Object.values(changes)[0])
    }

    const fac = await newUserPage(browser)
    await signIn(fac, 'fac1', '/book/lab')
    await expect(fac.getByRole('row', { name: /^CS Lab 2\b/ })).toContainText('36 seats')
    await page.getByRole('button', { name: 'Stop bookings for P2' }).click()
    await expect(page.getByRole('button', { name: 'Allow bookings for P2' })).toBeVisible()
    await fac.goto('/book/projector')
    await expect(fac.getByRole('row', { name: /^P1\b/ })).toBeVisible()
    await expect(fac.getByRole('row', { name: /^P2\b/ })).toHaveCount(0)
    expect((await call(await tokenOf('fac1'), 'POST', '/bookings', { date: day(1), periodNo: 8, facilityName: 'P2' })).status).toBe(404)
    await page.getByRole('button', { name: 'Allow bookings for P2' }).click()
    await fac.context().close()
  })

  test('a room can be renamed while in use; one in use cannot be deleted, an unused one can', async ({ page }) => {
    await signIn(page, 'e2eadmin', '/facilities')
    await page.getByRole('button', { name: 'Delete KP101' }).click()
    await confirmDialog(page, 'Delete')
    await expect(toast(page, /KP101 can't be deleted: it still has \d+ weekly classes/)).toBeVisible()

    await page.getByLabel('Name', { exact: true }).fill('Old Store Room')
    await page.getByLabel('Capacity (seats)').fill('10')
    await page.getByRole('button', { name: 'Add facility' }).click()
    await page.getByRole('button', { name: 'Delete Old Store Room' }).click()
    await confirmDialog(page, 'Delete')
    await expect(toast(page, 'Old Store Room deleted.')).toBeVisible()

    const rename = async (from, to) => {
      await page.getByRole('button', { name: `Edit ${from}`, exact: true }).click()
      await page.getByRole('dialog').getByLabel('Name', { exact: true }).fill(to)
      await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
      await expect(page.getByRole('button', { name: `Edit ${to}`, exact: true })).toBeVisible()
    }
    await rename('CS Lab 1', 'Ada Lab')
    const mine = await call(await tokenOf('fac1'), 'GET', `/my-day?date=${day(0)}`)
    expect(JSON.stringify(mine.data)).toContain('Ada Lab')
    await rename('Ada Lab', 'CS Lab 1')
  })
})

test.describe('Facility types', () => {
  test('a type the admin adds can be booked at once; the admin menu stays the same', async ({ page, browser }) => {
    await signIn(page, 'e2eadmin', '/facilities')
    await page.getByRole('tab', { name: 'Facility types' }).click()
    const panel = page.getByRole('tabpanel')
    await panel.getByLabel('Name').fill('Smart Board')
    await panel.getByLabel('Kind').selectOption('equipment')
    await panel.getByRole('button', { name: 'Add facility type' }).click()
    const menu = p => p.getByRole('navigation', { name: 'Main menu' })
    await expect(panel.getByRole('button', { name: 'Delete Smart Board' })).toBeVisible()
    await expect(menu(page).getByRole('link', { name: 'Smart Board' })).toHaveCount(0)

    await page.getByRole('tab', { name: 'Facilities', exact: true }).click()
    await panel.getByRole('combobox', { name: 'Type' }).selectOption({ label: 'Smart Board' })
    await expect(panel.getByLabel('Capacity (seats)')).toHaveCount(0)
    await panel.getByLabel('Name', { exact: true }).fill('SB 1')
    await panel.getByRole('button', { name: 'Add facility' }).click()
    await expect(page.getByRole('button', { name: 'Edit SB 1' })).toBeVisible()

    const fac = await newUserPage(browser)
    await signIn(fac, 'fac1')
    await menu(fac).getByRole('link', { name: 'Academic Booking' }).click()
    await fac.getByRole('group', { name: 'Facility type' }).getByRole('button', { name: 'Smart Board' }).click()
    await expect(fac.getByRole('heading', { level: 1, name: 'Academic Booking · Smart Board' })).toBeVisible()
    await pickDate(fac, day(2))
    await bookPeriod(fac, 'SB 1', 4)
    await expect(gridCell(fac, 'SB 1', 4)).toContainText('Dr. Meena')
    await fac.context().close()

    // A type in use stays; once nothing uses it, deleting it takes it off the booking pages.
    const deleteType = async () => {
      await page.getByRole('tab', { name: 'Facility types' }).click()
      await page.getByRole('button', { name: 'Delete Smart Board' }).click()
      await confirmDialog(page, 'Delete')
    }
    await deleteType()
    await expect(toast(page, /Smart Board.*can't be deleted/)).toBeVisible()
    await menu(page).getByRole('link', { name: 'Academic Booking' }).click()
    await page.getByRole('group', { name: 'Facility type' }).getByRole('button', { name: 'Smart Board' }).click()
    await pickDate(page, day(2))
    await page.getByRole('button', { name: 'Free SB 1 period 4' }).click()
    await confirmDialog(page, 'Free')
    await expect(toast(page, 'Booking freed')).toBeVisible()
    await page.goto('/facilities')
    await page.getByRole('button', { name: 'Delete SB 1' }).click()
    await confirmDialog(page, 'Delete')
    await expect(toast(page, 'SB 1 deleted.')).toBeVisible()
    await deleteType()
    await menu(page).getByRole('link', { name: 'Academic Booking' }).click()
    await expect(page.getByRole('group', { name: 'Facility type' }).getByRole('button')).toHaveText(['Classrooms', 'Labs', 'Projectors', 'Seminar Halls'])
  })
})

test.describe('Academic setup', () => {
  test('programs, courses and semesters can be added; what is in use stays', async ({ page }) => {
    await signIn(page, 'e2eadmin', '/academic')
    const panel = page.getByRole('tabpanel')
    await page.getByRole('tab', { name: 'Programs' }).click()
    await panel.getByLabel('Name').fill('ME CSE (DSCS)')
    await panel.getByLabel('Number of years').fill('2')
    await panel.getByRole('button', { name: 'Add program' }).click()
    await expect(page.getByRole('row').filter({ hasText: 'ME CSE (DSCS)' })).toContainText('None')
    await page.getByRole('button', { name: 'Delete BE CSE' }).click()
    await confirmDialog(page, 'Delete')
    await expect(toast(page, /BE CSE can't be deleted/)).toBeVisible()

    await page.getByRole('tab', { name: 'Courses' }).click()
    await panel.getByLabel('Code').fill('cs301')
    await panel.getByLabel('Name').fill('Networks')
    await panel.getByRole('button', { name: 'Add course' }).click()
    await expect(page.getByRole('row').filter({ hasText: 'CS301' })).toContainText('Networks')

    await panel.getByLabel('Courses as CSV').fill('code,name\nCS401,Compilers\nCS402,Cloud, and Edge\nCS101,Again')
    await panel.getByRole('button', { name: 'Check and preview' }).click()
    await panel.getByRole('button', { name: 'Add 3 courses' }).click()
    const result = panel.getByRole('status').filter({ hasText: 'Created' })
    await expect(result).toContainText('Created (2): CS401, CS402')
    await expect(result).toContainText('CS101: Already in the course list')
    await expect(page.getByRole('row').filter({ hasText: 'CS402' })).toContainText('Cloud, and Edge')

    await page.getByRole('tab', { name: 'Semesters' }).click()
    await panel.getByLabel('Name').fill('Clash')
    await panel.getByLabel('First day').fill(day(10))
    await panel.getByLabel('Last day').fill(day(200))
    await panel.getByRole('button', { name: 'Add semester' }).click()
    await expect(panel.getByRole('alert')).toContainText('overlap E2E Semester')
  })

  test('a holiday is closed for classes but open for events', async ({ page }) => {
    const holiday = day(11) // Friday next week
    await signIn(page, 'e2eadmin', '/academic')
    await page.getByRole('tab', { name: 'Holidays' }).click()
    await page.getByLabel('Date', { exact: true }).fill(holiday)
    await page.getByLabel('Label (optional)').fill('Founders Day')
    await page.getByRole('button', { name: 'Mark as holiday' }).click()
    await expect(toast(page, /holiday/i)).toBeVisible()
    await expect(page.getByText('Founders Day').first()).toBeVisible()

    await signIn(page, 'fac1', '/book/room')
    await showMonth(page, holiday)
    await expect(page.getByRole('option', { name: dayLabel(holiday, 'Not available') })).toBeVisible()
    expect((await call(await tokenOf('fac1'), 'POST', '/bookings', { date: holiday, periodNo: 2, facilityName: 'KP103' })).status).toBe(400)

    await page.goto('/events/room')
    await pickDate(page, holiday)
    await expect(page.getByText('Holiday: Founders Day. Events can still be booked.')).toBeVisible()
    await page.getByRole('button', { name: 'Book KP103' }).click()
    await page.getByLabel('Start time').selectOption('10:00')
    await page.getByLabel('End time').selectOption('12:00')
    await page.getByLabel('Event name').fill('Annual day')
    await page.getByLabel('Supporting PDF').setInputFiles(PDF)
    await page.getByRole('button', { name: 'Book for event' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Booked: KP103' })).toBeVisible()

    await signIn(page, 'e2eadmin', `/book/room?date=${holiday}`)
    await expect(page.getByText('Only events can be booked.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Cancel Annual day in KP103' })).toBeVisible()
    await expect(page.getByRole('button', { name: /^Book KP103/ })).toHaveCount(0)
  })
})

test('events can be booked on a weekend, and the admin sees them', async ({ page }) => {
  const saturday = day(12)
  await signIn(page, 'fac1', '/events/room')
  await pickDate(page, saturday)
  await page.getByRole('button', { name: 'Book KP103' }).click()
  await page.getByLabel('Start time').selectOption('10:00')
  await page.getByLabel('End time').selectOption('12:00')
  await page.getByLabel('Event name').fill('Alumni meet')
  await page.getByLabel('Supporting PDF').setInputFiles(PDF)
  await page.getByRole('button', { name: 'Book for event' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Booked: KP103' })).toBeVisible()
  await page.goto(`/booking?date=${saturday}`)
  await expect(page.getByRole('button', { name: 'Cancel Alumni meet' })).toBeVisible()

  await signIn(page, 'e2eadmin', `/book/room?date=${saturday}`)
  await expect(page.getByText('Weekend. Only events can be booked.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Cancel Alumni meet in KP103' })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Book KP103/ })).toHaveCount(0)
})

test('maintenance closes a facility on its dates for everyone, until it is removed', async ({ page, browser }) => {
  const name = 'Repair Room'
  await must(await adminToken(), 'POST', '/facilities', { name, type: 'room', capacity: 200 })
  await signIn(page, 'e2eadmin', '/facilities')
  await page.getByRole('button', { name: `Maintenance of ${name}` }).click()
  const dialog = page.getByRole('dialog', { name: `Maintenance of ${name}` })
  await dialog.getByLabel('First day').fill(day(1))
  await dialog.getByLabel('Last day').fill(day(2))
  await dialog.getByLabel('Reason').fill('AC repair')
  await dialog.getByRole('button', { name: 'Add maintenance' }).click()
  await expect(dialog.getByText('Nothing was planned there on these days.')).toBeVisible()

  const faculty = await newUserPage(browser)
  await signIn(faculty, 'fac1', `/book/room?date=${day(1)}`)
  const row = faculty.getByRole('row', { name: new RegExp(`^${name}`) })
  await expect(row).toContainText('AC repair')
  await expect(row.getByRole('button')).toHaveCount(0)
  await faculty.goto(`/book/room?date=${day(3)}`)
  await expect(row.getByRole('button', { name: `Book ${name} period 2` })).toBeVisible()

  await dialog.getByRole('button', { name: /^Remove maintenance/ }).click()
  await expect(dialog.getByText('Planned')).toHaveCount(0)
  await faculty.goto(`/book/room?date=${day(1)}`)
  await expect(row.getByRole('button', { name: `Book ${name} period 2` })).toBeVisible()
  await faculty.context().close()
  await must(await adminToken(), 'DELETE', `/facilities/${(await must(await adminToken(), 'GET', '/facilities')).find(f => f.name === name)._id}`)
})
