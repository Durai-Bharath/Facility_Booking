/** Phone-sized checks (Pixel 7): the menu works as a drawer and pages never scroll sideways. */
const { test, expect, signIn } = require('../support/fixtures')
const { expectNoHorizontalOverflow } = require('../support/ui')

const PAGES = {
  fac1: ['/home', '/facilitywiseBooking', '/booking', '/halls', '/auditorium', '/messages', '/account'],
  e2eadmin: ['/requests', '/history', '/dashboard', '/facilities', '/enrollment', '/timetable', '/register'],
  stu1: ['/booking'],
}

test('the menu opens as a drawer, navigates and closes', async ({ page }) => {
  await signIn(page, 'fac1', '/home')
  const menu = page.getByRole('navigation', { name: 'Main menu' })
  await page.getByRole('button', { name: 'Open menu' }).click()
  await menu.getByRole('link', { name: 'Hall Booking' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Hall Booking' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Open menu' })).toBeVisible() // drawer closed again
})

for (const [userId, paths] of Object.entries(PAGES)) {
  test(`${userId}'s pages fit a phone screen`, async ({ page }) => {
    await signIn(page, userId, paths[0])
    for (const path of paths) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await page.waitForLoadState('networkidle')
      await expectNoHorizontalOverflow(page)
    }
  })
}
