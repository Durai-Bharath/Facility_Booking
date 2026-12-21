# Facility Booking Management System: Technical Audit and Re-engineering Roadmap

| | |
|---|---|
| Date | 2026-12-21 |
| Scope | Whole repository: `backend/`, `frontend/`, root scripts, docs, configuration |
| Method | Read every source file by hand. Ran the frontend lint and production build, `npm audit` on both packages, and `node --check` on the backend. Ran a copy of the backend against a throwaway MongoDB container (never the configured database) to confirm the main security and booking defects. |
| Source changes | **None.** The only new file is this report. |

Every issue is labelled with how it was established:

- **[Verified]**: reproduced by running the code (the HTTP requests and responses are in Appendix A).
- **[Code]**: found by reading the code but not run.
- **[Ambiguity]**: a business rule is unclear and needs your decision before anything changes (Section 9).

---

## 1. Executive summary

The application works on the happy path, but it is **not safe to run as a multi-user system yet**. The five most serious findings:

1. **Users can act as anyone else.** Every booking, freeing and request endpoint takes `userId` from the request body instead of the login token. A logged-in *student* can book, free or file requests in a faculty member's name. [Verified]
2. **No double-booking prevention on the main booking path.** Two faculty members booked the same room for the same period and both got "Facility booked successfully". Two overlapping hall requests could also both be approved. [Verified]
3. **Role permissions exist only in the UI.** Apart from admin-only routes, the backend checks only that a user is logged in. The roles listed in the README (for example "Student: view only") aren't enforced on the server. [Verified]
4. **Local development connects to the production database.** `server.js` always uses `MONGODB_PROD_URI`, and `MONGODB_DEV_URI` is never read. Running `npm run dev`, or any future test run, uses live data. The repo also ships a script (`drop_enrollments.js`) that drops a collection. [Code]
5. **Credentials are on disk in plain text.** `backend/.env` holds what look like live Atlas URIs, a Gmail app password and the JWT secret. `users.txt` lists default passwords, and the server prints the admin password to the log at startup. [Verified for the log; Code for the rest]

Beyond these, the codebase has **two parallel booking systems** that store data differently. It has no layering: business logic sits inside route handlers and `server.js`. The frontend has no shared auth state or layout, and it uses `alert()`/`confirm()` everywhere. **There are no tests at all**, and `npm run lint` fails before it checks anything.

The tech stack itself is appropriate and should be **kept**. The problems are structure, correctness and security, not technology choice.

---

## 2. Existing architecture

### 2.1 Layout

```
Facility_Booking/
├── backend/                 Express 5 + Mongoose 8 (CommonJS)
│   ├── server.js            app setup + auth, users, timetable, booking-history routes + DB start + admin seeding (360 lines)
│   ├── utils.js             date helpers, weektable generation, propagation (270 lines)
│   ├── middleware/auth.js   JWT verify + adminOnly
│   ├── models/              11 Mongoose models
│   ├── routes/              8 routers (all logic inside handlers)
│   └── drop_enrollments.js  ad-hoc destructive script
├── frontend/                React 19 + Vite 6 + Tailwind 3 + React Router 7 + Axios
│   └── src/
│       ├── App.jsx          routes + ProtectedRoute + user state
│       ├── utils/api.js     axios instance + token interceptor
│       ├── components/      Banner, Sidebar (503 lines), LoadingSpinner
│       └── pages/           10 pages + 7 admin pages (113–679 lines each)
├── manuals/*.pdf            per-role user manuals (generated)
├── generate_manuals.py      manual generator (hard-coded Windows path)
└── users.txt                default credentials table
```

About 7,000 lines of hand-written source. The project is **not a git repository**, so there is no history and no safety net for refactoring.

### 2.2 Data model (as implemented)

| Collection | Key fields | Notes |
|---|---|---|
| `users` | `userId` (unique string), `password` (bcrypt), `role` enum, `email` | No name or active flag. Other collections reference users by the `userId` **string**, except `BookingHistory`, which uses `ObjectId`. |
| `facilities` | `name` (unique), `type` ∈ room/lab/projector/hall, `bookable` | `free` and `bookedBy` are never used. Bookings refer to facilities **by name string**, so deleting or renaming a facility leaves dangling references. |
| `timetables` + `periods` | faculty's recurring 5×8 grid. `Timetable.periods` = array of `Period` ObjectIds | Re-uploading a timetable orphans the old `Period` docs. |
| `enrollments` | one document per faculty: `courses[] {courseCode, courseName, lab, studentReps[], students[]}` | Members are userId strings with no existence check. |
| `weektables` | **per-user, per-week** copy of 40 periods with `roomNo/lab/projector/free` | This is the real booking store for Mon–Fri. No index on `{userId, weekStart}`. |
| `bookinghistories` | audit log, plus the **source of truth for Saturday bookings** | Mixes two responsibilities. |
| `hallrequests`, `auditoriumrequests` | request + embedded PDF buffer + `status` string | `status` has no enum. `date`/`startTime` are strings. PDFs are stored inside the documents. |
| `holidaydays`, `specialworkingdays` | `YYYY-MM-DD` strings | `followsDay` is stored but never used. |

### 2.3 How booking actually works

- A faculty member's **Timetable** is copied into a **Weektable** for that faculty and for every enrolled student and rep, for the current week plus four more weeks. This happens at server start, on every user registration, and on demand from an admin.
- **Booking a facility** writes into the booker's Weektable slot. `propagatePeriodUpdate` then copies the change into the Weektable of every member of every course with the same `courseCode`.
- **Availability** is computed by loading *every* Weektable for the week and scanning all of their periods.
- **Halls and the auditorium** use a separate request → approve flow stored in their own collections.
- **Saturdays** ("special working days") bypass Weektables completely and use `BookingHistory` as the booking store.

There are **two separate booking APIs** for the same thing:

| Flow | UI page | Endpoints | Date model |
|---|---|---|---|
| Period-wise "today" | `/booking` → `/rooms`, `/projectorlisting` (student rep only) | `GET /rooms,/labs,/projectors`, `POST /book-room,/book-lab,/book-projector,/free-period/:id` | `periodId` in the **current week only** |
| Facility-wise by date | `/facilitywiseBooking` (faculty, secretary, rep) | `GET /admin/usage-status`, `POST /faculty/facilities/book` | Any date that has a Weektable, or a special Saturday |

`GET /faculty/facilities/available` is used only by `PeriodwiseBooking.jsx`, which no route points to (dead code).

### 2.4 Effective role permissions (as implemented)

"UI" means the sidebar and route guard. "API" means what the server actually enforces.

| Capability | Admin | Secretary | Faculty | Student rep | Student | API enforcement |
|---|---|---|---|---|---|---|
| Facility-wise booking (rooms, labs, projectors) | – | UI ✔ | UI ✔ | UI ✔ (7-day window) | – | **any logged-in user, any `userId`** |
| Today's periods: book or free | – | – | – (route blocks) | UI ✔ | read-only | **any logged-in user, any `userId`** |
| Hall request | – | UI ✔ | UI ✔ (UI: 60 days) | UI ✔ (7 days) | – | **any logged-in user**. Only the rep's 7-day limit is enforced. |
| Auditorium request | – | UI ✔ | – | – | – | **any logged-in user** |
| Approve or reject hall/auditorium | UI ✔ | – | – | – | – | admin only |
| View *all* users' hall/auditorium requests and PDFs | – | – | – | – | – | **any logged-in user** |
| View all booking history | UI ✔ | – | – | – | – | **any logged-in user** |
| Messages (own request outcomes) | – | UI ✔ | UI ✔ | UI ✔ | route ✔, not in nav | n/a |
| Users, facilities, enrollment, timetable, holidays | UI ✔ | – | – | – | – | admin only ✔ |

Conflicts with the README: the README says **Secretary approves** hall and auditorium requests, but the code allows only **Admin**. The README says faculty do "timetable management", but only admin can edit timetables. → Section 9, questions Q1–Q2.

---

## 3. Existing features and workflows

| Feature | Status | Main defects |
|---|---|---|
| Login / logout | Works | A failed login triggers the global 401 handler, which reloads the page, so the "Invalid userId or password" message is probably lost [Code]. The sidebar's Sign Out doesn't clear React state [Code]. |
| Classroom/lab booking (both flows) | Works on the happy path | No conflict check, identity spoofing, wrong `usageDate` (see Section 4) |
| Projector booking | Works | Projector usage on a "free" period is invisible to the usage map, so double-booking is possible |
| Free a period | Works | Anyone can free anyone's period, including a timetabled class. The change spreads to whole course groups. |
| Hall request → approve | Works | Overlapping requests can both be approved. No time validation. Status transitions aren't restricted. |
| Auditorium request → approve | Works | Venues are hard-coded in the frontend. No conflict check, no email, no 404 for an unknown id. |
| Booking messages | Works | Pending requests aren't shown. Five API calls where one would do. |
| Admin dashboard (usage by date, free a slot) | Works | Freeing a Saturday slot does nothing. Admin freeing doesn't propagate to course members, but user freeing does. |
| Booking history | Works | No pagination. Every user can read it. Regex injection. |
| Facilities CRUD | Works | No update other than `bookable`. Deleting doesn't check for existing bookings. |
| Users: register, bulk register, delete, bulk delete | Works | No password policy. Deletion is non-transactional and also deletes the audit history. Students of a deleted faculty member keep stale periods. |
| Enrollment | Works | Removing members doesn't regenerate their weektables. |
| Timetable editor | Works | No room/lab clash detection between faculty. Orphaned `Period` docs. |
| Holidays / special Saturdays / weektable generation | Works | `followsDay` is ignored. Weektables run out after five weeks unless the server restarts or an admin generates more. |
| Home page | **Placeholder** | Hard-coded "25 Available / 12 Available …" counts and "Book Now" buttons that do nothing |
| PDF receipt + email on hall approval | Works if mail is configured | Failures are swallowed silently (`.catch(() => {})`) |

---

## 4. Issues by severity

IDs are used in the roadmap. **C** = Critical, **H** = High, **M** = Medium, **L** = Low.

### 4.1 Critical

| ID | Issue | Where | Evidence |
|---|---|---|---|
| C1 | **Identity spoofing (IDOR).** All booking, free and request endpoints trust `req.body.userId` / `req.query.userId`. A student booked a room as `fac1` and freed `fac1`'s period. | `bookRoutes.js`, `facultyRoutes.js`, `hallRoutes.js`, `audiRoutes.js`, `server.js /weekperiod-details`, `enrollmentRoutes /courses` | [Verified] A1 #4–5 |
| C2 | **No conflict check when booking.** `POST /faculty/facilities/book` checks only the booker's *own* slot, so two users get the same room and period. `/book-room` and `/book-lab` don't check at all. Separate read-then-write steps would race even with a check. | `facultyRoutes.js:100`, `bookRoutes.js:44,88` | [Verified] A1 #1–3 |
| C3 | **Hall double approval.** Accepting a request doesn't re-check overlap with already-accepted requests, and a *rejected* request can be accepted later. Two overlapping events on the same hall both ended up `accepted`. | `hallRoutes.js:168` | [Verified] A2 |
| C4 | **Server-side role authorization is missing** for every non-admin feature (see the matrix in 2.4). Students can book, file hall and auditorium requests, and read everyone's requests and PDFs. | all non-admin routes | [Verified] A1, A2 |
| C5 | **Dev and test runs use the production database.** `MONGODB_DEV_URI` is ignored. `drop_enrollments.js` drops a collection, using an env var (`MONGODB_URI`) that doesn't exist. | `server.js:341`, `drop_enrollments.js` | [Code] |
| C6 | **Secrets and default credentials.** Real-looking Atlas URIs, a Gmail app password and a JWT secret sit in `backend/.env`. `users.txt` lists `admin123`/`pass123`. The admin password is printed at startup and falls back to `admin123` if unset. | `.env`, `users.txt`, `server.js:328-335` | [Verified] (startup log) |

### 4.2 High

| ID | Issue | Where | Evidence |
|---|---|---|---|
| H1 | Data exposure: any user can list all hall and auditorium requests, **including base64 PDFs**, read any user's email (`GET /users/:userId`), and read all booking history. | `hallRoutes`, `audiRoutes`, `server.js` | [Verified] A1 #6–7, A2 |
| H2 | No input validation layer. Malformed dates, `periodId`, slot numbers, `endTime < startTime` (hall), ObjectIds and request bodies all reach the database. | everywhere | [Verified] (hall request 15:00–09:00 accepted) |
| H3 | Internal errors leak. `details: err.message` appears in responses. Errors not handled in a route (for example multer's) return Express's HTML page **with a stack trace and server file paths**. | all routes, no error middleware | [Verified] A1 #10, A2 |
| H4 | NoSQL operator injection is possible through JSON bodies (for example `{"userId":{"$ne":null}}`) because `sanitizeFilter`/validation isn't used. Regex built from user input (`$regex: req.query.x`) gives 500s and is a ReDoS risk. | `server.js:59,123`, `hallRoutes.js:156` | [Verified] regex 500, [Code] operator injection |
| H5 | **Timezone-dependent business logic.** Week starts, "today", `setHours(0,0,0,0)` and `new Date(date)` all use the server's local zone. The deploy target (Render) runs in UTC while users are in IST, so week boundaries and "today" are off by 5.5 hours. The frontend also mixes `toISOString()` (UTC) with local dates. | `utils.js`, `BookingPage.jsx:12,59` | [Code] |
| H6 | Wrong audit data: period-wise bookings record `usageDate = today` instead of the period's actual date. | `bookRoutes.js:391,435,479,527` | [Verified] A1 #7 |
| H7 | Deleted users and changed roles keep access. The JWT is valid for 24 hours and `auth` never checks that the user still exists or still has that role. | `middleware/auth.js` | [Code] |
| H8 | Non-atomic multi-document writes: user cascade delete, timetable replace (`deleteOne` then `create`), booking plus propagation plus history. A failure halfway leaves inconsistent data. | `server.js:162,268`, `bookRoutes.js` | [Code] |
| H9 | The home page shows **fake numbers** and dead buttons to every role. | `HomePage.jsx:4-25,148+` | [Code] |
| H10 | **Zero automated tests.** `npm test` in the backend exits with an error. The frontend has no test script. | – | [Verified] |
| H11 | `npm run lint` crashes because `eslint.config.js` is ESM while `package.json` says `"type": "commonjs"`. Once worked around, lint reports 3 errors and 6 warnings (hook dependencies, `module` undefined, unused var). | `frontend/package.json` | [Verified] |
| H12 | Vulnerable dependencies (`npm audit`, production only). Frontend: 7 (5 high), including axios, react-router, dompurify (via jspdf). Backend: advisories rated critical/high for mongodb, proxy-addr, body-parser, multer, nodemailer. | lockfiles | [Verified] |
| H13 | Security middleware is missing: CORS is `*`, there's no `helmet`, no rate limiting (login can be brute-forced), and `X-Powered-By` is exposed. No required env vars are checked at startup (a missing `JWT_SECRET` → every login fails with a 500). | `server.js:31` | [Verified] (headers) |

### 4.3 Medium

| ID | Issue | Where |
|---|---|---|
| M1 | Two duplicate booking systems (period-wise and date-wise) plus a dead third (`/faculty/facilities/available` with `PeriodwiseBooking.jsx`). Saturday bookings live in a different store (`BookingHistory`). | routes, pages |
| M2 | No layering: business rules, persistence, mail and PDF generation all sit in route handlers and `server.js`. Helpers are duplicated: `localDateStr`, `parseLocalDate`, multer config ×2, PDF→base64 ×3, `PERIOD_TIMES` ×3 (two of them in the frontend). | backend, frontend |
| M3 | Course-group propagation matches **by `courseCode` across all faculty**, so a booking by one section's rep also changes another section that shares the course code. The fallback scans every weektable for the week. [Ambiguity Q7] | `utils.js:193` |
| M4 | Freeing a period clears the timetabled room/lab of a *class* for the whole course group. Whether "Free" means "cancel my extra booking" or "cancel the class" isn't defined. [Ambiguity Q3] | `bookRoutes.js:492` |
| M5 | Weektable merge after a timetable change is **by array index**, but `Period.find({_id:{$in}})` returns documents in no guaranteed order, so periods can shift to the wrong slot. | `utils.js:69,177` |
| M6 | Stale derived data: removing enrollment members, or deleting a faculty user, doesn't regenerate the affected students' weektables. | `enrollmentRoutes.js`, `server.js:162` |
| M7 | Admin "free slot" for a Saturday writes nothing to Weektables and adds a `free:true` history row, so the Saturday booking still blocks the slot. Admin freeing doesn't propagate to the group, but user freeing does. | `adminRoutes.js:418` |
| M8 | Performance: availability and usage load **all weektables** for the week. Startup runs users × 5 sequential queries, repeated on every registration. Request lists embed every PDF as base64. There's no pagination on history or users, and no index on `weektables {userId, weekStart}`, `hallrequests {hallName,date,status}`, or `bookinghistories {usageDate, periodId}`. | utils, routes, models |
| M9 | Inconsistent API responses (`{error}`, `{message}`, `{success}`, raw arrays) and inconsistent URLs (`/Facilities` vs `/facilities`, `/allFacilities`, POST for status updates, `/hall-request` vs `/audi-request`). | routes |
| M10 | Frontend state: there's no auth context. `user` is read from `localStorage` in about 12 places, sometimes at module load (`PeriodwiseBooking.jsx:6`). Sidebar Sign Out leaves App state logged in. Data is passed between pages through `location.state`, so a page refresh breaks the flow. | `App.jsx`, `Sidebar.jsx`, pages |
| M11 | No layout component: every page renders `<Banner/><Sidebar/>`, so the sidebar remounts **open, with a page-blocking overlay** on every navigation. | all pages |
| M12 | About 30 uses of `alert()`/`window.confirm()`. Many `.catch(() => setX([]))` handlers make API failures look like empty data. `BookingPage` polls every 30 seconds and shows the full spinner each time. | pages |
| M13 | Accessibility: icon-only buttons with no labels (☰), status shown by colour alone (red/green), form labels not linked to inputs, no focus management in dialogs, emoji used as icons, unclear tab order on the hall slot grid. | components, pages |
| M14 | Inconsistent visual design: two palettes (beige/brown Tailwind theme vs slate/blue/indigo on Home, Login, Register, Sidebar), heavy gradients and shadows, components with each class name on its own blank-line-separated line (Sidebar is 503 lines). | frontend |
| M15 | Hall and auditorium time slots are compared as strings, and nothing checks that they're zero-padded `HH:MM` (works only by convention). | `hallRoutes.js` |
| M16 | The auditorium list is hard-coded in the frontend (`Vivekananda`, `Tag`), so it isn't managed under Facilities. | `AuditoriumRequest.jsx:6` |
| M17 | Users can't see their **pending** requests or withdraw them; only an admin can set `withdrawn`. [Ambiguity Q6] | `Messages.jsx`, `hallRoutes.js` |

### 4.4 Low

| ID | Issue |
|---|---|
| L1 | Unused dependencies: `framer-motion` and `node-schedule` (frontend), `node-schedule` (backend). Unused assets: `hall.png` (8.6 MB), probably `App.css`. Unused model fields: `Facility.free` and `bookedBy`. |
| L2 | The production bundle is one 958 kB JS chunk, with no route-level code splitting. `jspdf` pulls in `html2canvas` and `dompurify`. |
| L3 | Naming is inconsistent: `audiRoutes`, `Requestspage`, `Historypage`, `FacilitywiseBooking` vs `FacilityWiseBooking`, mixed `type: commonjs` in the frontend, and leftover "fix typo here" comments. |
| L4 | The README is inconsistent about ports (5000 / 8080), whether `VITE_BACKEND_URL` includes `/api`, and the Vite proxy target. There's no `.env.example`. `generate_manuals.py` has a hard-coded Windows path. |
| L5 | `.DS_Store` is in the repo. No `engines` field. No Prettier/EditorConfig. No backend linting. |
| L6 | `getTodayDayNumber` maps Sunday to Monday. `isFutureOrToday` builds the date in UTC. |
| L7 | Email failures are swallowed with no log line (`hallRoutes.js:193`). |

---

## 5. Recommended improvements (by concern)

- **Identity and authorization:** derive the acting user from `req.user` only. Add an `authorize(...roles)` middleware driven by one **permission map** shared in meaning with the frontend route config. Add ownership checks ("own requests only unless admin or approver"). Re-load the user in `auth` (one indexed lookup), or keep tokens short-lived, so deleted users and role changes take effect.
- **Booking integrity:** make "one booking per facility per date per period" a **database guarantee**, not a read-then-write check (Section 6.3). Make hall approval an atomic compare-and-set with an overlap check. Add an explicit status state machine: `pending → accepted | rejected | withdrawn`, `accepted → withdrawn`.
- **Validation:** one schema per endpoint (body, query, params) using **zod**. It's small and dependency-free, and the frontend can reuse the same rules. Unknown fields are rejected, which also blocks operator injection. Escape regex input.
- **Errors:** an `AppError` class, async-safe controllers (Express 5 already forwards rejections), and one error middleware that emits `{ error: { code, message, details? } }`, never stack traces. Data responses use `{ data, meta? }`.
- **Config:** a single `config` module that validates env at startup and fails fast. Separate `MONGODB_URI` per environment (dev, test, prod), with **tests on their own database**. Remove the admin password from logs and the default-password fallback. Ship `.env.example`.
- **Time:** treat dates as `YYYY-MM-DD` strings and compute in a fixed zone (`Asia/Kolkata`, from config) everywhere, on both server and client.
- **Frontend:** `AuthProvider`, a single route config (path, roles, nav label, lazy component) that generates both routes and the sidebar, an `AppLayout` with persistent navigation, per-feature API modules, a small `useAsync`/`useApi` hook, a toast and `ConfirmDialog` instead of `alert`/`confirm`, and an error boundary.
- **Design system:** tokens in `tailwind.config.js` (one primary, neutrals, semantic success/warn/danger), plus a minimal component set (Button, Input, Select, Field, Card, Table, Modal, Badge, EmptyState, ErrorState, Skeleton, PageHeader). Status shown with icon and text as well as colour.
- **Performance:** add indexes, stop embedding PDFs in lists (use a `GET /requests/:id/document` download endpoint), paginate history and users, lazy-load routes, drop unused dependencies and assets.

---

## 6. Proposed target architecture

The stack stays the same. New dependencies are limited to ones with a clear purpose: `zod` (validation), `helmet`, `express-rate-limit`, and the test tooling in 6.4.

### 6.1 Backend

```
backend/
├── src/
│   ├── app.js                 builds the Express app (no listen): security mw, routes, error mw. Testable with Supertest.
│   ├── server.js              loads config, connects DB, seeds, listens, graceful shutdown
│   ├── config/index.js        env parsing + validation (zod), TZ, CORS origins
│   ├── db/                    connect, indexes, seed (admin from env only, no logging of secrets)
│   ├── middleware/            authenticate, authorize(roles), validate(schema), errorHandler, notFound, rateLimit, upload (single multer config)
│   ├── modules/               one folder per domain, each: *.routes.js, *.controller.js, *.service.js, *.schema.js
│   │   ├── auth/  users/  facilities/  bookings/  requests/ (hall + auditorium)
│   │   ├── academic/ (timetable, enrollment, weektable generation)
│   │   └── calendar/ (holidays, special days)
│   ├── models/                Mongoose schemas with enums, indexes, timestamps
│   ├── lib/                   dates (TZ-aware), mailer, pdf receipt, AppError, logger, regex escape
│   └── constants/             roles, permissions, period times, statuses
├── scripts/                   explicit, documented maintenance scripts (dry-run by default)
└── tests/                     unit/ integration/ fixtures/
```

Controllers handle HTTP only. Services hold the business rules and accept plain arguments (including the acting user), so they can be unit-tested without HTTP. A repository layer is **not** proposed: Mongoose models are thin enough, and another layer would be over-engineering.

**API compatibility:** existing URLs are kept, with request and response shapes unchanged, until the frontend moves to the new endpoints in the same phase. `userId` in bodies is then ignored (the token wins). No mobile or third-party clients are known; if there are any, tell me (Q12).

### 6.2 Frontend

```
frontend/src/
├── app/            App.jsx, routes.jsx (single route+nav+roles config), AuthProvider, AppLayout, ErrorBoundary
├── components/ui/  Button, Input, Select, Field, Card, Table, Modal, ConfirmDialog, Badge, Toast, EmptyState, ErrorState, Skeleton, PageHeader
├── components/layout/ Sidebar, Topbar, Breadcrumbs
├── features/       auth/ bookings/ halls/ auditorium/ requests/ history/ admin-users/ admin-facilities/ admin-academic/ admin-calendar/ dashboard/
│                   each: pages/, components/, api.js, hooks.js
├── lib/            apiClient (axios + error normalization + 401 handling that skips /login), dates (TZ), validation
└── constants/      roles, period times
```

### 6.3 Data model change for booking integrity (needs your approval)

The core problem is that a booking exists only as copied fields inside many per-user Weektables, so the database can't enforce uniqueness. Two options:

- **Option A (recommended, least disruptive):** add a `reservations` collection `{ facilityId, facilityName, type, date: 'YYYY-MM-DD', periodNo, bookedBy, courseCode, createdAt }` with a **unique index on `{facilityId, date, periodNo}`**. Every booking first inserts a reservation; a duplicate-key error means 409 Conflict, which also handles concurrent requests correctly. Weektables stay as the per-user timetable view and are updated after the reservation succeeds. Saturdays use the same collection, so `BookingHistory` goes back to being audit-only. Availability becomes one indexed query instead of a scan of every weektable.
- **Option B (cleaner, bigger):** remove the per-user Weektable copies and compute each user's week view from Timetable + Enrollment + Reservations when it's read. This removes the propagation code and the stale-data bugs (M3, M5, M6), but it's a larger rewrite and migration.

Both need a **one-off migration** that derives reservations from existing weektables and Saturday history. It would run first as a dry-run report, only after a backup of the database, and the data must be checked for existing double bookings before the unique index can be created.

### 6.4 Testing stack

| Level | Tool | Why |
|---|---|---|
| Backend unit + integration | **Vitest** + **Supertest** + **mongodb-memory-server** | One runner for both packages. Supertest drives `app.js` without a port. The in-memory MongoDB supports transactions (replica-set mode) and never touches Atlas. |
| Frontend unit / component | **Vitest** + **React Testing Library** + `@testing-library/user-event` | Native to Vite |
| End-to-end | **Playwright** | Real browser + real backend + a seeded MongoDB in Docker (`docker compose -f docker-compose.test.yml`) |

Jest isn't added, to avoid two overlapping runners.

---

## 7. Phase-wise implementation roadmap

Each phase ends with a **gate**: tests pass, lint passes, production build succeeds, the changed files are reviewed, the app still runs, and `docs/IMPLEMENTATION_LOG.md` is updated. Phases are commit-sized and run in order. Business-rule changes wait for the answers in Section 9.

| # | Phase | Contents | Fixes | Needs |
|---|---|---|---|---|
| 0 | **Safety net** | `git init` + baseline commit of the untouched code. `.env.example` for both packages. Separate dev and test DB URIs (no code path to prod from dev). Move `users.txt`/`drop_enrollments.js` out of the code path. You rotate the Atlas, Gmail and JWT secrets. | C5, C6, L4 | Your OK; you rotate secrets |
| 1 | **Foundation** | Backend: `app.js`/`server.js` split, config + env validation, error middleware + `AppError`, response format, helmet/CORS allowlist/login rate limit, logger, shared helpers (dates in IST, upload, PDF). Tooling: fix ESLint, add backend ESLint + Prettier, Vitest + Supertest + memory-server harness, first smoke tests. | H3, H11, H13, M2 (part), L5 | – |
| 2 | **Security & authorization** | `authorize()` + permission map. Identity from token. Ownership checks. zod schemas on every endpoint. `sanitizeFilter` + regex escaping. Remove PDFs and emails from unauthorized responses. User re-check in `auth`. Remove the startup password log. **Role-matrix integration tests** (every role × every endpoint). | C1, C4, H1, H2, H4, H7 | Q1, Q2, Q5 answered |
| 3 | **Booking & approval correctness** | Reservation model (6.3), atomic booking, 409 on conflict, concurrency tests. Hall approval as atomic compare-and-set + state machine. Auditorium conflicts. Correct `usageDate`. Saturday unification. Indexes. Transactions for multi-document writes. Fix weektable merge order and stale regeneration. Data migration script (dry-run first). | C2, C3, H5, H6, H8, M3–M8, M15, M17 | Q3, Q4, Q6–Q10 answered; your OK on Option A/B and the migration |
| 4 | **Frontend architecture** | AuthProvider, route config → routes + nav, AppLayout, feature API modules, `useApi`, toast/ConfirmDialog, error boundary, 401 handling that keeps the login error. Switch to the new endpoints. Remove dead code and unused dependencies. Lazy-load routes. | M10–M12, L1, L2, L6 | – |
| 5 | **Design system & UI/UX** | Tokens + UI components. Redesign every page: clear page titles, role-based nav, real home page (Q11), period grid and slot picker readable on mobile, tables that collapse to cards on small screens, loading/empty/error/success states, WCAG 2.2 AA pass (keyboard, focus, contrast, labels). | H9, M13, M14, M16 | Q11 answered |
| 6 | **Test completion** | Unit tests (services, date utilities, validators, hooks, components). Integration tests for all endpoints. Playwright E2E for auth, booking + conflict, hall/auditorium approval, user management, timetable/enrollment, and the role-access matrix. | H10 | Docker available locally ✔ |
| 7 | **Performance & dependencies** | Pagination, PDF download endpoint, query/index review with `explain()`, bundle check, `npm audit` fixes (major upgrades tested separately). | M8, H12, L2 | – |
| 8 | **Documentation & release** | README, ARCHITECTURE, API reference, DB schema, auth model, testing guide, deployment (Vercel/Render/Atlas), troubleshooting, CONTRIBUTING, test execution report, fixed-issues list, known-issues list, regenerated user manuals if behaviour changed. | L4 | – |

Phases 0–1 change no business behaviour and can start as soon as you approve. Phase 2 changes who can do what, so it needs Q1/Q2/Q5. Phase 3 needs the remaining answers and the migration decision.

---

## 8. Refactoring strategy and risk control

- **Incremental, not a rewrite:** move code module by module (auth → facilities → bookings → requests → academic → admin). Each move is covered by integration tests written **against the current behaviour first**, then changed on purpose where a defect is being fixed.
- **Production data:** no index, schema or migration change touches Atlas without (1) a `mongodump` backup, (2) a dry-run report, and (3) your explicit go-ahead. Index creation is preceded by a duplicate check.
- **Backward compatibility:** keep the existing endpoints until the frontend is switched in the same phase, then remove them. API changes are listed in the implementation log.
- **Verification evidence:** test output is kept in `docs/TEST_REPORT.md`. Nothing is reported as working unless it was run.

---

## 9. Business questions needing your decision

> **Update 2026-12-21:** Q1, Q2, Q3 and Q5 have been answered. See [DECISIONS.md](DECISIONS.md) for the agreed rules and the resulting permission matrix.

| # | Question | Why it matters | Current code |
|---|---|---|---|
| Q1 | **Who approves hall and auditorium requests: Admin, Secretary, or both?** | The README and code disagree | Admin only |
| Q2 | **Exactly which roles may: (a) book rooms/labs/projectors, (b) request halls, (c) request the auditorium, (d) see the "today's periods" page?** Should **students** book anything? Should **faculty** get the today's-periods page? | Defines the server permission map | See matrix 2.4 |
| Q3 | **What does "Free" on a period mean?** Release only an extra booking the user made, or also cancel a timetabled class (and its room) for the whole course group? Who may do it: only the booker, the course's faculty, the course's reps? | Currently anyone can free anything | Clears the room/lab/projector for the whole group |
| Q4 | **Booking windows:** student rep 7 days (enforced). What about faculty and secretary: unlimited, or 60 days as the hall UI suggests? Can bookings be made for past periods earlier today? | Validation rules | Rep 7 days on the server. Others unlimited on the server, 60 days in the hall UI. |
| Q5 | Should non-admin users see **only their own** requests and booking history, and not other users' emails? (Recommended: yes.) | Privacy | Everyone sees everything |
| Q6 | Can requesters **withdraw** their own pending (or accepted) hall/auditorium requests? Should users see **pending** requests in Messages? | Workflow | Admin-only withdraw. Pending not shown. |
| Q7 | Can two faculty members teach the **same course code** to different sections? If so, should a booking propagate only within the booker's own faculty and section? | Propagation scope | Propagates across all faculty with that code |
| Q8 | Should a special Saturday with `followsDay` set use that weekday's timetable? | The field is stored but ignored | Saturday is treated as having no timetable |
| Q9 | Should the **timetable editor block** assigning the same room or lab to two faculty in the same period? | Clash detection | No check |
| Q10 | When a user is deleted, should their **booking history be kept** (anonymised) for auditing, and their future bookings released? | Audit integrity | History is deleted |
| Q11 | **Home page:** show real per-role information (for example today's bookings, pending requests, quick actions), or a simple role-based landing page? | Replaces the placeholder | Hard-coded counts |
| Q12 | Is there **production data** in Atlas today, and does any client other than this frontend call the API? | Migration and compatibility planning | Unknown |
| Q13 | Should auditoriums become managed **Facility** records (type `auditorium`) instead of the two hard-coded venues? | Admin manageability | Hard-coded in the UI |
| Q14 | Is a **self-service password change** (and/or admin password reset) expected? It isn't implemented now. | Scope (YAGNI unless wanted) | None |
| Q15 | Is the backend's deployment time zone fixed to IST, or must the app support other zones? | Date logic | Uses the server's local zone |

---

## Appendix A: Verification transcript (throwaway database)

Environment: a copy of the code in a scratch directory, `mongo:7` in Docker on a non-default port, test-only `.env`. Users `admin`, `fac1`, `fac2`, `sec1` (secretary), `stu1` (student). Monday 2026-12-21. The container and server were stopped afterwards.

**A1 – Booking, identity and data exposure**
```
1) fac1 books R101 Tue period 1           → {"message":"Facility booked successfully"}
2) fac2 books SAME R101 same period       → {"message":"Facility booked successfully"}
3) usage-status                           → R101 period 1 bookedBy fac1 AND fac2
4) stu1 (student) books as userId=fac1    → {"message":"Facility booked successfully"}
5) stu1 frees fac1's period 1-2           → {"success":true}
6) stu1 GET /users/fac2                   → {"userId":"fac2","role":"faculty","email":"f2@x.test"}
7) stu1 GET /booking-history              → full history of all users; usageDate = Mon for a Tue period
9) stu1 GET /booking-history?facilityName=(  → 500 "Could not fetch booking history"
10) admin PUT /facilities/notanid         → 400 with "Cast to ObjectId failed … model \"Facility\""
```

**A2 – Hall workflow and error handling**
```
fac1 submits two hall requests, H1 2026-12-23 10:00–11:00       → both accepted for review
stu1 (student) submits a hall request AS sec1 with 15:00–09:00  → {"success":true}
sec1 (secretary) approves                                       → 403 "Admin access required"
admin accepts request B, then request A (A auto-rejected by B)   → both {"success":true}
GET /hall-requests/slots H1 2026-12-23                           → EvA 10:00-11:00 AND EvB 10:00-11:00 (both accepted)
stu1 GET /hall-requests                                          → every user's requests (with PDF data)
upload text/plain as pdf                                         → HTML error page with stack trace and server file paths
GET /health response headers                                     → Access-Control-Allow-Origin: *, X-Powered-By: Express
startup log                                                      → "Default admin created → userId: admin / password: adminpass"
```

**A3 – Tooling**
```
frontend: npm run lint      → crashes (ESM config in a "type":"commonjs" package); after workaround: 9 problems (3 errors, 6 warnings)
frontend: vite build        → succeeds; single 958.56 kB JS chunk (warning > 500 kB)
frontend: npm audit --omit=dev → 7 vulnerabilities (2 moderate, 5 high)
backend:  node --check on all files → OK;  npm test → "Error: no test specified"
backend:  npm audit --omit=dev → advisories for mongodb, proxy-addr (critical), body-parser, multer, nodemailer (high)
```
