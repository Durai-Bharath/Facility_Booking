import { describe, it, expect } from 'vitest'
import { matchPath } from 'react-router-dom'
import { BUILT_IN_TYPES } from './facilityTypes'
import { ROUTES, canOpen, navItemsFor, titleAt } from './routes'

// The menu each role sees, from docs/DECISIONS.md (the permission matrix).
const EXPECTED_MENUS = {
  admin: ['Home', 'Requests', 'Class Timetables', 'Facility Bookings', 'Event Booking', 'History & Reports', { Setup: ['Manage Facilities', 'Academic Setup', 'Users'] }],
  csea: ['Home', 'Request a Facility', 'My Requests'],
  faculty: [
    'Home', 'Daily Timetable',
    { 'Academic Booking': ['Classrooms', 'Labs', 'Projectors', 'Seminar Halls', 'Smart Board'] },
    { 'Event Booking': ['Classrooms', 'Labs', 'Projectors', 'Seminar Halls', 'Smart Board'] },
    'My Event Bookings',
  ],
  student_rep: ['Home', 'Daily Timetable', 'Class Timetable', 'My Requests'],
}
const TYPES = [...BUILT_IN_TYPES, { key: 'smart-board', name: 'Smart Board', kind: 'equipment' }]
const labelsOf = items => items.map(i => (i.items ? { [i.label]: labelsOf(i.items) } : i.label))
const linksOf = items => items.flatMap(i => i.items ?? [i])

describe('route config', () => {
  it.each(Object.entries(EXPECTED_MENUS))('gives %s exactly its menu', (role, labels) => {
    expect(labelsOf(navItemsFor(role, TYPES))).toEqual(labels)
  })

  it('never lists a page in a menu that the role cannot open', () => {
    for (const role of Object.keys(EXPECTED_MENUS)) {
      for (const { path } of linksOf(navItemsFor(role, TYPES))) {
        const route = ROUTES.find(r => matchPath(r.path, path))
        expect(canOpen(route, role)).toBe(true)
      }
    }
  })

  it('names the facility type in the title of the booking pages', () => {
    expect(titleAt('/book/lab', 'faculty', TYPES)).toBe('Academic Booking · Labs')
    expect(titleAt('/events/smart-board', 'csea', TYPES)).toBe('Request a Facility · Smart Board')
    expect(titleAt('/book', 'admin', TYPES)).toBe('Facility Bookings')
    expect(titleAt('/nope', 'admin', TYPES)).toBe('')
  })

  it('gives every menu entry except Home a summary for the home page', () => {
    for (const role of Object.keys(EXPECTED_MENUS)) {
      for (const item of navItemsFor(role, TYPES).flatMap(i => (i.path ? [i] : i.items)).filter(i => i.path !== '/home')) expect(item.summary).toMatch(/\w/)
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
