import { lazy } from 'react'
import { ALL_ROLES, ROLES } from '../constants/roles'
import { typeLabel } from './facilityTypes'

const { ADMIN, CSEA, FACULTY, STUDENT_REP } = ROLES

const bookingPage = name => lazy(() => import('../features/booking/BookingPages').then(m => ({ default: m[name] })))

/**
 * Every signed-in page in one place: its path, who may open it (docs/DECISIONS.md) and its menu
 * entry. The router and the sidebar are both built from this list, so a page a role cannot open
 * never appears in that role's menu. The server enforces the same rules; this only shapes the UI.
 *
 * title and summary may be functions of the role. The title is used for the menu entry, the page
 * heading and the browser tab, so they always match. Pages without `nav` are reached from other pages.
 *
 * The menu stays short however many facility types there are: the booking pages have a list of types on the
 * page. Only roles in `perType` get an expandable menu entry with one link per type. Pages with the same
 * `group` share one expandable entry.
 */
export const ROUTES = [
  {
    path: '/home', title: 'Home', roles: ALL_ROLES, nav: true,
    Component: lazy(() => import('../features/home/HomePage')),
  },
  {
    path: '/requests', title: 'Requests', roles: [ADMIN], nav: true,
    summary: 'Accept or reject the requests of CSEA and student reps.',
    Component: lazy(() => import('../features/admin/RequestsPage')),
  },
  {
    path: '/booking', title: 'Daily Timetable', roles: [FACULTY, STUDENT_REP], nav: true,
    summary: "Your classes and bookings today or on any date; free the ones you don't need.",
    Component: lazy(() => import('../features/booking/DailyTimetablePage')),
  },
  {
    path: '/timetable', title: role => (role === ADMIN ? 'Class Timetables' : 'Class Timetable'), roles: [STUDENT_REP, ADMIN], nav: true,
    summary: role => (role === ADMIN ? "Every class's weekly classes, faculty and rooms." : "Your class's weekly classes, faculty and rooms."),
    Component: lazy(() => import('../features/timetable/TimetablePage')),
  },
  {
    // One page for all facility types: the last part of the path chooses which. Without it: classrooms.
    path: '/book/:typeKey?', title: role => (role === ADMIN ? 'Facility Bookings' : 'Academic Booking'), roles: [ADMIN, FACULTY], nav: true,
    summary: role => (role === ADMIN ? 'Who uses which facility on a date; book for a class or free anything.' : 'Book any facility for a class, by period.'),
    perType: [FACULTY],
    Component: bookingPage('AcademicBookingPage'),
  },
  {
    path: '/events/:typeKey?', title: role => (role === CSEA ? 'Request a Facility' : 'Event Booking'), roles: [ADMIN, CSEA, FACULTY], nav: true,
    summary: role => (role === CSEA ? 'Request any facility for an event, with a supporting PDF.' : 'Book any facility for an event, for a time range.'),
    perType: [FACULTY],
    Component: bookingPage('EventPage'),
  },
  {
    path: '/messages', title: role => (role === FACULTY ? 'My Event Bookings' : 'My Requests'), roles: [FACULTY, CSEA, STUDENT_REP], nav: true,
    summary: role => (role === FACULTY ? 'Your event bookings; withdraw or download receipts.' : 'What the administrator decided; withdraw a request.'),
    Component: lazy(() => import('../features/requests/MessagesPage')),
  },
  {
    path: '/history', title: 'History & Reports', roles: [ADMIN], nav: true,
    summary: 'Past bookings and requests, with CSV export.',
    Component: lazy(() => import('../features/admin/HistoryPage')),
  },
  {
    path: '/facilities', title: 'Manage Facilities', roles: [ADMIN], nav: true, group: 'Setup',
    summary: 'Add, edit and delete facilities, and add facility types.',
    Component: lazy(() => import('../features/admin/facilities/FacilitiesPage')),
  },
  {
    path: '/academic', title: 'Academic Setup', roles: [ADMIN], nav: true, group: 'Setup',
    summary: 'Semesters, programs, courses, holidays and working Saturdays.',
    Component: lazy(() => import('../features/admin/academic/AcademicSetupPage')),
  },
  {
    path: '/register', title: 'Users', roles: [ADMIN], nav: true, group: 'Setup',
    summary: 'Register users one by one or from CSV; edit or delete them; reset passwords.',
    Component: lazy(() => import('../features/admin/users/UsersPage')),
  },
  {
    // Linked from the menu footer, next to Sign out.
    path: '/account', title: 'Account', roles: ALL_ROLES,
    Component: lazy(() => import('../features/account/AccountPage')),
  },
]

export const HOME_PATH = '/home'
export const LOGIN_PATH = '/'
// Open without signing in. The backend's reset emails link to /reset-password.
export const FORGOT_PASSWORD_PATH = '/forgot-password'
export const RESET_PASSWORD_PATH = '/reset-password'

export function canOpen(route, role) {
  return Boolean(role) && route.roles.includes(role)
}

const forRole = (value, role) => (typeof value === 'function' ? value(role) : value)

/** A route's title as the given role sees it. */
export function titleFor(route, role) {
  return forRole(route.title, role)
}

const basePath = route => route.path.replace('/:typeKey?', '')

/**
 * The menu of a role, in order. An entry is a link { path, label, summary }, or an expandable group
 * { label, items: [link] }. The group of a booking page also has the page's own path and summary.
 */
export function navItemsFor(role, types = []) {
  const menu = []
  for (const route of ROUTES.filter(r => r.nav && canOpen(r, role))) {
    const link = { path: basePath(route), label: titleFor(route, role), summary: forRole(route.summary, role) }
    if (route.group) {
      const group = menu.find(entry => entry.label === route.group)
      if (group) group.items.push(link)
      else menu.push({ label: route.group, items: [link] })
    } else if (route.perType?.includes(role)) {
      menu.push({ ...link, items: types.map(t => ({ path: `${link.path}/${t.key}`, label: typeLabel(t) })) })
    } else {
      menu.push(link)
    }
  }
  return menu
}

/** The title of the page at a path, or '' for an unknown one. Booking pages add the facility type. */
export function titleAt(pathname, role, types = []) {
  const path = String(pathname).toLowerCase()
  const route = ROUTES.find(r => path === basePath(r) || (r.path !== basePath(r) && path.startsWith(`${basePath(r)}/`)))
  if (!route) return ''
  const type = types.find(t => `${basePath(route)}/${t.key}` === path)
  return [titleFor(route, role), type && typeLabel(type)].filter(Boolean).join(' · ')
}
