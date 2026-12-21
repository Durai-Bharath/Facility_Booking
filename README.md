# Facility Booking Management System

A full-stack web application for booking and managing university facilities: classrooms, laboratories, projectors, seminar halls and auditoriums. It also covers faculty timetables, course enrollment and a request/approval workflow for halls and auditoriums.

> **Status:** under re-engineering. See [docs/AUDIT_REPORT.md](docs/AUDIT_REPORT.md) for the audit and roadmap, and [docs/IMPLEMENTATION_LOG.md](docs/IMPLEMENTATION_LOG.md) for what has changed so far, including known open issues.

## Features

- **Facility booking:** rooms, labs and projectors by period, plus seminar hall and auditorium requests (halls and auditoriums are facilities the admin manages, with location, seats and features) with supporting PDFs. A slot can be booked only once (enforced by the database), only for future periods, and within 60 days (7 for Student Reps). All dates use India time (IST).
- **Academic management:** faculty timetables, course enrollment, weekly timetables generated per user, holidays and special working Saturdays
- **User management:** JWT login, admin registration (single and bulk CSV), user deletion, password change (any user) and admin password reset; changing a password signs out the user's other sessions
- **Home page:** a summary per role (today's periods, your open requests, requests waiting for a decision) with shortcuts
- **Approval workflow:** hall and auditorium request approval, with an emailed PDF receipt for approved halls; booking history

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite 6, Tailwind CSS 3, React Router 7, Axios, react-datepicker, jsPDF (loaded on demand) |
| Backend | Node.js (≥ 20.19), Express 5, Mongoose 9, JWT, helmet, express-rate-limit, zod (config and request validation), Multer, PDFKit, Nodemailer |
| Database | MongoDB (Atlas in production) |
| Tests | Vitest, Supertest, mongodb-memory-server, React Testing Library, Playwright (E2E) |

## Repository layout

```
backend/
  server.js            compatibility entry point (requires src/server.js)
  src/
    server.js          startup: config → database → seed admin → listen; graceful shutdown
    app.js             Express app (security middleware, routes, error handling), no I/O
    config/            environment loading and validation
    db/                connection and initial-admin seeding
    lib/               AppError, logger, mailer, PDF receipt, campus (IST) time, named locks
    constants/         roles and the permission map
    middleware/        auth + authorization, validation, error handler, rate limiting, PDF upload
    models/            Mongoose schemas
    routes/            API route handlers (HTTP only; rules live in services/)
    services/          booking rules, schedule/week views, request workflow, account deletion
    validators/        request schemas (zod) for every endpoint
  scripts/             maintenance scripts (dry-run by default)
  tests/               unit/ and integration/ tests
frontend/
  src/
    App.jsx            router: login page, sign-in and role guards, one layout for all pages
    app/               routes.js (every page: path, roles, menu entry), AuthProvider, ErrorBoundary
    components/        layout/ (AppLayout: header + menu, PageHeader) and ui/ (Button, toast +
                       confirm dialog, loading/error/empty states, DataTable, StatusBadge, date picker)
    features/          one folder per area: auth, home, booking, requests, admin; each has its
                       pages and an api.js with the calls it makes
    hooks/useApi.js    loading / error / data / reload for a page's requests
    lib/               apiClient (axios + 401 handling), session storage, campus (IST) dates,
                       error messages, CSV/PDF helpers
    constants/         roles and period times
    test/              test setup and renderPage() helper
e2e/                   Playwright end-to-end tests: support/ (servers, shifted clock, API seeding), tests/
docs/                  audit report, decisions, design system, implementation log, test report, migration guide
manuals/               per-role user manuals (PDF)
```

## Prerequisites

- Node.js 20.19 or later, and npm
- A MongoDB database for development: a local `mongod`, Docker (`docker run -d -p 27017:27017 mongo:7`), or a separate Atlas database. **Never use the production database for development.**

## Setup

```bash
cd backend
cp .env.example .env      # then edit .env
npm install
```

```bash
cd frontend
cp .env.example .env      # optional for local development
npm install
```

### Backend environment (`backend/.env`)

All variables are described in [`backend/.env.example`](backend/.env.example). The server validates them at startup and exits with a list of problems if anything is wrong.

| Variable | Required | Notes |
|---|---|---|
| `NODE_ENV` | no | `development` (default), `test` or `production` |
| `MONGODB_URI` | yes | Database for *this* environment. Legacy `MONGODB_DEV_URI` / `MONGODB_PROD_URI` still work, but only in development / production respectively. Outside production the server refuses to start if the URI equals `MONGODB_PROD_URI`. |
| `JWT_SECRET` | yes | At least 32 characters |
| `CORS_ORIGINS` | production | Comma-separated frontend origins. Defaults to `http://localhost:5173` in development. |
| `PORT` | no | Default `8080` |
| `TRUST_PROXY` | no | Number of proxies in front of the app. Defaults to `1` in production. |
| `MAIL_USER`, `MAIL_PASS` | no | Gmail address and App Password. Email is disabled when either is empty. |
| `ADMIN_USERID`, `ADMIN_PASSWORD`, `ADMIN_EMAIL` | no | Creates the first admin when no admin exists. All three or none. There is no default password. |
| `LOGIN_RATE_LIMIT_MAX`, `LOGIN_RATE_LIMIT_WINDOW_MINUTES` | no | Failed logins allowed per IP + userId (default 10 per 15 minutes) |
| `LOG_LEVEL` | no | `silent`, `error`, `warn`, `info` (default), `debug` |

### Frontend environment (`frontend/.env`)

| Variable | Notes |
|---|---|
| `VITE_BACKEND_URL` | API base URL **including `/api`**, e.g. `https://your-backend.onrender.com/api`. Leave empty in development to use the Vite proxy. |
| `VITE_DEV_PROXY_TARGET` | Where the dev server forwards `/api` (default `http://localhost:8080`) |

## Running locally

Terminal 1:

```bash
cd backend
npm run dev
```

You should see `Starting in development mode`, `MongoDB connected (<host>)` and `Server running on port 8080`. Check that the host shown is your development database.

Terminal 2:

```bash
cd frontend
npm run dev
```

Open http://localhost:5173. The health check is at http://localhost:8080/health.

## Testing and linting

```bash
cd backend
npm test        # unit + integration tests, using an in-memory MongoDB
npm run lint
```

```bash
cd frontend
npm test        # Vitest + React Testing Library
npm run lint
npm run build
```

End-to-end tests drive the real app in a browser (Playwright). They build the frontend, start the real backend on a fresh in-memory MongoDB, seed it through the API, and run every journey. Install the backend and frontend dependencies first, then:

```bash
cd e2e
npm install
npx playwright install chromium     # or skip this and use an installed Google Chrome:
npm test                            # E2E_BROWSER_CHANNEL=chrome npm test
npm run report                      # HTML report of the last run (traces kept for failures)
```

The E2E servers use ports 8199 and 4299 (`E2E_BACKEND_PORT`, `E2E_FRONTEND_PORT`), run with `NODE_ENV=test` (no `.env` is read, mail is off) and on a clock shifted to the next Monday 08:00 IST, so time-based rules give the same results whatever day the tests run. Nothing reaches a real database or backend.

Backend tests run with `NODE_ENV=test`. In that mode `backend/.env` is **not** read, and each test file starts its own in-memory MongoDB, so tests can never reach a real database. The first run downloads a MongoDB binary (about 100 MB). Results are recorded in [docs/TEST_REPORT.md](docs/TEST_REPORT.md).

## How booking data is stored

- `reservations` is the single record of who uses which room, lab or projector in which period on which date. Bookings have a unique index per facility, date and period; timetabled classes are stored as `source: 'timetable'` rows (an admin can cancel one date of a class).
- `weektables` hold each user's Mon–Fri view. They are rebuilt automatically from the timetable, enrollment and reservations, so they are never edited by hand.
- On startup the server generates views and class reservations for the whole 60-day booking window in the background.

## Deployment

**Upgrading an existing database to this version:** take a backup, then run the Phase 3 and Phase 5 migrations once, in that order. See [docs/MIGRATION.md](docs/MIGRATION.md).

- **Backend (e.g. Render):** set `NODE_ENV=production`, `MONGODB_URI` (or the legacy `MONGODB_PROD_URI`), `JWT_SECRET` (32+ characters) and `CORS_ORIGINS` (your frontend URL). Optional: mail and initial-admin variables. Start command: `npm start` (or `node server.js`). Health check path: `/health`.
- **Frontend (e.g. Vercel):** build command `npm run build`, output `dist`, and set `VITE_BACKEND_URL` to the backend URL ending in `/api`.

## User roles

| Role | Intended use |
|---|---|
| Admin | Users, facilities, timetables, enrollment, calendar; approves hall and auditorium requests; frees any slot. Does not book. |
| Secretary | Facility booking, hall and auditorium requests |
| Faculty | Facility booking (incl. today's periods), hall and auditorium requests |
| Student Representative | Facility booking (incl. today's periods) within 7 days, hall requests |
| Student | View own timetable |

The server enforces these permissions (and the UI follows them). The full role-by-role matrix is in [docs/DECISIONS.md](docs/DECISIONS.md). Requests always act as the signed-in user, and non-admins only see their own requests, history and profile.

## Maintenance scripts

`backend/scripts/migrate-phase3.js` upgrades data from before Phase 3, and `backend/scripts/migrate-phase5.js` creates the auditorium facilities (see [docs/MIGRATION.md](docs/MIGRATION.md)). Both are dry runs by default.

`backend/scripts/drop-enrollments.js` drops the `enrollments` collection. It is a dry run unless `--confirm` is passed, and refuses production unless `--allow-production` is also passed. Take a backup (`mongodump`) first.

## Troubleshooting

| Symptom | Check |
|---|---|
| `Invalid configuration:` at startup | The listed variables in `backend/.env`. Each line says what is missing. |
| `...required in development; the production database is never used outside production` | Set `MONGODB_URI` (or `MONGODB_DEV_URI`) to a development database |
| Frontend gets network/CORS errors | The backend is running; `VITE_BACKEND_URL` ends in `/api` (or is empty for the dev proxy); the frontend origin is in `CORS_ORIGINS` |
| `429 Too many failed login attempts` | Wait for the window (default 15 minutes) or restart the backend in development |
| Logged out unexpectedly ("Your session has expired") | Tokens expire after `JWT_EXPIRES_IN` (default 24h); any 401 from the API signs out and shows this notice on the login page |
| A page shows "Could not load…" with *Try again* | The API call failed; the message says why (network, permission, validation). The browser console has no extra detail by design. |
| A menu entry is missing for a role | Menus come from `frontend/src/app/routes.js`; the server's rules are in `backend/src/constants/roles.js` and must match `docs/DECISIONS.md` |
| A booked room doesn't show in someone's timetable | Views rebuild automatically; an admin saving the timetable or enrollment again forces a rebuild. Check `reservations` for the slot. |
| "This period has already started" | Bookings are for future periods only, in IST |
| "Your password was changed. Please sign in again." | The password was changed or reset after this session signed in; sign in with the new password |
| The auditorium request page lists no venues | Run `migrate-phase5.js`, or add an auditorium on the Facilities page and allow bookings |

## Contributing

1. Branch from `main` (`feature/...` or `fix/...`).
2. Keep changes small; run `npm test` and `npm run lint` in each package you touched, `npm run build` for the frontend, and `npm test` in `e2e/` for changes a user would notice.
3. Never commit `.env` files or credentials; update `.env.example` when you add a variable.
4. Update the docs when behaviour or configuration changes.

## License

Developed for academic and learning purposes.
