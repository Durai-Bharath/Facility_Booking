# Facility Booking Management System

A full-stack web application for booking and managing university facilities: classrooms, laboratories, projectors, seminar halls and auditoriums. It also covers faculty timetables, course enrollment and a request/approval workflow for halls and auditoriums.

> **Status:** re-engineered in phases 0–8 (see [docs/AUDIT_REPORT.md](docs/AUDIT_REPORT.md) and [docs/IMPLEMENTATION_LOG.md](docs/IMPLEMENTATION_LOG.md)). Open items, including steps needed before deploying, are in [docs/KNOWN_ISSUES.md](docs/KNOWN_ISSUES.md).

## Documentation

| Topic | Document |
|---|---|
| How it is built | [Architecture](docs/ARCHITECTURE.md) · [Design system](docs/DESIGN_SYSTEM.md) |
| API | [API reference](docs/API.md) (every endpoint, checked by a test) |
| Data | [Database schema](docs/DATABASE.md) · [Migrations](docs/MIGRATION.md) |
| Security | [Authentication and authorization](docs/AUTH.md) · [Business decisions and permission matrix](docs/DECISIONS.md) |
| Running it | [Deployment](docs/DEPLOYMENT.md) · [Troubleshooting](docs/TROUBLESHOOTING.md) |
| Quality | [Testing guide](docs/TESTING.md) · [Test execution report](docs/TEST_REPORT.md) · [Fixed issues](docs/FIXED_ISSUES.md) · [Known issues](docs/KNOWN_ISSUES.md) · [Dev test data](docs/TEST_DATA.md) |
| Working on it | [Contributing](CONTRIBUTING.md) · [Implementation log](docs/IMPLEMENTATION_LOG.md) · [Audit report](docs/AUDIT_REPORT.md) |
| Using it | User manuals, one PDF per role: [Admin](manuals/admin_manual.pdf), [Faculty](manuals/faculty_manual.pdf), [Secretary](manuals/secretary_manual.pdf), [Student Rep](manuals/student_rep_manual.pdf), [Student](manuals/student_manual.pdf). To rebuild them, see [CONTRIBUTING](CONTRIBUTING.md#user-manuals). |

## Features

- **Facility booking:** rooms, labs and projectors by period, plus seminar hall and auditorium requests (halls and auditoriums are facilities the admin manages, with location, seats and features) with supporting PDFs. A slot can be booked only once (enforced by the database), only for future periods, and within 60 days (today plus the next 6 days for Student Reps). All dates use India time (IST).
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
docs/                  architecture, API, database, auth, deployment, testing, troubleshooting, decisions, reports
manuals/               per-role user manuals: Markdown sources, screenshots and the generated PDFs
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

The tests never touch a real database or backend: how each level is isolated, what it covers and how to add tests are in [docs/TESTING.md](docs/TESTING.md).

## Deployment

Render (backend), Vercel (frontend) and MongoDB Atlas, step by step, including the data migrations for an existing database and a smoke check: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## User roles

| Role | Intended use |
|---|---|
| Admin | Users, facilities, timetables, enrollment, calendar; approves hall and auditorium requests; frees any slot. Does not book. |
| Secretary | Facility booking, hall and auditorium requests |
| Faculty | Facility booking (incl. today's periods), hall and auditorium requests |
| Student Representative | Facility booking (incl. today's periods) for today and the next 6 days, hall requests |
| Student | View own timetable |

The server enforces these permissions (and the UI follows them). The full role-by-role matrix is in [docs/DECISIONS.md](docs/DECISIONS.md). Requests always act as the signed-in user, and non-admins only see their own requests, history and profile.

## Maintenance scripts

`backend/scripts/migrate-phase3.js` upgrades data from before Phase 3, and `backend/scripts/migrate-phase5.js` creates the auditorium facilities (see [docs/MIGRATION.md](docs/MIGRATION.md)). Both are dry runs by default.

`backend/scripts/api-smoke.js` checks every endpoint against a **running** backend and its real database. It signs in as the `ADMIN_*` account, creates its own `zt_*` users and `ZT *` facilities, runs every role's workflows plus every role against every endpoint, then deletes what it created and confirms nothing tagged is left. Start the server with mail off, then run the script:

```bash
cd backend && MAIL_USER= MAIL_PASS= npm run dev
```

```bash
cd backend && node scripts/api-smoke.js http://localhost:8080
```

It refuses a production configuration unless `--allow-production` is passed.

`backend/scripts/seed-dev.js` clears the **development** database (keeping the admin account) and loads test data through the API: users for every role, facilities, timetables, bookings and requests. What it loads, and the sign-ins, are in [docs/TEST_DATA.md](docs/TEST_DATA.md). It is a dry run unless `--confirm` is passed, and refuses production.

`backend/scripts/drop-enrollments.js` drops the `enrollments` collection. It is a dry run unless `--confirm` is passed, and refuses production unless `--allow-production` is also passed. Take a backup (`mongodump`) first.

## Troubleshooting

Startup errors, CORS, sign-in messages, booking messages, email and test problems: [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md): workflow, the rules every change follows, and code style.

## License

Developed for academic and learning purposes.
