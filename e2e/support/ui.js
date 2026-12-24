const { expect } = require('@playwright/test')

const ordinal = n => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th')

/** react-datepicker's accessible name for a day, e.g. "Choose Tuesday, December 22nd, 2026". */
function dayLabel(iso, prefix = 'Choose') {
  const d = new Date(`${iso}T12:00:00Z`)
  const weekday = d.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' })
  const month = d.toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' })
  return `${prefix} ${weekday}, ${month} ${ordinal(d.getUTCDate())}, ${d.getUTCFullYear()}`
}

/** Shows the month of `iso` in the inline calendar inside `scope`. */
async function showMonth(scope, iso) {
  const target = new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  const heading = scope.locator('.react-datepicker__current-month')
  const wanted = new Date(`${iso}T12:00:00Z`)
  for (let i = 0; i < 4; i++) {
    const shown = new Date(`1 ${await heading.textContent()} 12:00Z`)
    if (shown.getUTCFullYear() === wanted.getUTCFullYear() && shown.getUTCMonth() === wanted.getUTCMonth()) return
    const later = shown < wanted
    await scope.getByRole('button', { name: later ? 'Next Month' : 'Previous Month' }).click()
  }
  await expect(heading).toHaveText(target)
}

/** Picks a campus date in the inline calendar. */
async function pickDate(scope, iso) {
  await showMonth(scope, iso)
  await scope.getByRole('option', { name: dayLabel(iso) }).click()
}

/** The menu entries in order, with the expandable ones; what a collapsed one holds isn't included. */
async function menuLabels(page) {
  const menu = page.getByRole('navigation', { name: 'Main menu' })
  await expect(menu).toBeVisible()
  // Without the decoration that screen readers skip, e.g. the "3 pages" next to a collapsed section.
  const labels = await menu.locator('a:visible, button:visible').evaluateAll(nodes => nodes.map(node => {
    const copy = node.cloneNode(true)
    copy.querySelectorAll('[aria-hidden="true"]').forEach(hidden => hidden.remove())
    return copy.textContent.trim()
  }))
  return labels.filter(l => !['Sign out', 'Developed by'].includes(l))
}

/** The page never scrolls sideways (tables scroll inside their own frame). */
async function expectNoHorizontalOverflow(page) {
  const { overflow, culprits } = await page.evaluate(() => {
    const width = document.documentElement.clientWidth
    // Elements that stick out of the page, ignoring content a scrolling frame really contains
    // (absolutely positioned content escapes a frame that isn't positioned itself).
    const scrolls = el => { for (let p = el; p; p = p.parentElement) { const cs = getComputedStyle(p); if (cs.position === 'fixed') return true; if (p !== el && ['auto', 'scroll', 'hidden'].includes(cs.overflowX) && (getComputedStyle(el).position !== 'absolute' || cs.position !== 'static')) return true } return false }
    const culprits = [...document.body.querySelectorAll('*')]
      .filter(el => el.getBoundingClientRect().right > width + 1 && !scrolls(el))
      .slice(-5).map(el => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)} "${(el.textContent || '').trim().slice(0, 40)}"`)
    return { overflow: document.documentElement.scrollWidth - width, culprits }
  })
  expect(overflow, `${page.url()} scrolls sideways by ${overflow}px: ${culprits.join(' | ')}`).toBeLessThanOrEqual(0)
}

module.exports = { dayLabel, showMonth, pickDate, menuLabels, expectNoHorizontalOverflow }
