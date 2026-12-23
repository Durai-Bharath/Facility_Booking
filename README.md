# Facility Booking Management System

A full-stack web application for booking and managing university facilities: classrooms, laboratories, projectors and seminar halls. Student reps keep their class's timetable in it, which reserves rooms for the whole semester.

> **Status:** re-engineered in phases 0–8, then extended with class timetables (see [docs/AUDIT_REPORT.md](docs/AUDIT_REPORT.md) and [docs/IMPLEMENTATION_LOG.md](docs/IMPLEMENTATION_LOG.md)). Open items, including steps needed before deploying, are in [docs/KNOWN_ISSUES.md](docs/KNOWN_ISSUES.md).

## Documentation

| Topic | Document |
|---|---|
| How it is built | [Architecture](docs/ARCHITECTURE.md) · [Design system](docs/DESIGN_SYSTEM.md) |
| API | [API reference](docs/API.md) (every endpoint, checked by a test) |
| Data | [Database schema](docs/DATABASE.md) · [Migrations](docs/MIGRATION.md) |
| Security | [Authentication and authorization](docs/AUTH.md) · [Business decisions and permission matrix](docs/DECISIONS.md) |
| Running it | [Deployment on Render, Vercel and Atlas](docs/DEPLOYMENT.md) · [Deployment on your own server](docs/DEPLOYMENT_LOCAL.md) (Nginx, MongoDB) · [Email notifications](docs/NOTIFICATIONS.md) · [Troubleshooting](docs/TROUBLESHOOTING.md) |
| Quality | [Testing guide](docs/TESTING.md) · [Test execution report](docs/TEST_REPORT.md) · [Fixed issues](docs/FIXED_ISSUES.md) · [Known issues](docs/KNOWN_ISSUES.md) · [Dev test data](docs/TEST_DATA.md) |
| Working on it | [Contributing](CONTRIBUTING.md) · [Implementation log](docs/IMPLEMENTATION_LOG.md) · [Audit report](docs/AUDIT_REPORT.md) |
| Using it | User manuals, one PDF per role: [Admin](manuals/admin_manual.pdf), [Faculty](manuals/faculty_manual.pdf), [CSEA](manuals/csea_manual.pdf), [Student Rep](manuals/student_rep_manual.pdf). To rebuild them, see [CONTRIBUTING](CONTRIBUTING.md#user-manuals). |

## Features

- **Academic booking:** any facility, by class period: classrooms, labs, projectors, halls and the types the admin adds. A slot can be used only once, until 5 minutes before the period starts, and within 60 days (today plus the next 6 days for student reps; no limit for admins). All dates use India time (IST).
- **Class timetables:** the student reps of a class, or the admin, fill in its weekly classes from dropdowns. Each class reserves its room, and a projector if needed, every week of the semester. Reps also reserve extra classes on one date here; a hall needs the admin's approval. Reps, the faculty member or the admin can free a single date.
- **Event booking:** any facility for a time range, with a supporting PDF. Admins and faculty book directly; CSEA sends a request, which the admin accepts or rejects. Accepted bookings get a PDF receipt.
- **Pending counts:** every booking page shows how many requests wait for a slot.
- **Academic setup:** semesters, programs with years and batches, courses, holidays and special working Saturdays
- **Users:** JWT login, registration one by one or from CSV, several student reps per class, password change, reset by an emailed link, and admin reset
- **Email notifications:** requests and decisions, freed classes and bookings, holidays on booked dates, account and password changes ([who gets what](docs/NOTIFICATIONS.md))
- **Home page:** a summary per role with shortcuts · **History:** every booking, event and request, with CSV export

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
    services/          booking rules, class timetables, calendar, hall workflow, accounts, facilities
    validators/        request schemas (zod) for every endpoint
  scripts/             maintenance scripts (dry-run by default)
  tests/               unit/ and integration/ tests
frontend/
  src/
    App.jsx            router: login page, sign-in and role guards, one layout for all pages
    app/               routes.js (every page: path, roles, menu entry), AuthProvider, ErrorBoundary
    components/        layout/ (AppLayout: header + menu, PageHeader) and ui/ (Button, toast +
                       confirm dialog, loading/error/empty states, DataTable, StatusBadge, date picker)
    features/          one folder per area: auth, home, booking, timetable, requests, admin; each has its
                       pages and an api.js with the calls it makes
    hooks/useApi.js    loading / error / data / reload for a page's requests
    lib/               apiClient (axios + 401 handling), session storage, campus (IST) dates,
                       error messages, CSV/PDF helpers
    constants/         roles and period times
    test/              test setup and renderPage() helper
e2e/                   Playwright end-to-end tests: support/ (servers, shifted clock, API seeding), tests/
deploy/                Nginx site and systemd service for your own server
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
| `HOST` | no | Address to listen on; default all. `127.0.0.1` behind Nginx on the same machine. |
| `TRUST_PROXY` | no | Number of proxies in front of the app. Defaults to `1` in production. |
| `MAIL_USER`, `MAIL_PASS` | no | Gmail address and [App Password](docs/NOTIFICATIONS.md#setting-it-up) (not the account password). Email is off when either is empty. |
| `ADMIN_USERID`, `ADMIN_PASSWORD`, `ADMIN_EMAIL` | no | Creates the first admin when no admin exists. All three or none. There is no default password. |
| `ADMIN_NAME` | no | That admin's name (default `Administrator`) |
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

Render (backend), Vercel (frontend) and MongoDB Atlas, step by step, including the data migrations for an existing database and a smoke check: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). On your own Ubuntu server with Nginx and MongoDB: [docs/DEPLOYMENT_LOCAL.md](docs/DEPLOYMENT_LOCAL.md).

## User roles

| Role | Intended use |
|---|---|
| Admin | Users, facilities, academic setup and every class timetable; decides requests; books anything directly; frees any slot. |
| CSEA | Requests any facility for events, with a PDF |
| Faculty | Books any facility directly, for classes (by period) and for events (with a PDF); frees the classes they teach |
| Student Representative | Keeps their class's timetable, which reserves its facilities; extra classes for today and the next 6 days; requests halls for classes |

The server enforces these permissions (and the UI follows them). The full role-by-role matrix is in [docs/DECISIONS.md](docs/DECISIONS.md). Requests always act as the signed-in user, and non-admins only see their own requests, history and profile.

## Maintenance scripts

`backend/scripts/migrate-class-timetables.js` moves a database of an earlier version to class timetables, and `migrate-event-bookings.js` then turns its hall requests into event bookings (see [docs/MIGRATION.md](docs/MIGRATION.md)). Both are a dry run by default.

`backend/scripts/api-smoke.js` checks every endpoint against a **running** backend and its real database. It signs in as the `ADMIN_*` account, creates its own records (`zt_*` users, everything else `ZT …`), runs every role's workflows plus every role against every endpoint, then deletes what it created and confirms nothing tagged is left. Start the server with mail off, then run the script:

```bash
cd backend && MAIL_USER= MAIL_PASS= npm run dev
```

```bash
cd backend && node scripts/api-smoke.js http://localhost:8080
```

It refuses a production configuration unless `--allow-production` is passed.

`backend/scripts/seed-dev.js` clears the **development** database (keeping the admin account) and loads test data through the API: programs, courses, a semester, users for every role, facilities, class timetables, bookings, events and requests. What it loads, and the sign-ins, are in [docs/TEST_DATA.md](docs/TEST_DATA.md). It is a dry run unless `--confirm` is passed, and refuses production.

## Troubleshooting

Startup errors, CORS, sign-in messages, booking messages, email and test problems: [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md): workflow, the rules every change follows, and code style.

## License

Developed for academic and learning purposes.
