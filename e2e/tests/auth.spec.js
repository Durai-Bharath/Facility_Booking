const { test, expect, signIn } = require('../support/fixtures')
const { call, tokenOf } = require('../support/api')
const { menuLabels } = require('../support/ui')

test.describe('Signing in and out', () => {
  test('a user signs in, lands on Home and signs out', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible()
    await page.getByLabel('User ID').fill('fac1')
    await page.getByLabel('Password').fill('Passw0rd!')
    await page.getByRole('button', { name: 'Sign in' }).click()

    await expect(page).toHaveURL(/\/home$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Welcome, fac1' })).toBeVisible()
    await expect(page).toHaveTitle(/Home/)

    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible()
    expect(await page.evaluate(() => localStorage.getItem('token'))).toBeNull()

    // A signed-in page can't be reopened after signing out.
    await page.goto('/home')
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible()
  })

  test('a wrong password is refused with a clear message and no session', async ({ page }) => {
    await page.goto('/')
    await page.getByLabel('User ID').fill('fac1')
    await page.getByLabel('Password').fill('not-the-password')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('alert')).toContainText(/invalid/i)
    await expect(page.getByLabel('User ID')).toHaveValue('fac1')
    expect(await page.evaluate(() => localStorage.getItem('token'))).toBeNull()
  })

  test('empty fields are caught before anything is sent', async ({ page }) => {
    let loginCalls = 0
    page.on('request', r => { if (r.url().endsWith('/api/login')) loginCalls++ })
    await page.goto('/')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page).toHaveURL(/\/$/)
    expect(loginCalls).toBe(0)
  })

  test('a protected link opens after sign-in', async ({ page }) => {
    await page.goto('/messages')
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible()
    await page.getByLabel('User ID').fill('sec1')
    await page.getByLabel('Password').fill('Passw0rd!')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page).toHaveURL(/\/messages$/)
    await expect(page.getByRole('heading', { level: 1, name: 'My Requests' })).toBeVisible()
  })

  test('an invalid or expired token signs the user out with a notice', async ({ page }) => {
    await page.goto('/')
    await page.evaluate(() => {
      localStorage.setItem('token', 'eyJhbGciOiJIUzI1NiJ9.eyJleHAiOjF9.invalid')
      localStorage.setItem('user', JSON.stringify({ userId: 'fac1', role: 'faculty' }))
    })
    await page.goto('/messages')
    await expect(page.getByRole('alert')).toContainText('Your session has expired. Please sign in again.')
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible()
    expect(await page.evaluate(() => localStorage.getItem('token'))).toBeNull()
  })
})

const MENUS = {
  e2eadmin: ['Home', 'Requests', 'History & Reports', 'Facility Usage', 'Facilities', 'Course Enrollment', 'Timetable & Calendar', 'Users', 'Account'],
  sec1: ['Home', 'Facility Booking', 'Hall Booking', 'Auditorium Request', 'My Requests', 'Account'],
  fac1: ['Home', 'Facility Booking', "Today's Periods", 'Hall Booking', 'Auditorium Request', 'My Requests', 'Account'],
  rep1: ['Home', 'Facility Booking', "Today's Periods", 'Hall Booking', 'My Requests', 'Account'],
  stu1: ['Home', 'My Timetable', 'Account'],
}

// Pages a role must not open, the heading shown instead (Home), and an API call the server must refuse.
const FORBIDDEN = {
  sec1: { pages: ['/requests', '/register', '/booking', '/rooms?period=1-2'] },
  fac1: { pages: ['/requests', '/facilities', '/timetable'] },
  rep1: { pages: ['/auditorium', '/history', '/dashboard'] },
  stu1: { pages: ['/facilitywiseBooking', '/halls', '/messages', '/rooms?period=1-2'] },
}

test.describe('Role access (DECISIONS.md matrix)', () => {
  for (const [userId, expected] of Object.entries(MENUS)) {
    test(`${userId} sees exactly their menu, and every entry opens`, async ({ page }) => {
      await signIn(page, userId)
      expect(await menuLabels(page)).toEqual(expected)
      for (const label of expected) {
        await page.getByRole('navigation', { name: 'Main menu' }).getByRole('link', { name: label, exact: true }).click()
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        await expect(page.getByText(/Could not load|Something went wrong/)).toHaveCount(0)
      }
    })
  }

  for (const [userId, { pages }] of Object.entries(FORBIDDEN)) {
    test(`${userId} is sent Home from pages outside their role`, async ({ page }) => {
      await signIn(page, userId)
      for (const path of pages) {
        await page.goto(path)
        await expect(page, `${userId} opening ${path}`).toHaveURL(/\/home$/)
      }
    })
  }

  test('the server refuses the same operations even when called directly', async () => {
    const tokens = Object.fromEntries(await Promise.all(['sec1', 'fac1', 'stu1', 'rep1'].map(async u => [u, await tokenOf(u)])))
    expect((await call(tokens.sec1, 'POST', '/facilities', { name: 'X', type: 'room' })).status).toBe(403)
    expect((await call(tokens.fac1, 'GET', '/users')).status).toBe(403)
    expect((await call(tokens.stu1, 'GET', '/hall-requests')).status).toBe(403)
    expect((await call(tokens.stu1, 'POST', '/faculty/facilities/book', { date: '2030-01-01', slot: 1, facility: 'KP102', type: 'room' })).status).toBe(403)
    expect((await call(tokens.rep1, 'POST', '/audi-request', {})).status).toBe(403)
    expect((await call(tokens.fac1, 'POST', '/users/fac2/password', { newPassword: 'x' })).status).toBe(403)
    expect((await call(null, 'GET', '/weekperiod-details')).status).toBe(401)
  })
})
