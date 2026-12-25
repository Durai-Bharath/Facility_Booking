const { test, expect, signIn } = require('../support/fixtures')
const { adminToken, call, must, tokenOf, PASSWORD } = require('../support/api')
const { menuLabels } = require('../support/ui')
const { mailTo } = require('../support/mailbox.cjs')

test.describe('Signing in and out', () => {
  test('a user signs in, lands on Home and signs out', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible()
    await page.getByLabel('User ID').fill('fac1')
    await page.getByLabel('Password').fill('Passw0rd!')
    await page.getByRole('button', { name: 'Sign in' }).click()

    await expect(page).toHaveURL(/\/home$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Welcome, Dr. Meena' })).toBeVisible()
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

  test('the students who developed the website are one click away, without signing in', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' }) // the cards sway, and a click waits for them to stand still
    await page.goto('/')
    await page.getByRole('link', { name: /^Developed by/ }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Developed by' })).toBeVisible()
    await page.reload()
    await expect(page.getByRole('listitem').last()).toContainText('Bharath D')
    await expect(page.getByRole('link', { name: /Bharath D on GitHub/ })).toHaveAttribute('href', 'https://github.com/Durai-Bharath')
    await page.getByRole('link', { name: /Back to sign in/ }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible()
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
    await page.getByLabel('User ID').fill('csea1')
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

test('forgot password: the emailed link sets a new password, once', async ({ page }) => {
  const email = 'forgetful@e2e-campus.edu' // captured by support/mailbox.cjs, never sent
  await must(await adminToken(), 'POST', '/register', { userId: 'forgetful', name: 'F. Getful', password: PASSWORD, role: 'csea', email })

  await page.goto('/')
  await page.getByRole('link', { name: 'Forgot password?' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Forgot your password?' })).toBeVisible() // both pages have a User ID field
  await page.getByLabel('User ID').fill('forgetful')
  await page.getByRole('button', { name: 'Email me a reset link' }).click()
  await expect(page.getByRole('status')).toContainText('If forgetful has an account')

  const resetMail = () => mailTo(email).find(m => m.subject === 'Reset your password')
  await expect.poll(() => Boolean(resetMail())).toBe(true)
  const link = resetMail().text.match(/https?:\/\/\S+\/reset-password#token=\S+/)[0]

  await page.goto(link)
  await page.getByLabel('New password', { exact: true }).fill('Remembered-1')
  await page.getByLabel('Repeat new password').fill('Remembered-1')
  await page.getByRole('button', { name: 'Set new password' }).click()
  await expect(page.getByRole('status')).toContainText('Your password was changed')
  await page.getByLabel('User ID').fill('forgetful')
  await page.getByLabel('Password').fill('Remembered-1')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Welcome, F. Getful' })).toBeVisible()
  await page.getByRole('button', { name: 'Sign out' }).click()

  // The same link again is refused.
  await page.goto('about:blank')
  await page.goto(link)
  await page.getByLabel('New password', { exact: true }).fill('Another-1')
  await page.getByLabel('Repeat new password').fill('Another-1')
  await page.getByRole('button', { name: 'Set new password' }).click()
  await expect(page.getByRole('heading', { level: 1, name: "This link doesn't work" })).toBeVisible()
  expect((await call(null, 'POST', '/login', { userId: 'forgetful', password: PASSWORD })).status).toBe(401)
})

const MENUS = {
  e2eadmin: { menu: ['Home', 'Requests', 'Class Timetables', 'Find a Free Facility', 'Academic Booking', 'Event Booking', 'History & Reports', 'Setup', 'Account'], groups: { Setup: ['Manage Facilities', 'Academic Setup', 'Users'] } },
  csea1: { menu: ['Home', 'Find a Free Facility', 'Request a Facility', 'My Requests', 'Account'], groups: {} },
  fac1: { menu: ['Home', 'My Schedule', 'Find a Free Facility', 'Academic Booking', 'Event Booking', 'My Event Bookings', 'Account'], groups: {} },
  rep1: { menu: ['Home', 'My Schedule', 'Class Timetable', 'My Requests', 'Account'], groups: {} },
}

// Pages a role must not open; Home is shown instead.
const FORBIDDEN = {
  csea1: { pages: ['/requests', '/register', '/booking', '/timetable', '/book/room'] },
  fac1: { pages: ['/requests', '/facilities', '/timetable', '/academic'] },
  rep1: { pages: ['/find', '/history', '/book/room', '/events/hall', '/academic'] },
  e2eadmin: { pages: ['/messages', '/booking', '/enrollment', '/auditorium'] },
}

test.describe('Role access (DECISIONS.md matrix)', () => {
  for (const [userId, { menu: expected, groups }] of Object.entries(MENUS)) {
    test(`${userId} sees exactly their menu, and every entry opens`, async ({ page }) => {
      await signIn(page, userId)
      expect(await menuLabels(page)).toEqual(expected)
      const menu = page.getByRole('navigation', { name: 'Main menu' })
      const opens = async link => {
        await link.click()
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        await expect(page.getByText(/Could not load|Something went wrong/)).toHaveCount(0)
      }
      for (const label of expected.filter(l => !groups[l])) await opens(menu.getByRole('link', { name: label, exact: true }))
      for (const [label, entries] of Object.entries(groups)) {
        const button = menu.getByRole('button', { name: label, exact: true })
        const inside = menu.getByRole('listitem').filter({ has: page.getByRole('button', { name: label, exact: true }) }).getByRole('link')
        await expect(inside).toHaveCount(0)
        await button.click()
        await expect(inside).toHaveText(entries)
        for (const entry of entries) await opens(inside.getByText(entry, { exact: true }))
        await button.click()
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
    const tokens = Object.fromEntries(await Promise.all(['csea1', 'fac1', 'rep1', 'e2eadmin'].map(async u => [u, u === 'e2eadmin' ? await adminToken() : await tokenOf(u)])))
    expect((await call(tokens.csea1, 'POST', '/facilities', { name: 'X', type: 'room', capacity: 5 })).status).toBe(403)
    expect((await call(tokens.fac1, 'GET', '/users')).status).toBe(403)
    expect((await call(tokens.csea1, 'POST', '/timetable/entries', {})).status).toBe(403)
    expect((await call(tokens.rep1, 'POST', '/courses', { code: 'X1', name: 'X' })).status).toBe(403)
    expect((await call(tokens.e2eadmin, 'GET', '/my-day?date=2030-01-01')).status).toBe(403)
    expect((await call(tokens.fac1, 'POST', '/users/fac2/password', { newPassword: 'x' })).status).toBe(403)
    expect((await call(null, 'GET', '/my-day?date=2030-01-01')).status).toBe(401)
  })
})
