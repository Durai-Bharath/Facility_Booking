import { lazy } from 'react'
import { ALL_ROLES, ROLES } from '../constants/roles'

const { ADMIN, SECRETARY, FACULTY, STUDENT_REP, STUDENT } = ROLES

/**
 * Every signed-in page in one place: its path, who may open it (docs/DECISIONS.md) and its menu
 * entry. The router and the sidebar are both built from this list, so a page a role cannot open
 * never appears in that role's menu. The server enforces the same rules; this only shapes the UI.
 *
 * nav.label may be a function of the role. Pages without `nav` are reached from other pages.
 * Paths are unchanged from earlier versions so bookmarks keep working.
 */
export const ROUTES = [
  {
    path: '/home', title: 'Home', roles: ALL_ROLES,
    nav: { label: 'Home' },
    Component: lazy(() => import('../features/home/HomePage')),
  },
  {
    path: '/facilitywiseBooking', title: 'Facility Booking', roles: [FACULTY, SECRETARY, STUDENT_REP],
    nav: { label: 'Facility Booking' },
    Component: lazy(() => import('../features/booking/FacilityBookingPage')),
  },
  {
    path: '/booking', title: "Today's Periods", roles: [FACULTY, STUDENT_REP, STUDENT],
    nav: { label: role => (role === STUDENT ? 'My Timetable' : 'My Bookings') },
    Component: lazy(() => import('../features/booking/TodayPage')),
  },
  {
    path: '/rooms', title: 'Book a Room or Lab', roles: [FACULTY, STUDENT_REP],
    Component: lazy(() => import('../features/booking/RoomListingPage')),
  },
  {
    path: '/projectorlisting', title: 'Book a Projector', roles: [FACULTY, STUDENT_REP],
    Component: lazy(() => import('../features/booking/ProjectorListingPage')),
  },
  {
    path: '/halls', title: 'Hall Booking', roles: [FACULTY, SECRETARY, STUDENT_REP],
    nav: { label: 'Halls' },
    Component: lazy(() => import('../features/requests/HallRequestPage')),
  },
  {
    path: '/auditorium', title: 'Auditorium Request', roles: [FACULTY, SECRETARY],
    nav: { label: 'Auditorium' },
    Component: lazy(() => import('../features/requests/AuditoriumRequestPage')),
  },
  {
    path: '/messages', title: 'Messages', roles: [FACULTY, SECRETARY, STUDENT_REP],
    nav: { label: 'Messages' },
    Component: lazy(() => import('../features/requests/MessagesPage')),
  },
  {
    path: '/requests', title: 'Pending Requests', roles: [ADMIN],
    nav: { label: 'Requests' },
    Component: lazy(() => import('../features/admin/RequestsPage')),
  },
  {
    path: '/history', title: 'History & Reports', roles: [ADMIN],
    nav: { label: 'History' },
    Component: lazy(() => import('../features/admin/HistoryPage')),
  },
  {
    path: '/dashboard', title: 'Facility Usage', roles: [ADMIN],
    nav: { label: 'Dashboard' },
    Component: lazy(() => import('../features/admin/UsageDashboardPage')),
  },
  {
    path: '/facilities', title: 'Facility Management', roles: [ADMIN],
    nav: { label: 'Facilities' },
    Component: lazy(() => import('../features/admin/FacilitiesPage')),
  },
  {
    path: '/enrollment', title: 'Course Enrollment', roles: [ADMIN],
    nav: { label: 'Enrollment' },
    Component: lazy(() => import('../features/admin/enrollment/EnrollmentPage')),
  },
  {
    path: '/timetable', title: 'Timetable & Calendar', roles: [ADMIN],
    nav: { label: 'Timetable' },
    Component: lazy(() => import('../features/admin/timetable/TimetableAdminPage')),
  },
  {
    path: '/register', title: 'User Management', roles: [ADMIN],
    nav: { label: 'Register' },
    Component: lazy(() => import('../features/admin/users/UsersPage')),
  },
]

export const HOME_PATH = '/home'
export const LOGIN_PATH = '/'

export function canOpen(route, role) {
  return Boolean(role) && route.roles.includes(role)
}

/** Menu entries for a role, in menu order. */
export function navItemsFor(role) {
  return ROUTES
    .filter(r => r.nav && canOpen(r, role))
    .map(r => ({ path: r.path, label: typeof r.nav.label === 'function' ? r.nav.label(role) : r.nav.label }))
}

export function routeFor(pathname) {
  return ROUTES.find(r => r.path.toLowerCase() === String(pathname).toLowerCase())
}
