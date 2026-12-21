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
  config/         reads and validates environment variables once; the server exits with a list of problems
  constants/      roles and the permission map
```

| Service | Responsibility |
|---|---|
| `services/booking.js` | Booking and freeing rooms, labs and projectors: working day, period not yet started, the role's window, one room or lab plus one projector per period, course groups (Q7), the database-enforced one-booking-per-slot rule, history, admin release. Both booking pages call it. |
| `services/schedule.js` | The calendar and week views: what runs on a date (holidays, special Saturdays following a weekday), turning timetables into class reservations, and rebuilding users' week views. `ensureWeeks` generates weeks ahead; it runs at startup for the 60-day window. |
| `services/requests.js` | The hall and auditorium workflow: request rules, an admin decision under a lock (accepting rejects overlapping pending requests), and withdrawing your own request. |
| `services/accounts.js` | Deleting a user: keep history, release future bookings, withdraw requests, rebuild the affected views (Q10). |

**Startup** (`src/server.js`): load and validate the configuration → connect to MongoDB (logging only the host) → create the first admin if configured and none exists → listen → generate week views in the background. A request that needs a week generates it itself, so nothing waits for startup. On `SIGTERM` or `SIGINT` the server stops accepting connections and closes the database.

**Errors.** Services throw `AppError(status, message)`, and Express 5 passes thrown and rejected errors to `errorHandler`. The handler turns known library errors (validation, duplicate key, upload size, bad JSON) into `4xx` responses, logs anything else, and answers `500 INTERNAL_ERROR`. The client always gets `{ error, code }`.

**Consistency without transactions.** The unique `reservations` indexes make the database reject double bookings, even when two arrive at the same moment. Accepting a request takes a named lock (a `locks` document with a TTL). Week views are a cache rebuilt from the source data, so a failed rebuild can always be repeated. See [KNOWN_ISSUES.md](KNOWN_ISSUES.md) K7 for what this doesn't cover.

## Frontend (`frontend/src`)

```
main.jsx → App.jsx         BrowserRouter, AuthProvider, FeedbackProvider, ErrorBoundary
  app/routes.js            every page in one list: path, title, allowed roles, menu entry, home-page summary,
                           lazily loaded component. Menus, guards and the home shortcuts all read it.
  app/AuthProvider.jsx     the signed-in user; sign in and out; reacts to 401s (expired, password changed, removed)
  components/layout/       AppLayout (header, menu drawer on small screens, skip link) and PageHeader
  components/ui/           Button, Field, DataTable, DayGrid, Tabs, StatusBadge, loading/error/empty states,
                           toast and confirm dialog, date picker
  features/<area>/         pages for auth, home, account, booking, requests, admin; each has an api.js with its calls
  hooks/useApi.js          load data for a page: loading, error, data, reload (ignores answers to superseded requests)
  hooks/usePagedApi.js     the same for paged lists, with loadMore
  lib/                     apiClient (axios, base URL, 401 handling), session storage, campusTime (IST), errors,
                           CSV and PDF helpers, paging
```

- **Pages load on demand.** Each route's component is a `lazy()` import, so signing in loads about 313 kB of JavaScript. The PDF library loads only when a receipt is downloaded.
- **Role checks in the UI follow the server.** `routes.js` lists the roles allowed on each page, and the menu shows only those. The server enforces the same rules ([AUTH.md](AUTH.md)), and the E2E suite checks that each role's menu matches [DECISIONS.md](DECISIONS.md).
- **Every page goes through the same states.** Data loads through `useApi` → `QueryView`, which shows a spinner, then an error with *Try again*, an empty message, or the content. Actions show a toast; destructive ones ask first in a confirm dialog. Error messages come from the server's `error` text (`lib/errors.js`), never raw technical errors.
- **Design system:** Tailwind with a small set of tokens and components ([DESIGN_SYSTEM.md](DESIGN_SYSTEM.md)).

## Data flow for a booking

```
Facility Booking page ──POST /api/faculty/facilities/book {date, slot, facility, type}──▶ routes/facultyRoutes.js
   auth → requirePermission('bookByDate') → validate(schemas.booking.bookByDate)
   └─▶ services/booking.book(user, …)
         working day? period not started? within the role's window? facility bookable?
         user already has a room/lab (or projector) then? class in that room?
         Reservation.create(...)  ← unique index: a second booking of the slot gets 409
         rebuild the week views of the user and their course group; write history
◀── 200 { message } → toast, grid reloads       or   409 { error: "KP101 is already booked for this period" } → toast
```

## Testing architecture

| Level | Tools | Where | What it proves |
|---|---|---|---|
| Unit | Vitest | `backend/tests/unit`, `frontend/src/**/*.test.js` | Config, campus time, error mapping, helpers, hooks |
| Integration (API) | Vitest + Supertest + mongodb-memory-server | `backend/tests/integration` | Every endpoint × every role, booking and approval rules, races, migrations, paging, the route inventory |
| Component | Vitest + React Testing Library (jsdom) | `frontend/src/**/*.test.jsx` | Pages and components with the API module mocked |
| End-to-end | Playwright | `e2e/` | Real browser → production build → real backend → in-memory MongoDB, with the clock shifted to a fixed Monday |

Details and how to run them are in [TESTING.md](TESTING.md).
