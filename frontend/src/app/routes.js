import { lazy } from 'react'
import { ALL_ROLES, ROLES } from '../constants/roles'
import { KINDS } from './facilityTypes'

const { ADMIN, CSEA, FACULTY, STUDENT_REP } = ROLES

/** Classrooms, labs and projectors are three pages from one module. */
const gridPage = name => lazy(() => import('../features/booking/FacilityGridPage').then(m => ({ default: m[name] })))
const gridSummary = noun => role => `Book a ${noun} for a date and period${role === ADMIN ? ', or free any booking' : ''}.`
const hallSummary = noun => role => `${[ADMIN, FACULTY].includes(role) ? 'Book' : 'Request'} a ${noun} for an event.`

/**
 * Every signed-in page in one place: its path, who may open it (docs/DECISIONS.md) and its menu
 * entry. The router and the sidebar are both built from this list, so a page a role cannot open
 * never appears in that role's menu. The server enforces the same rules; this only shapes the UI.
 *
 * title and summary may be functions of the role. The title is used for the menu entry, the page
 * heading and the browser tab, so they always match. Pages without `nav` are reached from other pages.
 */
export const ROUTES = [
  {
    path: '/home', title: 'Home', roles: ALL_ROLES, nav: true,
    Component: lazy(() => import('../features/home/HomePage')),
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
    path: '/classrooms', title: 'Classrooms', roles: ALL_ROLES, nav: true, summary: gridSummary('classroom'),
    Component: gridPage('ClassroomsPage'),
  },
  {
    path: '/labs', title: 'Labs', roles: ALL_ROLES, nav: true, summary: gridSummary('lab'),
    Component: gridPage('LabsPage'),
  },
  {
    path: '/projectors', title: 'Projectors', roles: ALL_ROLES, nav: true, summary: gridSummary('projector'),
    Component: gridPage('ProjectorsPage'),
  },
  {
    path: '/halls', title: 'Halls', roles: ALL_ROLES, nav: true, summary: hallSummary('seminar hall'),
    Component: lazy(() => import('../features/requests/HallRequestPage')),
  },
  {
    // One page per facility type the admin added. Its menu entries come from the list of types: see navItemsFor.
    path: '/facility/:typeKey', title: '', roles: ALL_ROLES,
    Component: lazy(() => import('../features/booking/FacilityTypePage')),
  },
  {
    path: '/hall-usage', title: 'Hall Bookings', roles: [ADMIN], nav: true,
    summary: 'Hall bookings on a date; withdraw one.',
    Component: lazy(() => import('../features/admin/HallUsagePage')),
  },
  {
    path: '/messages', title: role => (role === FACULTY ? 'My Hall Bookings' : 'My Requests'), roles: [FACULTY, CSEA, STUDENT_REP], nav: true,
    summary: role => (role === FACULTY ? 'Your hall bookings; withdraw or download receipts.' : 'Status of your hall requests; withdraw or download receipts.'),
    Component: lazy(() => import('../features/requests/MessagesPage')),
  },
  {
    path: '/requests', title: 'Requests', roles: [ADMIN], nav: true,
    summary: 'Accept or reject hall requests.',
    Component: lazy(() => import('../features/admin/RequestsPage')),
  },
  {
    path: '/history', title: 'History & Reports', roles: [ADMIN], nav: true,
    summary: 'Past bookings and requests, with CSV export.',
    Component: lazy(() => import('../features/admin/HistoryPage')),
  },
  {
    path: '/facilities', title: 'Manage Facilities', roles: [ADMIN], nav: true,
    summary: 'Add, edit and delete facilities, and add facility types.',
    Component: lazy(() => import('../features/admin/facilities/FacilitiesPage')),
  },
  {
    path: '/academic', title: 'Academic Setup', roles: [ADMIN], nav: true,
    summary: 'Semesters, programs, courses, holidays and working Saturdays.',
    Component: lazy(() => import('../features/admin/academic/AcademicSetupPage')),
  },
  {
    path: '/register', title: 'Users', roles: [ADMIN], nav: true,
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

const typePath = key => `/facility/${key}`

/** Menu entries for a role, in menu order: { path, label, summary }. Added facility types follow Halls. */
export function navItemsFor(role, types = []) {
  const items = ROUTES
    .filter(r => r.nav && canOpen(r, role))
    .map(r => ({ path: r.path, label: titleFor(r, role), summary: forRole(r.summary, role) }))
  const added = types.filter(t => !t.builtIn).map(t => ({
    path: typePath(t.key), label: t.name, summary: (t.kind === KINDS.HALL ? hallSummary : gridSummary)(t.name.toLowerCase())(role),
  }))
  items.splice(items.findIndex(i => i.path === '/halls') + 1, 0, ...added)
  return items
}

/** The title of the page at a path, or '' for an unknown one. */
export function titleAt(pathname, role, types = []) {
  const path = String(pathname).toLowerCase()
  const route = ROUTES.find(r => r.path.toLowerCase() === path)
  if (route) return titleFor(route, role)
  return types.find(t => !t.builtIn && typePath(t.key) === path)?.name ?? ''
}
