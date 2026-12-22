import { describe, it, expect } from 'vitest'
import { ROUTES, canOpen, navItemsFor } from './routes'

// The menu each role sees, from docs/DECISIONS.md (the permission matrix).
const EXPECTED_MENUS = {
  admin: ['Home', "Today's Periods", 'Class Timetables', 'Classrooms', 'Labs', 'Projectors', 'Halls', 'Requests', 'History & Reports', 'Facilities', 'Academic Setup', 'Users'],
  csea: ['Home', "Today's Periods", 'Classrooms', 'Labs', 'Projectors', 'Halls', 'My Requests'],
  faculty: ['Home', "Today's Periods", 'Classrooms', 'Labs', 'Projectors', 'Halls', 'My Hall Bookings'],
  student_rep: ['Home', "Today's Periods", 'Class Timetable', 'Classrooms', 'Labs', 'Projectors', 'Halls', 'My Requests'],
}

describe('route config', () => {
  it.each(Object.entries(EXPECTED_MENUS))('gives %s exactly its menu', (role, labels) => {
    expect(navItemsFor(role).map(i => i.label)).toEqual(labels)
  })

  it('never lists a page in a menu that the role cannot open', () => {
    for (const role of Object.keys(EXPECTED_MENUS)) {
      for (const item of navItemsFor(role)) {
        expect(canOpen(ROUTES.find(r => r.path === item.path), role)).toBe(true)
      }
    }
  })

  it('gives every menu entry except Home a summary for the home page', () => {
    for (const role of Object.keys(EXPECTED_MENUS)) {
      for (const item of navItemsFor(role).filter(i => i.path !== '/home')) expect(item.summary).toMatch(/\w/)
    }
  })

  it('lets every role open the account page, outside the main menu', () => {
    const account = ROUTES.find(r => r.path === '/account')
    expect(account.nav).toBeUndefined()
    for (const role of Object.keys(EXPECTED_MENUS)) expect(canOpen(account, role)).toBe(true)
  })

  it('lets no one without a role open anything', () => {
    expect(ROUTES.some(r => canOpen(r, undefined))).toBe(false)
  })
})
