const base = require('@playwright/test')
const { ensureClockEnv, shiftClock } = require('./clock.cjs')
const { login, PASSWORD, ADMIN } = require('./api')

const test = base.test.extend({
  // Every page runs on the same shifted clock as the backend.
  page: async ({ page }, use) => {
    await page.addInitScript(shiftClock, ensureClockEnv().offsetMs)
    await use(page)
  },
})

/** A second, independent browser (own storage) on the same shifted clock, for multi-user journeys. */
async function newUserPage(browser) {
  const context = await browser.newContext({ timezoneId: 'Asia/Kolkata', locale: 'en-IN', viewport: { width: 1366, height: 900 } })
  await context.addInitScript(shiftClock, ensureClockEnv().offsetMs)
  return context.newPage()
}

/** Signs in through the API and stores the session the way the app does, then opens `path`. */
async function signIn(page, userId, path = '/home') {
  const password = userId === ADMIN.userId ? ADMIN.password : PASSWORD
  const { token, role, name } = await login(userId, password)
  await page.goto('/')
  await page.evaluate(([t, u, r, n]) => {
    localStorage.setItem('token', t)
    localStorage.setItem('user', JSON.stringify({ userId: u, role: r, name: n }))
  }, [token, userId, role, name])
  await page.goto(path)
  return token
}

/** Accepts the app's confirm dialog. */
async function confirmDialog(page, buttonName) {
  const dialog = page.getByRole('alertdialog')
  await base.expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: buttonName }).click()
  await base.expect(dialog).toBeHidden()
}

/** A toast message (status or alert) containing `text`. */
function toast(page, text) {
  return page.locator('[aria-live] [role="status"], [aria-live] [role="alert"]').filter({ hasText: text })
}

/** The row for period N on My Schedule. */
function periodRow(page, n) {
  return page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: `Period ${n}`, exact: true }) })
}

/** The cell of a facility's row for period N on the Academic Booking page. */
function gridCell(page, facility, period) {
  return page.getByRole('row', { name: new RegExp(`^${facility}\\b`) }).getByRole('cell').nth(period - 1)
}

/** Academic Booking: choose a free period, fill in the optional choices ({ label: option }) and book it. */
async function bookPeriod(page, facility, periodNo, choices = {}) {
  await page.getByRole('button', { name: `Book ${facility} period ${periodNo}` }).click()
  const dialog = page.getByRole('dialog', { name: `Book ${facility}` })
  for (const [label, option] of Object.entries(choices)) await dialog.getByLabel(label).selectOption(option)
  await dialog.getByRole('button', { name: 'Book', exact: true }).click()
}

module.exports = { test, expect: base.expect, signIn, newUserPage, confirmDialog, toast, periodRow, gridCell, bookPeriod }
