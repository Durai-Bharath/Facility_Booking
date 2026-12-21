import { describe, it, expect } from 'vitest'
import { ROUTES, canOpen, navItemsFor } from './routes'

// The menu each role sees, from docs/DECISIONS.md (the permission matrix).
const EXPECTED_MENUS = {
  admin: ['Home', 'Requests', 'History', 'Dashboard', 'Facilities', 'Enrollment', 'Timetable', 'Register'],
  secretary: ['Home', 'Facility Booking', 'Halls', 'Auditorium', 'Messages'],
  faculty: ['Home', 'Facility Booking', 'My Bookings', 'Halls', 'Auditorium', 'Messages'],
  student_rep: ['Home', 'Facility Booking', 'My Bookings', 'Halls', 'Messages'],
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
