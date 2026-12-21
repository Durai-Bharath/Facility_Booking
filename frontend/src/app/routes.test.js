import { describe, it, expect } from 'vitest'
import { ROUTES, canOpen, navItemsFor } from './routes'

// The menu each role sees, from docs/DECISIONS.md (the permission matrix).
const EXPECTED_MENUS = {
  admin: ['Home', 'Requests', 'History & Reports', 'Facility Usage', 'Facilities', 'Course Enrollment', 'Timetable & Calendar', 'Users'],
  secretary: ['Home', 'Facility Booking', 'Hall Booking', 'Auditorium Request', 'My Requests'],
  faculty: ['Home', 'Facility Booking', "Today's Periods", 'Hall Booking', 'Auditorium Request', 'My Requests'],
  student_rep: ['Home', 'Facility Booking', "Today's Periods", 'Hall Booking', 'My Requests'],
  student: ['Home', 'My Timetable'],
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

  it('keeps the booking sub-pages out of menus but open to Faculty and Student Reps', () => {
    for (const path of ['/rooms', '/projectorlisting']) {
      const route = ROUTES.find(r => r.path === path)
      expect(route.nav).toBeUndefined()
      expect(route.roles.sort()).toEqual(['faculty', 'student_rep'])
    }
  })
})
