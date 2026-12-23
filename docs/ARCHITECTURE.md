# Architecture

A React single-page app talks to an Express JSON API, which stores everything in MongoDB.

```
Browser ── React SPA (Vite build, static files) ──HTTPS /api──▶ Express API (Node ≥ 20.19) ──▶ MongoDB (Atlas)
                                                                    └─▶ Gmail SMTP (optional: receipts, notices)
```

There is one deployable backend and one static frontend. The stack is the same as the original (React, Express, Mongoose, JWT); the re-engineering changed the structure, not the technology ([AUDIT_REPORT.md](AUDIT_REPORT.md) §6).

## Backend (`backend/src`)

Requests pass through the same layers in the same order:

```
app.js            helmet → CORS allow-list → JSON (1 MB) → /health → /api routers → 404 → error handler
  routes/         HTTP only: which middleware, read the validated input, call a service, send the result
  middleware/     auth (token → current user), requirePermission/adminOnly, validate (zod), upload (one PDF),
                  login rate limit, errorHandler
  validators/     zod schemas for every endpoint's body, query and parameters
  services/       the business rules (below)
  models/         Mongoose schemas and indexes ([DATABASE.md](DATABASE.md))
  lib/            AppError, logger, mailer, receipt PDF, campusTime (IST), named locks, paging, request PDFs
  notifications/  who is emailed about what, and the wording ([NOTIFICATIONS.md](NOTIFICATIONS.md))
  config/         reads and validates environment variables once; the server exits with a list of problems
  constants/      roles and the permission map
```

| Service | Responsibility |
|---|---|
| `services/schedule.js` | What happens on a date: the calendar (holidays, special Saturdays), the semester, and which timetabled classes take place. Worked out on demand; nothing is generated. Also the one check whether a facility is taken (`isTaken`), and lets bookings and events win over classes. |
| `services/timetable.js` | Class timetables: who may edit which class, dropdown choices, clash checks, freeing and restoring one date. |
| `services/booking.js` | Academic bookings, by period, of any facility: working day, booking closes 5 minutes before the start, the role's window, one place plus one of each type of equipment per period (not for admins). Also the "who uses what" view and My Day. |
| `services/requests.js` | Event bookings (direct, or CSEA's requests), student reps' requests for a hall for a class, and the admin's decision, all under the facility's lock. |
| `services/pending.js` | Pending requests: counting them for the booking pages, and rejecting those that something else made impossible. |
| `services/classes.js` | Programs, and classes as program + year + batch. |
| `services/facilities.js`, `services/accounts.js` | Creating, editing (including renaming everywhere) and guarded deleting of facilities and users. |

**Startup** (`src/server.js`): load and validate the configuration → connect to MongoDB (logging only the host) → create the first admin if configured and none exists → listen. It logs a warning if the database still needs the migration. On `SIGTERM` or `SIGINT` the server stops accepting connections and closes the database.

**Errors.** Services throw `AppError(status, message)`, and Express 5 passes thrown and rejected errors to `errorHandler`. The handler turns known library errors (validation, duplicate key, upload size, bad JSON) into `4xx` responses, logs anything else, and answers `500 INTERNAL_ERROR`. The client always gets `{ error, code }`.

**Consistency without transactions.** Unique indexes make the database reject a second booking of a slot, and a room or faculty member used by two classes, even when two requests arrive at the same moment. Everything that takes a facility (booking a period, adding a class, booking or accepting an event) holds the same named lock per facility (a `locks` document with a TTL). See [KNOWN_ISSUES.md](KNOWN_ISSUES.md) K7 for what this doesn't cover.

## Frontend (`frontend/src`)

```
main.jsx → App.jsx         BrowserRouter, AuthProvider, FeedbackProvider, ErrorBoundary
  app/routes.js            every page in one list: path, title, allowed roles, menu entry or group, home-page summary,
                           lazily loaded component. Menus, guards and the home shortcuts all read it.
  app/AuthProvider.jsx     the signed-in user; sign in and out; reacts to 401s (expired, password changed, removed)
  components/layout/       AppLayout (header, menu drawer on small screens, skip link) and PageHeader
  components/ui/           Button, Field, DataTable, DayGrid, Tabs, StatusBadge, loading/error/empty states,
                           toast and confirm dialog, date picker
  features/<area>/         pages for auth, home, account, booking, timetable, requests, admin; each has an api.js with its calls
  hooks/useApi.js          load data for a page: loading, error, data, reload (ignores answers to superseded requests)
  hooks/usePagedApi.js     the same for paged lists, with loadMore
  lib/                     apiClient (axios, base URL, 401 handling), session storage, campusTime (IST), errors,
                           CSV and PDF helpers, paging
```

- **Pages load on demand.** Each route's component is a `lazy()` import, so signing in loads about 313 kB of JavaScript. The PDF library loads only when a receipt is downloaded.
- **The menu doesn't grow with facility types.** `/book/:typeKey` and `/events/:typeKey` serve every type. Faculty get the types as expandable menu groups; admin and CSEA choose the type on the page.
- **Role checks in the UI follow the server.** `routes.js` lists the roles allowed on each page, and the menu shows only those. The server enforces the same rules ([AUTH.md](AUTH.md)), and the E2E suite checks that each role's menu matches [DECISIONS.md](DECISIONS.md).
- **Every page goes through the same states.** Data loads through `useApi` → `QueryView`, which shows a spinner, then an error with *Try again*, an empty message, or the content. Actions show a toast; destructive ones ask first in a confirm dialog. Error messages come from the server's `error` text (`lib/errors.js`), never raw technical errors.
- **Design system:** Tailwind with a small set of tokens and components ([DESIGN_SYSTEM.md](DESIGN_SYSTEM.md)).

## Data flow for a booking

```
Academic Booking ──POST /api/bookings {date, periodNo, facilityName}──▶ routes/bookRoutes.js
   auth → requirePermission('book') → validate(schemas.booking.create)
   └─▶ services/booking.book(user, …)
         working day? at least 5 minutes to the start? within the role's window? facility bookable?
         user (or their class) already has a room or hall, or equipment of this type, then?
         under the facility's lock:
           does a timetabled class or an event use it on that date?
           Reservation.create(...)  ← unique index: a second booking of the slot gets 409
         write history, reject the pending requests this overlaps
◀── 201 { message, id } → toast, grid reloads       or   409 { error: "KP101 is already booked for this period" } → toast
```

## Testing architecture

| Level | Tools | Where | What it proves |
|---|---|---|---|
| Unit | Vitest | `backend/tests/unit`, `frontend/src/**/*.test.js` | Config, campus time, error mapping, helpers, hooks |
| Integration (API) | Vitest + Supertest + mongodb-memory-server | `backend/tests/integration` | Every endpoint × every role, booking and approval rules, races, migrations, paging, the route inventory |
| Component | Vitest + React Testing Library (jsdom) | `frontend/src/**/*.test.jsx` | Pages and components with the API module mocked |
| End-to-end | Playwright | `e2e/` | Real browser → production build → real backend → in-memory MongoDB, with the clock shifted to a fixed Monday |

Details and how to run them are in [TESTING.md](TESTING.md).
