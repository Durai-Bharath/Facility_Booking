import { lazy } from 'react'
import { ALL_ROLES, ROLES } from '../constants/roles'

const { ADMIN, SECRETARY, FACULTY, STUDENT_REP, STUDENT } = ROLES

/**
 * Every signed-in page in one place: its path, who may open it (docs/DECISIONS.md) and its menu
 * entry. The router and the sidebar are both built from this list, so a page a role cannot open
 * never appears in that role's menu. The server enforces the same rules; this only shapes the UI.
 *
 * title and summary may be functions of the role. The title is used for the menu entry, the page
 * heading and the browser tab, so they always match. Pages without `nav` are reached from other pages.
 * Paths are unchanged from earlier versions so bookmarks keep working.
 */
export const ROUTES = [
  {
    path: '/home', title: 'Home', roles: ALL_ROLES, nav: true,
    Component: lazy(() => import('../features/home/HomePage')),
  },
  {
    path: '/facilitywiseBooking', title: 'Facility Booking', roles: [FACULTY, SECRETARY, STUDENT_REP], nav: true,
    summary: 'Book a room, lab or projector for a date and period.',
    Component: lazy(() => import('../features/booking/FacilityBookingPage')),
  },
  {
    path: '/booking', title: role => (role === STUDENT ? 'My Timetable' : "Today's Periods"), roles: [FACULTY, STUDENT_REP, STUDENT], nav: true,
    summary: role => (role === STUDENT ? "Today's classes and where they are." : "Today's classes; book a room or projector for one."),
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
    path: '/halls', title: 'Hall Booking', roles: [FACULTY, SECRETARY, STUDENT_REP], nav: true,
    summary: 'Request a seminar hall for an event.',
    Component: lazy(() => import('../features/requests/HallRequestPage')),
  },
  {
    path: '/auditorium', title: 'Auditorium Request', roles: [FACULTY, SECRETARY], nav: true,
    summary: 'Request an auditorium for an event.',
    Component: lazy(() => import('../features/requests/AuditoriumRequestPage')),
  },
  {
    path: '/messages', title: 'My Requests', roles: [FACULTY, SECRETARY, STUDENT_REP], nav: true,
    summary: 'Status of your hall and auditorium requests; withdraw or download receipts.',
    Component: lazy(() => import('../features/requests/MessagesPage')),
  },
  {
    path: '/requests', title: 'Requests', roles: [ADMIN], nav: true,
    summary: 'Accept or reject hall and auditorium requests.',
    Component: lazy(() => import('../features/admin/RequestsPage')),
  },
  {
    path: '/history', title: 'History & Reports', roles: [ADMIN], nav: true,
    summary: 'Past bookings and requests, with CSV export.',
    Component: lazy(() => import('../features/admin/HistoryPage')),
  },
  {
    path: '/dashboard', title: 'Facility Usage', roles: [ADMIN], nav: true,
    summary: 'Who is using which facility on a date; free a booking.',
    Component: lazy(() => import('../features/admin/UsageDashboardPage')),
  },
  {
    path: '/facilities', title: 'Facilities', roles: [ADMIN], nav: true,
    summary: 'Add rooms, labs, projectors, halls and auditoriums.',
    Component: lazy(() => import('../features/admin/facilities/FacilitiesPage')),
  },
  {
    path: '/enrollment', title: 'Course Enrollment', roles: [ADMIN], nav: true,
    summary: "Which students and reps take each faculty member's course.",
    Component: lazy(() => import('../features/admin/enrollment/EnrollmentPage')),
  },
  {
    path: '/timetable', title: 'Timetable & Calendar', roles: [ADMIN], nav: true,
    summary: 'Weekly timetables, holidays, working Saturdays and week generation.',
    Component: lazy(() => import('../features/admin/timetable/TimetableAdminPage')),
  },
  {
    path: '/register', title: 'Users', roles: [ADMIN], nav: true,
    summary: 'Register users one by one or from CSV; reset passwords; delete users.',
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
