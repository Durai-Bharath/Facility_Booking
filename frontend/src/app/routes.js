import { lazy } from 'react'
import { ALL_ROLES, ROLES } from '../constants/roles'

const { ADMIN, CSEA, FACULTY, STUDENT_REP } = ROLES

/** Roles with classes of their own; admin and CSEA choose a class to see its day. */
export const OWN_TIMETABLE = [FACULTY, STUDENT_REP]

/** Classrooms, labs and projectors are three pages from one module. */
const gridPage = name => lazy(() => import('../features/booking/FacilityGridPage').then(m => ({ default: m[name] })))
const gridSummary = noun => role => (role === ADMIN ? `Who uses each ${noun} on a date; free a period.` : `Book a ${noun} for a date and period.`)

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
    path: '/booking', title: "Today's Periods", roles: ALL_ROLES, nav: true,
    summary: role => (OWN_TIMETABLE.includes(role)
      ? "Your classes and bookings today or on any date; free the ones you don't need."
      : "Any class's timetable for today or another date."),
    Component: lazy(() => import('../features/booking/TodayPage')),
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
    path: '/halls', title: 'Halls', roles: [FACULTY, CSEA, STUDENT_REP], nav: true,
    summary: role => (role === FACULTY ? 'Book a seminar hall for an event.' : 'Request a seminar hall for an event.'),
    Component: lazy(() => import('../features/requests/HallRequestPage')),
  },
  {
    path: '/hall-usage', title: 'Halls', roles: [ADMIN], nav: true,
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
    path: '/facilities', title: 'Facilities', roles: [ADMIN], nav: true,
    summary: 'Add and edit rooms, labs, projectors and halls.',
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

export function canOpen(route, role) {
  return Boolean(role) && route.roles.includes(role)
}

const forRole = (value, role) => (typeof value === 'function' ? value(role) : value)

/** A route's title as the given role sees it. */
export function titleFor(route, role) {
  return forRole(route.title, role)
}

/** Menu entries for a role, in menu order: { path, label, summary }. */
export function navItemsFor(role) {
  return ROUTES
    .filter(r => r.nav && canOpen(r, role))
    .map(r => ({ path: r.path, label: titleFor(r, role), summary: forRole(r.summary, role) }))
}

export function routeFor(pathname) {
  return ROUTES.find(r => r.path.toLowerCase() === String(pathname).toLowerCase())
}
