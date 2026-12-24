# Implementation Log

Changes made during re-engineering, phase by phase. Issue IDs (C1, H3, …) refer to [AUDIT_REPORT.md](AUDIT_REPORT.md).

---

## Phase 0: Safety net (2026-12-21)

| Change | Why | Issue | Verified by |
|---|---|---|---|
| Put the project under git. `main` holds an untouched baseline commit plus the audit report. Work happens on branches. | No history or rollback existed | – | `git log` |
| `.env` files and `users.txt` excluded from git (`.gitignore`); `.env.example` added for backend and frontend | Credentials must never be committed | C6 | `git ls-files` shows no secrets |
| Database selection: development uses `MONGODB_URI` or the legacy `MONGODB_DEV_URI` and **never** falls back to `MONGODB_PROD_URI`. Outside production, the server refuses to start if the URI equals the production URI. Tests never read `.env`. | `npm run dev` previously connected to production | C5 | Unit tests (`tests/unit/config.test.js`). The real `backend/.env` resolves to the dev cluster in development (checked without connecting). |
| `drop_enrollments.js` → `scripts/drop-enrollments.js`. Dry run by default; `--confirm` required; refuses production without `--allow-production`. It used an env var that didn't exist. | Destructive script with no safeguards | C5 | Code review |
| Startup no longer prints the admin password, and there is no `admin123` fallback. The first admin is created only from `ADMIN_*` env vars. | Credentials in logs | C6 | Integration tests (seed); live smoke log |

**Action for you:** rotate the MongoDB Atlas passwords, the Gmail App Password and `JWT_SECRET` currently in `backend/.env`, and change the passwords listed in `users.txt` on any real deployment.

---

## Phase 1: Foundation (2026-12-21)

### Backend structure

- Code moved to `backend/src/`. `backend/server.js` remains as a one-line entry point, so `node server.js` still works.
- `src/app.js` builds the Express app with no I/O, so tests drive it directly. `src/server.js` handles config → DB → seed → listen, plus graceful shutdown on SIGTERM/SIGINT.
- The inline routes from the old `server.js` were moved, with their logic unchanged, into `routes/authRoutes.js`, `userRoutes.js`, `timetableRoutes.js` and `bookingHistoryRoutes.js`. **All API paths are unchanged.**
- Shared modules replace duplicates: `lib/mailer.js` (2 copies before), `middleware/upload.js` (2 multer configs), `lib/receiptPdf.js`, and `parseLocalDate`/`localDateStr` in `utils.js` (3 copies).
- Unused dependency `node-schedule` removed from the backend.

### Configuration (`src/config`)

- Environment variables are validated with zod at startup. All problems are reported at once and the process exits. The config is immutable and passed to the app through `app.locals.config` (no hidden global `process.env` reads in request code).

### Error handling (`middleware/errorHandler.js`, `lib/AppError.js`)

- One central handler with a consistent body: `{ "error": "<message>", "code": "<CODE>", "details"?: [...] }`. `error` is still a string, so existing frontend code (`err.response.data.error`) keeps working.
- Mapped errors: Mongoose `CastError` → 400; `ValidationError` → 400 with field details; duplicate key → 409; Multer file too large → 413; wrong file type → 400; malformed JSON → 400; unknown route → JSON 404.
- Unexpected errors → `500 Internal server error`, logged server-side with the stack and **never** sent to the client. The 20 `details: err.message` leaks in route files (and 6 in the old `server.js`) were removed; those handlers now let errors reach the central handler.

### Security middleware

- `helmet` security headers; `X-Powered-By` removed.
- CORS restricted to `CORS_ORIGINS` (defaults to `http://localhost:5173` in development; required in production).
- Login rate limit: failed attempts per (IP, userId), 10 per 15 minutes by default, with successful logins not counted. Keying on userId too avoids locking out a whole campus behind one NAT address.
- `trust proxy` configurable, defaulting to 1 in production, so client IPs are right behind Render's proxy.

### Tooling and tests

- Backend: ESLint (flat config), Vitest + Supertest + mongodb-memory-server. `npm test` and `npm run lint` work.
- Frontend: ESLint fixed (`eslint.config.mjs`; Node globals for config files; one unused variable). Vitest + React Testing Library + jsdom. `npm test` works.
- `.editorconfig` added.

### Frontend configuration

- `utils/api.js`: `VITE_BACKEND_URL` falls back to `/api`, and the Vite dev proxy target is configurable (`VITE_DEV_PROXY_TARGET`, default `http://localhost:8080`; it was a stale `:5000`).

### Behaviour changes callers can notice

| Before | After |
|---|---|
| Unexpected server errors returned route-specific messages plus `details` (internal text) | `{"error":"Internal server error","code":"INTERNAL_ERROR"}` |
| Non-PDF or oversized upload → HTML 500 page with a stack trace | 400 `INVALID_FILE_TYPE` / 413 JSON |
| Duplicate facility name → 400 with the raw MongoDB message | 409 `A record with this name already exists` |
| Invalid id → 400 with a Mongoose cast message | 400 `Invalid value for _id` |
| Unknown route → Express HTML 404 | JSON 404 |
| `GET /health` → plain text | JSON `{status, database}`; 503 if the DB is disconnected |
| CORS `*` | Only configured origins |
| Unlimited login attempts | 429 after 10 failures per IP + userId in 15 minutes |
| Default port 5000 when `PORT` unset | 8080 (matches the existing `.env` and frontend docs) |
| Bulk register failure reason = raw error text | `Could not create user` |

### ⚠ Deployment action required

The production backend must have **`NODE_ENV=production`** and **`CORS_ORIGINS=<frontend URL>`** set (plus `MONGODB_URI` or `MONGODB_PROD_URI`, and `JWT_SECRET`). Without them the server now refuses to start and logs exactly what's missing, instead of silently running against an unintended database.

### Deliberately not done in this phase

- **No business-rule or authorization changes.** All the security defects in the audit (C1–C4, H1, H2, H4, H7) are still present and scheduled for Phase 2.
- **Time zone unchanged.** Forcing IST now would shift the `weekStart` keys of existing weektables in production and hide current bookings. It will be done with a migration in Phase 3 (H5, Q15).
- About 25 handlers with a bare `catch { res.status(500)… }` still swallow errors without logging. They're rewritten module by module in Phases 2–3.
- A request with no JSON body to handlers that destructure `req.body` gives a 500 instead of a 400. Fixed by request validation in Phase 2.
- Prettier was not introduced: reformatting the whole codebase now would bury the meaningful diffs. It will be applied to modules as they're rewritten.
- 6 `react-hooks/exhaustive-deps` lint warnings remain in pages that get rewritten in Phase 4. Adding the missing dependencies as-is would cause render loops (e.g. `today` is a new `Date` on every render).
- Vulnerable dependencies (backend 6, frontend 7, from `npm audit --omit=dev`) are addressed in Phase 7 with tested upgrades.

---

## Phase 2: Security and authorization (2026-12-21)

Implements the rules in [DECISIONS.md](DECISIONS.md) (Q1, Q2, Q3, Q5).

| Change | Why | Issue | Verified by |
|---|---|---|---|
| Permission map (`constants/roles.js`) + `authorize` / `requirePermission` / `adminOnly` middleware on **every** route | Roles were enforced only in the UI | C4 | `tests/integration/authorization.test.js`: 51 endpoints × 5 roles + unauthenticated (306 checks) |
| The acting user always comes from the token. `userId` in bodies is ignored; in queries it's honoured for admins only (`scopedUserId`). | Anyone could book, free or file requests as someone else | C1 | `security.test.js` "identity comes from the token"; live replay of the audit attacks |
| `auth` re-loads the user on each request (one indexed lookup) and uses the stored role | Deleted users and role changes stayed effective for up to 24 h | H7 | `security.test.js` "accounts are re-checked" |
| Non-admins see only their own hall/auditorium requests, request search and booking history. `/users/:id` is self or admin only. Hall availability (`/hall-requests/slots`) never includes PDFs. | Everyone could read everyone's requests, PDFs, history and emails | H1 | `security.test.js` "non-admins only see their own data" |
| **Free releases only the user's own bookings** (decided from booking history). Timetabled classes and other members' bookings → 403; a projector added to a class can be freed without removing the class room. | Anyone could free anything, including classes, for a whole course group | Q3, M4 | `security.test.js` "Free releases only bookings the user made" |
| zod request schemas for **every** endpoint (`validators/`), applied by `middleware/validate.js`. Body, query and params are typed and length-limited, unknown keys are dropped, and errors come back as 400 `VALIDATION_ERROR` with a readable first message plus `details`. | No validation; malformed input caused 500s or reached the DB; operator injection possible | H2, H4 | `security.test.js` "input validation"; role matrix (empty bodies → 400 for allowed roles) |
| Search regexes are escaped | `(` caused a 500; ReDoS risk | H4 | test + live replay |
| Bookings must name an existing, **bookable** facility; hall requests must name an existing bookable hall | Arbitrary names could be "booked" | H2 | `security.test.js` "booking rules" |
| Today's-page room/lab booking no longer overwrites a period that already has a room or lab (409), matching the date-based page | Booking over a class silently replaced its room | M4 | `security.test.js` |
| Today's-page bookings record the period's real date as `usageDate` (previously the booking day) | Wrong audit data; needed for ownership checks | H6 | covered by the ownership tests |
| Bulk registration validates each row (id characters, email, role, duplicates within the upload) and reports per-row reasons | Invalid rows were created or failed with raw errors | H2 | `security.test.js` |
| Weektable generation capped at 400 days ahead | An arbitrary far date ran users × weeks sequential inserts | M8 | `security.test.js` |
| Frontend: Faculty get the today's-periods page and auditorium requests; Secretary/Admin no longer see the today-page booking routes; Students no longer get Messages. The Free button shows the server's reason when refused. `utils/errors.js` reads `error` (or the legacy `message`) so validation messages show on the Register, Facilities and Auditorium pages. | DECISIONS.md Q2/Q3; new error format | – | `src/App.test.jsx`, `src/utils/errors.test.js` |

### API changes callers can notice

| Endpoint | Before | After |
|---|---|---|
| All non-admin endpoints | Any logged-in user | Roles per DECISIONS.md, otherwise 403 `FORBIDDEN` |
| Any endpoint, invalid input | Mixed 400/500, sometimes HTML | 400 `{ error: "<field> <message>", code: "VALIDATION_ERROR", details }` |
| `POST /register` duplicate | 400 `{ message }` | 409 `{ error, code: "DUPLICATE" }` |
| `POST /free-period/:id` | Cleared everything in the period | Clears only the caller's own bookings; returns `freed: [{ name, type }]`; 403 if none are theirs; 400 if nothing is booked |
| `GET /hall-requests`, `/audi-requests`, `/hall-requests/filter`, `/booking-history` | Everyone's | Own only (admins: all) |
| `GET /hall-requests/slots`, `/hall-requests/filter` | Included PDFs | No PDFs |
| `GET /Facilities` (all, incl. non-bookable) | Any user | Admin only |

### Still open after Phase 2

- **Double booking (C2, C3)** is still possible: availability and the booking write aren't atomic, and hall acceptance doesn't re-check accepted overlaps. These are the core of Phase 3 (reservation model with a unique index).
- Time zone (H5), non-atomic multi-document writes (H8), stale weektables (M5, M6), and course-code propagation across sections (M3, Q7): Phase 3.
- Login error message lost on failed login (401 interceptor reload), plus the 6 hook-dependency lint warnings: Phase 4.
- Vulnerable dependencies (H12): Phase 7.

---

## Phase 3: Booking and approval correctness (2026-12-21)

Implements the Phase 3 decisions in [DECISIONS.md](DECISIONS.md): Q4, Q6–Q10, Q12, Q15 and Option A.

### Architecture

| Change | Why | Issue | Verified by |
|---|---|---|---|
| New `reservations` collection: the single record of who uses which room, lab or projector, per date and period. **Unique index for bookings** on facility + date + period. | Availability was a scan of every user's weektable, and the check-then-write let two people book the same slot | C2 | `booking.test.js` "one booking per slot" (6 concurrent requests → one 200, five 409); live run with 5 parallel curl requests |
| Timetabled classes are materialised as `source: 'timetable'` reservations, kept out of the unique index so timetable clashes stay allowed (Q9). An admin "free" cancels a class for one date (`cancelledAt`). | Classes and bookings must share one availability check; admins need to cancel a single class date | C2, Q3 | "treats a timetabled class as occupying its room", "cancel a timetabled class for one date only" |
| `weektables` become a **cache rebuilt** from timetable + enrollment + reservations (`services/schedule.js`), instead of being edited in place and copied to other users | Copies went stale when timetables or enrollments changed, and the index-based merge kept removed classes | M3, M5, M6 | "updates every member's view when a timetable changes", "…a removed student's view…" |
| Business rules moved from routes into `services/` (`booking.js`, `schedule.js`, `requests.js`, `accounts.js`); routes only translate HTTP | Booking logic was duplicated across the two booking pages and the admin dashboard | Architecture | Both booking pages now call the same `book()`/`free()` |
| `lib/campusTime.js`: all dates are IST calendar strings; stored Dates are UTC midnight of the IST date. `utils.js` removed. | Week boundaries and "today" depended on the server's zone (UTC on Render) | H5, Q15 | `campusTime.test.js`; the full suite passes under `TZ=UTC`, `Asia/Kolkata` and `America/Los_Angeles` |
| `lib/lock.js`: short-lived named locks (a `locks` collection with a TTL index) | Accepting a hall request is check-then-write; two admins could accept overlapping requests | C3 | `requests.test.js` "never accepts two overlapping requests, even when accepted at the same moment"; live parallel run |
| Indexes: unique `weektables(userId, weekStart)`, request lookups, history by user; status enums on requests | Duplicate week views; unindexed scans; free-form statuses | M8, M15 | Migration test builds them on legacy data |

### Rules

| Rule | Decision | Verified by |
|---|---|---|
| Booking window: Faculty and Secretary 60 days, Student Rep 7 days (today plus 6), for rooms, labs, projectors, halls and the auditorium | Q4 | `booking.test.js`, `requests.test.js` |
| Only periods and events that haven't started (IST) | Q4b | "only books periods that have not started", "decides 'today' in IST…" |
| A booking spreads only to the booker's own faculty and that faculty's course members. An explicit course must be one of the user's own; if two faculty teach it, the UI sends `facultyId`. | Q7 | "course groups are per faculty" |
| Special Saturdays with `followsDay` run that weekday's classes; removing the day removes them and reports `bookingsKept` | Q8 | "special Saturdays follow their weekday" |
| Free releases only bookings with `bookedBy` = you, now read from the reservation instead of history | Q3 | `security.test.js` Free suite (unchanged, still passing) |
| Requests: accept/reject only while pending (409 otherwise); accepting re-checks overlaps under a lock and auto-rejects overlapping pending requests; requesters withdraw pending, or accepted until the event starts (`POST /hall-requests/:id/withdraw`, `/audi-requests/:id/withdraw`); new requests that overlap an accepted one get 409; auditorium overlaps are checked per venue | Q6, C3 | `requests.test.js` |
| Deleting a user keeps booking history (shown as "<id> (deleted)"), releases their future bookings, removes their future class reservations and withdraws their future pending/accepted requests | Q10 | "deleting a user" |
| Timetable save no longer orphans old `periods`, and returns `conflicts`: existing bookings that now clash with a class (not cancelled automatically) | H8 | "…reports clashing bookings" |

### Frontend

- `utils/campusTime.js` mirrors the server's IST rules. The today page, date-based pages, hall page and auditorium form offer only dates and periods the server accepts.
- Today's page: "Free my booking" appears only on your own bookings, the page shows "Booked by you", and started periods say so.
- Messages: shows pending, accepted, rejected and withdrawn requests (hall and, for Faculty/Secretary, auditorium), with a Withdraw button and a confirmation.
- Room/lab booking sends `facultyId` with the course (Q7).

### API changes callers can notice

| Endpoint | Before | After |
|---|---|---|
| Booking endpoints | Past periods and any future date accepted | 400 for started periods and beyond the window |
| `POST /hall-requests/:id/status`, `/audi-requests/:id/status` | Any status change, any time | Pending only (409 otherwise); accepting checks overlaps (409) |
| `POST /hall-request`, `/audi-request` | Overlap checked for halls only | Window rules; 409 on overlap with an accepted request (halls and auditorium) |
| New | – | `POST /hall-requests/:id/withdraw`, `POST /audi-requests/:id/withdraw` |
| `GET /audi-requests?status=` | pending/accepted/rejected | adds `withdrawn` |
| `GET /weekperiod-details` | Period fields | adds `facultyId`, `ownBookings` |
| `GET /enrollment/courses` | course fields | adds `facultyId` |
| `GET /admin/usage-status` | `bookedBy` | adds `source` (`booking`/`timetable`) and `courseCode` |
| `POST /timetable` | `{ success, timetable }` | adds `conflicts` |
| `POST /admin/free-slot-period` | `type`, `userId` required | Both optional (the reservation decides) |
| `GET /admin/available-week-dates` | Included past dates | From today on |
| `GET /admin/weektable-coverage` | Date object | `YYYY-MM-DD` |
| `DELETE /users/:id` | Deleted history and requests | Keeps history; releases/withdraws future items |

### Deliberately not done

- **MongoDB transactions.** They need a replica set, and local development and the test database are standalone. Instead the reservation is written first (it is the authority), and if updating the views fails the booking is rolled back. Views can always be rebuilt.
- **Timetable clash check in the editor** (Q9: not selected).
- Adding a **holiday** doesn't cancel bookings already made for that date, and removing a special Saturday keeps its bookings (counted in the response). Both are unchanged behaviour; see DECISIONS.md "Raised during Phase 3".
- The today's-periods page treats Saturday as a weekend even on a special working Saturday. The date-based pages handle special Saturdays. (Phase 4: the page now says so and links to Facility Booking; see below.)
- Frontend hook-dependency warnings (6) and the UI redesign: Phase 4 (warnings fixed) and Phase 5 (redesign).
- Dependency vulnerabilities: Phase 7.

### Deployment

Run the data migration once on existing databases: see [MIGRATION.md](MIGRATION.md).

## Phase 4: Frontend architecture (2026-12-21)

Goal: one way to sign in, route, load data and give feedback, used by every page. The look is
mostly unchanged; the visual redesign is Phase 5. Fixes audit issues M10, M11, M12, L1, L2 and the
frontend part of L6.

### Architecture

| What | Where | Replaces |
|---|---|---|
| Single source of the signed-in user (`useAuth()`); a 401 from any call signs out in-app and shows "Your session has expired" on the login page; login/logout in another tab applies here | `app/AuthProvider.jsx`, `app/auth.js`, `lib/session.js` | ~12 direct `localStorage` reads; Sidebar sign-out that left the app "logged in"; 401 → `window.location.href='/'` that also wiped the wrong-password message |
| Route config: path, roles, page title and menu entry per page; the router and the menu are both built from it | `app/routes.js` | Role checks duplicated in `App.jsx` and `Sidebar.jsx` |
| One layout (header, menu, main area, skip link, page title in the tab); menu fixed on wide screens, a drawer closed by default on small screens; error boundary per page | `components/layout/AppLayout.jsx`, `app/ErrorBoundary.jsx` | Banner + Sidebar rendered by every page; sidebar opening with a blocking overlay on every navigation |
| After signing in you return to the page you asked for | `App.jsx` (`RequireSignIn`, `SignedOutOnly`) | Always sent to /home |
| API calls per feature (`features/*/api.js`); no page builds URLs or sends `userId` (the server takes it from the token) | `features/booking/api.js`, `features/requests/api.js`, `features/admin/api.js`, `features/auth/api.js` | ~60 inline `api.get/post` calls |
| `useApi(fetcher, deps)`: loading, error, data, `reload()` that keeps data on screen, stale answers ignored; ESLint checks its deps | `hooks/useApi.js`, `eslint.config.mjs` | Hand-written effects with missing deps; `.catch(() => setX([]))` that turned errors into empty lists |
| Loading / error-with-retry / empty states | `components/ui/States.jsx` | Blank areas, silent empties |
| Toast messages and an accessible confirm dialog | `components/ui/FeedbackProvider.jsx` | ~30 `alert()` / `window.confirm()` |
| Shared UI pieces: Button (loading state prevents double submit), DataTable, FilterChips, StatusBadge, CampusDatePicker, PageHeader | `components/ui/`, `components/layout/` | Copies in each page |
| Constants and helpers: roles, period times, hall slots, CSV/PDF download, PDF file check, time-range overlap | `constants/`, `lib/` | Duplicated tables in 5 pages |

Pages moved into `features/` (most were rewritten, so git records them as new files; the old versions are in the Phase 3 commit). Large pages were split: Timetable
(679 lines) into 4 tabs + grid helpers; User Management into 3 parts + CSV parser; Enrollment into
form, member input and list.

### Behaviour changes users can notice

| Before | After | Why |
|---|---|---|
| Booking a room/projector from today's page passed the period in memory; refresh or a shared link lost it | The period is in the URL (`/rooms?period=3-2`); an invalid one shows "No period selected" with links | M10 |
| Hall page marked the slot right after a booking as taken (touching ranges counted as overlap) | Only overlapping slots are taken | Bug (display only; the server was correct) |
| Timetable editor: 5 empty header cells shifted the grid, so Monday P1 sat in column 6; drag-and-drop only | Proper table with period and day headers; choose a course then a slot (keyboard works), drag still works; after saving, clashing bookings returned by the server are listed | Bug + WCAG |
| Admin dashboard and timetable pages used the browser's time zone for "today" and "past" | Campus (IST) dates everywhere | L6 |
| Admin "Free" on one 15-minute hall slot silently withdrew the whole booking | The confirm dialog says the whole booking is withdrawn and shows its time range | Clarity |
| Freeing your own booking, withdrawing a request, accepting/rejecting a request, deleting users/facilities/enrollments/holidays: some had no confirmation | All ask in a dialog first | Destructive actions |
| Facilities page: three modes (add / edit / delete) | One list with per-row actions and an add form | Simpler |
| User list | Adds search by user ID or email | Usability |
| Home page showed made-up counts ("25 Available") and buttons that did nothing | A welcome and a shortcut to each page the role can open | Placeholder data (strict rule 12); the real home page is Q11 |
| Login page had a "Forgot Password?" button that did nothing | Removed | Dead control; password reset is Q14 |
| Today's page on a special working Saturday showed "weekend" | Says it is a working Saturday and links to Facility Booking (which handles it) | Interim; the week view has Mon–Fri only |
| Today's page refreshed every 30 s with a full-page spinner | Refreshes in the background, only while the tab is visible | M12 |
| Messages page title | "Messages" with a status badge per request | Matches the menu |

Menu labels are unchanged (Phase 5 may rename them).

### Removed

- `pages/PeriodwiseBooking.jsx`: no route pointed to it (unreachable code).
- `components/Banner.jsx`, `components/Sidebar.jsx`, `App.css` (unused Vite boilerplate).
- `framer-motion`, `node-schedule` (never imported).
- `assets/hall.png` (8.6 MB), `room.png`, `lab.png`, `projector.png` (never imported).

### Bundle (production build)

| | Before (Phase 3) | After |
|---|---|---|
| JavaScript loaded at the login page | 959 kB (291 kB gzip), one chunk | 290 kB (96 kB gzip) |
| Pages | all in that chunk | one chunk each, loaded when opened (1–20 kB) |
| jsPDF (+ html2canvas, DOMPurify) | in the main chunk | loaded only when a receipt is downloaded |
| react-datepicker | in the main chunk | loaded with the booking/dashboard pages |

### Deliberately not done

- Visual redesign, design tokens, mobile layouts of the wide grids, full WCAG pass: Phase 5.
- `logo.png` is 500 kB for a 36 px header icon: resize in Phase 5 with the design assets.
- Real home page (Q11), managed auditoriums (Q13), password change (Q14): need your answers.
- Auditorium venues stay hard-coded in the page (Q13).

## Phase 5: Design system, UI/UX redesign, Q11/Q13/Q14 (2026-12-21)

Branch `reengineering/phase-5-ux`. Business rules from Phases 2–3 are unchanged; the new features follow [DECISIONS.md](DECISIONS.md) Q11, Q13 and Q14.

### Design system

**What:** one set of tokens (single brand accent, slate neutrals, four status colours, two shadows, fixed z-index layers), global focus ring and reduced-motion rule, and shared components: `Field`/`TextField`/`SelectField`/`TextAreaField`, `Card`, `Notice`, `Tabs`, `Dialog`, `DayGrid`, plus restyled `Button` (new `danger-ghost` for row actions), `DataTable`, `StatusBadge`, `FilterChips`, states and toasts. Documented in [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md).
**Why:** the audit found mixed colour schemes, gradients, emoji, inconsistent forms, missing labels and focus styles (M10–M12, L1–L2).
**Verified:** component tests (fields link label/hint/error, tabs keyboard model, dialog focus trap); screenshots of all pages at 1366 px and 390 px with an automated overflow/console/network check.

### Pages

| Area | Change |
|---|---|
| Layout | White sidebar with the active page highlighted (`aria-current`), Account and Sign out at the bottom; drawer below 1024 px; browser tab title per page |
| Login | Plain brand panel (no emoji or decorative shapes); labelled fields; errors announced; "Forgot your password? Ask your administrator…" |
| Home (Q11) | Per-role summaries from real data: today's periods (Faculty, Rep, Student), own open requests (Faculty, Secretary, Rep), pending-request counts (Admin). Each loads and fails on its own. Shortcuts with one-line descriptions. |
| Facility Booking / Facility Usage | Date card + filters above a full-width facility × period grid (all 8 periods visible at 1366 px). Empty and past cells are a faint dash; the calendar opens on the next open date once today's last period has started. |
| Today's Periods / My Timetable | One list of 8 periods with clear actions; started periods say so. |
| Rooms / Projectors | Card lists with free items first; booking a room asks for the course in a dialog. Back link to Today's Periods. |
| Hall Booking | Step by step: hall (with location, seats, features) → date → a bar of the day's bookings and start/end lists of free times only. |
| Auditorium Request | Venues come from the server (Q13), shown with their details. |
| My Requests | One list with status filter, receipt and withdraw. |
| Admin pages | Requests, History (tabs), Facilities (details for halls and auditoriums, edit dialog), Users (set password), Enrollment, Timetable & Calendar (tabs) moved onto the shared components. |
| Account (new, all roles) | User details and change-password form (Q14). |

### Menu labels

Menu entries, page titles and home shortcuts now share one name per page (`app/routes.js`); before, the menu had its own shorter labels.

| Before (menu) | Now |
|---|---|
| My Bookings (Faculty, Rep) | Today's Periods |
| Halls | Hall Booking |
| Auditorium | Auditorium Request |
| Messages | My Requests |
| History | History & Reports |
| Dashboard | Facility Usage |
| Enrollment | Course Enrollment |
| Timetable | Timetable & Calendar |
| Register | Users |
| Home, Facility Booking, My Timetable (Student), Requests, Facilities | unchanged |
| — | Account (new, all roles) |

### Backend additions

| Endpoint / change | Rule |
|---|---|
| `POST /api/account/password` | Any signed-in user. `{currentPassword, newPassword}` (1–72 chars). Wrong current password → 400 `WRONG_PASSWORD`. Returns a fresh `token`. |
| `POST /api/users/:userId/password` | Admin only. `{newPassword}`. Own account → 400 `OWN_ACCOUNT` (use the change form); unknown user → 404. |
| `users.passwordChangedAt` | Set on change/reset. Tokens issued before it get 401 "Your password was changed. Please sign in again." |
| `GET /api/facilities/auditoriums` | Signed-in users: bookable auditoriums with location, capacity, features. |
| Facility type `auditorium`; fields `location`, `capacity`, `features` | Create/update accept them; `PUT /api/facilities/:id` updates only the fields sent. |
| Auditorium requests | Venue must be a bookable auditorium facility, else 400. |
| `GET /api/admin/usage-status` | Also lists accepted auditorium requests for the date. |
| `scripts/migrate-phase5.js` | Creates Vivekananda and Tag Auditorium as facilities. Dry run by default. See [MIGRATION.md](MIGRATION.md). |

### Assets and bundle

Logo resized from 500 kB to 13.5 kB; favicon added; unused `vite.svg` removed. Production build: entry chunk 294 kB (97.8 kB gzip), CSS 31 kB; the date picker (173 kB) loads only on pages that use it.

### Deliberately not done

- Today's Periods still shows weekdays only; on a special Saturday it links to Facility Booking (Phase 4 choice).
- No dark mode, no new illustration or animation work (YAGNI).
- Playwright E2E is Phase 6.
- The PDF user manuals in `manuals/` still show the old screens and menu names; they are rewritten with the documentation in Phase 8.

### Deployment

Run `migrate-phase5.js` (after `migrate-phase3.js`) on each existing database, after a backup. Without it the auditorium request page lists no venues.

## Phase 6: End-to-end tests (2026-12-21)

Branch `reengineering/phase-6-e2e`.

### Harness (`e2e/`)

**What:** Playwright 1.66 in its own package. `playwright test` builds the production frontend (backend URL empty, served by `vite preview` with the `/api` proxy), starts the real backend with `NODE_ENV=test` on a fresh `mongodb-memory-server` database, seeds shared data through the API, then runs the journeys one at a time (they share one database). Servers stop when the run ends.
**Clock:** booking rules depend on IST "now", so the backend process and every browser page run on a clock shifted to the next Monday 08:00 IST (`e2e/support/clock.cjs`). Results don't depend on the day or hour of the run. No application code knows about it.
**Why not Docker (the audit's plan):** `mongodb-memory-server` is already a backend dependency, starts a real `mongod`, and needs no Docker on a contributor's machine or CI runner.
**Safety:** `NODE_ENV=test` skips `backend/.env`, mail is off, and a seed check fails the run if the developer's `VITE_BACKEND_URL` ends up in the E2E bundle.

### Journeys (40 tests)

| File | Covers |
|---|---|
| `auth.spec.js` | Sign in, sign out, wrong password, empty form, deep link after sign-in, invalid token → login notice; each role's exact menu and every entry opening; pages outside the role redirect home; the server refusing the same operations directly |
| `booking.spec.js` | Date booking stored and visible to others; two browsers booking one slot (second refused, sees who has it); Student Rep window in the calendar and on the server; today's-period booking with a course reaching its faculty and students; only the booker can free; projector on a timetabled class; cancelling a confirm |
| `requests.spec.js` | Hall request with PDF → admin accepts → overlapping request auto-rejected → statuses for both requesters → time no longer offered → history; rejection; auditorium request and withdrawal; client-side validation |
| `admin.spec.js` | Register and duplicate; bulk CSV with a duplicate; deleting a user frees future bookings and keeps history; admin password reset signs the user out with the reason; own password change; new auditorium shown to requesters; stopping bookings hides a facility; enrollment → timetable → week generation → room occupied and student's week updated; holiday closed for booking |
| `mobile.spec.js` (Pixel 7) | Menu drawer; 15 pages of three roles fit a phone screen |

### Defects found and fixed

| Found by | Problem | Fix |
|---|---|---|
| Phone check | Facility Usage scrolled sideways on phones: screen-reader text in empty grid cells (absolutely positioned) escaped the grid's scroll frame | Scroll frames of `DayGrid`, `DataTable` and the timetable grid are positioned (`relative`) |
| Booking journey | After changing month, the date picker showed the 1st filled in like the selected date (its keyboard cursor had the selected style, Phase 5) | Cursor shown as a thin outline |
| Password journey | A user signed out by a password change saw "Your session has expired" | 401s carry `PASSWORD_CHANGED` / `ACCOUNT_REMOVED`; the login page explains each |
| Register journey | Duplicate user ID showed "userId already registered" | "A user with ID X already exists." |
| Request journey | History's hall requests had no event name, so two requests for one hall looked the same | Event column, also in the CSV |
| Timetable journey | Every empty slot's button was just "Place CS101" | Named "Place CS101 on Tue period 6" |
| Facilities journey | Every row's "Stop bookings" button had the same name | Named "Stop bookings for P2" |

### API changes callers can notice

- 401 `code` is `PASSWORD_CHANGED` (token older than a password change) or `ACCOUNT_REMOVED` (user deleted); other 401s stay `UNAUTHORIZED`.
- `POST /api/register` duplicate: `error` text changed (status 409 and code `DUPLICATE` unchanged).

## Phase 7: Dependencies, performance and remaining security gaps (2026-12-21)

Roadmap items M8 (lists carried every PDF; no paging; missing indexes), H12 (vulnerable packages) and L2 (silent error handlers).

### Dependencies

| Package | Before | After | Why / what changed in our code |
|---|---|---|---|
| express | 5.1.0 | 5.3.0 | Security fixes in its dependencies. No code change. |
| mongoose | 8.16 | 9.13.6 (driver 7.9.1) | Driver advisories. Mongoose 9 deprecates `new: true`: all 9 uses became `returnDocument: 'after'`. Node ≥ 20.19 is now required (`engines`). |
| nodemailer | 8.0.10 | 10.6.10 | Advisories. Breaking changes (stricter TLS for remote attachments; Node ≥ 20) do not affect us: attachments are in-memory buffers. Checked with a JSON transport. |
| multer | 2.0.1 | 2.5.0 | Advisories. No code change. |
| axios | 1.10 | 1.22.0 | Advisories. No code change. |
| react-router-dom | 7.6.2 | 7.18.8 | Advisories. No code change. |

`npm audit --omit=dev` (what is deployed): 0 vulnerabilities in backend and frontend. Left: 2 moderate advisories in `minimatch` inside `nodemon` (backend dev tool only; `npm audit fix --force` would downgrade nodemon to an old major).

### Supporting PDFs are no longer sent with every list (M8)

- `GET /hall-requests`, `/hall-requests/filter`, `/hall-requests/slots` and `/audi-requests` no longer read or send the PDF. Each request has `hasPdf: true|false` instead of `pdf`. With 1,250 pending requests holding 300 kB files, the admin list went from about 375 MB to 292 kB.
- New `GET /hall-requests/:id/pdf` and `GET /audi-requests/:id/pdf` send the file (`application/pdf`, `Cache-Control: private, no-store`). The admin gets any request's file, and other roles only their own. Someone else's request answers 404, exactly like a missing one, so ids can't be probed.
- Admin "View PDF" opens a tab when clicked (so pop-up blockers allow it) and loads the file into it. If the download fails, the tab closes and an error message is shown.

### Paging (M8)

- `GET /booking-history` and `GET /hall-requests/filter` take `limit` (1–500, default 100) and `skip`, return newest first with a stable order, and send the total match count in `X-Total-Count`. CORS exposes that header to the frontend. `GET /booking-history` also takes `facilityType`, so the type filter runs on the server; before, it only filtered the rows already loaded.
- History page: "Showing N of M" with a **Show more** button. **Download CSV** still exports every matching row: it fetches them 500 at a time.

### Indexes and query review

Method: a throwaway in-memory database seeded at production scale (2,021 users, 66 facilities, 30,000 reservations, 24,000 week views, 60,000 history rows, 6,000 requests with 300 kB PDFs). The script recorded every query the API ran while the main endpoints were called, then ran `explain()` on each with its real sort, skip and limit.

| Query (endpoint) | Before | After (new index) |
|---|---|---|
| History, admin, newest first (`/booking-history`) | read all 60,001 rows and sorted in memory | index walk, 100 read: `{date:-1,_id:-1}` |
| History by facility type | full scan + sort; count read 60,001 rows | `{'facility.type':1,date:-1,_id:-1}` |
| History by date | full scan + sort | `{date:-1,_id:-1}` |
| Pending hall / auditorium requests (`/requests` page) | full scan + sort | `{status:1,bookedAt:-1}` |
| Hall request history (`/hall-requests/filter`) | full scan + sort | `{bookedAt:-1,_id:-1}` |
| Accepted halls / auditoriums on a date (`/admin/usage-status`) | full scan | `{date:1,status:1}` |

Left as they are: full scans of `facilities` (66 rows), `enrollments` (100) and the admin's full user list, which is meant to return every user. Mongoose builds missing indexes when the app starts (`autoIndex` is on), and `scripts/migrate-phase3.js` also syncs them.

### Week generation

`ensureWeeks` (at startup, and from the admin's "Generate weeks") saved every user's week view with its own database call. For 2,021 users and the 60-day window (18,189 views) that took 20,412 calls and 41.4 s, even on an in-memory database; on Atlas every call adds network time. Two changes:

- Views are saved 500 at a time with one `bulkWrite` per batch, which brings it down to 2,268 calls.
- The writes go through the driver and skip Mongoose's per-field casting, which was most of the remaining time. `buildDayPeriods` already builds every field with the right types, and a test checks that a stored view passes schema validation.

Result: 41.4 s → 5.6 s (same machine, same data). If two generations run at once, both finish with one view per user per week (tested).

### Error handling (L2)

- The 5 remaining `try { … } catch { res.status(500) … }` blocks (facility and enrollment lists) are gone. Those errors now reach the central handler, which logs them and answers `{ error, code: 'INTERNAL_ERROR' }`.
- Bulk registration still reports a row it can't create as failed and carries on, but now logs the reason.
- Every error response now carries a `code`. 17 responses that lacked one get the same code `AppError` gives that status (`BAD_REQUEST`, `NOT_FOUND`, …). A wrong login password gets `INVALID_CREDENTIALS`.
- Security sweep of responses: user data is always sent as an explicit list of fields (never the password hash), PDFs only through the owner-checked endpoint, and no catch-all handler is left that hides errors.

### API changes callers can notice

- Request lists: `pdf` is replaced by `hasPdf`. The file comes from `GET /{hall,audi}-requests/:id/pdf`.
- `GET /booking-history` and `GET /hall-requests/filter` return at most 100 rows unless `limit` (max 500) is given. Read the total from `X-Total-Count`.
- Error bodies that had no `code` now have one; `error` texts are unchanged.
- Backend needs Node ≥ 20.19.

## Phase 8: Documentation and user manuals (2026-12-21)

**Goal:** documentation that matches the code, with checks that keep it matching, and user manuals for the new screens.

### Documentation

| Document | Contents |
|---|---|
| [README.md](../README.md) | Shorter; links every doc below. Setup and env tables kept. |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Layers, services, startup, errors, consistency, frontend structure, booking data flow |
| [API.md](API.md) | All 59 endpoints: who may call them, input, responses, errors, paging |
| [DATABASE.md](DATABASE.md) | Collections, fields, indexes, relationships, what deleting does |
| [AUTH.md](AUTH.md) | Sign-in, tokens, the permission table, data scoping, limitations |
| [DEPLOYMENT.md](DEPLOYMENT.md) | Atlas, Render, Vercel, env variables, migration order, smoke check, rollback |
| [TESTING.md](TESTING.md) | The three suites, isolation, how to write a test, what isn't covered |
| [TROUBLESHOOTING.md](TROUBLESHOOTING.md) | Startup, login, booking, E2E and deployment problems |
| [FIXED_ISSUES.md](FIXED_ISSUES.md) | Every audit finding with its status, the phase that fixed it and the test that proves it |
| [KNOWN_ISSUES.md](KNOWN_ISSUES.md) | What is still open, including two decisions needed (K5, K6) |
| [CONTRIBUTING.md](../CONTRIBUTING.md) | Workflow, rules, code style, rebuilding the manuals |

**Keeping the docs true:** `routeInventory.test.js` fails if a route is added without a permission-matrix row or an `API.md` section, or if either lists a route that doesn't exist. To make routes listable, `app.js` now builds them in `apiRouters(config)`; the mounted paths are unchanged.

### User manuals

The five PDFs in `manuals/` were text-only, described old screens and rules, and had no source. They are now generated:
- Markdown sources in `manuals/src/`, with sections shared between roles in `_*.md`.
- `e2e/manuals/1-screenshots.manual.js` takes 28 screenshots of the real app, run on a seeded throwaway database.
- `e2e/manuals/2-pdf.manual.js` prints each manual to A4 PDF with Chrome. It uses no new dependency.
- `cd e2e && npm run manuals` rebuilds everything.

### Small fixes found while documenting

| Change | Why | Verified by |
|---|---|---|
| JWT signing and checking pinned to HS256 | The library would otherwise accept any HMAC algorithm in a token header | New test in `accounts.test.js` |
| Student Rep window message now reads "today and the next 6 days" | It said "7 days", but the rule (unchanged since before Phase 0) is today plus 6 | Updated tests in `booking.test.js`, `requests.test.js`, `booking.spec.js` |
| Admin free-slot and hall-withdraw replies say "The user is being emailed" only when mail is set up and the user has an email | They claimed an email even when none was sent | Read in code; mail is off in tests |
| Register-user form: removed the 6-character minimum | The server accepts 1–72 characters, and the Account and Set-password forms don't require 6, so the three disagreed. No minimum was agreed (see KNOWN_ISSUES K9) | Frontend tests, E2E |
| `frontend/vercel.json` with a rewrite to `index.html` | Direct links such as `/halls` gave 404 on Vercel | Not testable here (KNOWN_ISSUES K4) |
| Stale comments fixed in `Period.js`, `Timetable.js`, `userRoutes.js`; `Facility.free` and `bookedBy` marked deprecated | The comments were wrong. Those two fields have been unused since Phase 3 and are kept so old documents stay valid | Review; `Period.js` and `Timetable.js` also converted from CRLF to LF |

### API changes a caller could notice

- Student Rep window error text: now "Student reps can book only for today and the next 6 days".
- `POST /api/admin/free-slot-period` and `/free-slot-hall`: the success message no longer mentions email when none is sent.
- Tokens signed with HS384 or HS512 are refused.

### After Phase 8: K5 and K6 decided (2026-12-21)

| Change | Why | Verified by |
|---|---|---|
| K5: auditorium requests on holidays stay allowed | Your decision; no code change | Recorded in DECISIONS.md and KNOWN_ISSUES.md |
| K6: `DELETE /api/facilities/:id` refuses (409 `FACILITY_IN_USE`) a facility with bookings or timetabled classes from today on, or pending or accepted requests, and says what blocks it. New `services/facilities.js` | Your decision. Before, deleting left bookings and requests naming a facility that no longer existed | `facilityDelete.test.js` (7 tests); E2E "a facility still in use cannot be deleted; an unused one can" |
| The Facilities page Delete confirmation explains the rule; the admin manual is updated and rebuilt | The confirmation said bookings were not cancelled, which no longer applies | E2E; manual regenerated |

API change a caller could notice: `DELETE /api/facilities/:id` can now answer 409.

### Live API check on the dev database (2026-12-22)

| Change | Why | Verified by |
|---|---|---|
| `backend/scripts/api-smoke.js`: every endpoint, every role, against a running server; cleans up after itself | So a database reset or a deployment can be checked against the real stack, not only in-memory tests | 118/118 on the dev cluster, twice |
| `rebuildViews` skips users that no longer exist | Deleting a faculty member, then a rep who had booked for their course, re-created the deleted faculty member's week views | `booking.test.js` "never rebuilds week views for a user who is already deleted" |
| `frontend/.env` (local, not committed): `VITE_BACKEND_URL` commented out | It sent the local frontend to the deployed backend, which runs the original code. That caused all four reported errors | Requests through `localhost:5173/api` reach the local backend |

## Class timetables and the CSEA role (2026-12-22, branch `feature/class-timetables`)

Ten requested changes. The decisions, including details I chose, are in [DECISIONS.md](DECISIONS.md#class-timetables-and-the-csea-role-2026-12-22).

| # | Change | Verified by |
|---|---|---|
| 1 | Roles are admin, CSEA (formerly secretary), faculty and student rep | Role matrix over every endpoint; menu tests |
| 2, 8 | Student reps are registered with program, year and batch from dropdowns; several per class. Programs are managed by the admin. Users can be edited | `academic.test.js`, E2E user management |
| 3 | Auditoriums removed: model, routes, page, receipts, data (migration) | `migration.test.js` |
| 4 | Capacity is required for rooms, labs and halls, and shown where people choose | `academic.test.js`, `facilityTypes.test.js`, E2E |
| 5 | Faculty book halls directly; overlapping pending requests are rejected | `requests.test.js`, E2E halls |
| 6 | Every facility can be edited, including its name, which follows into bookings, timetables and requests | `academic.test.js`, E2E facilities |
| 7 | Course enrollment removed. The course list and semesters replace it | `academic.test.js`, E2E academic setup |
| 9 | Class timetables, edited by reps and the admin from dropdowns; clashes blocked by unique indexes; one date freed or restored by reps, the faculty member or the admin | `timetable.test.js`, `TimetablePage.test.jsx`, E2E timetable |
| 10 | Classrooms, Labs, Projectors and Halls are separate pages with Free where allowed; the admin frees anything | `booking.test.js`, `FacilityGridPage.test.jsx`, E2E booking |

**Structure.** Stored per-user week views and generated class reservations are gone: `services/schedule.js` works out a date from the timetable, semester and calendar. That removed the "generate weeks" step and the code that kept the copies in step.

**API.** Removed: `/weekperiod-details`, `/rooms`, `/labs`, `/projectors`, `/book-*`, `/free-period`, `/faculty/facilities/*`, `/facilities/projectors`, `/facilities/auditoriums`, `/audi-*`, `/enrollment/*`, `/admin/weektable-coverage`, `/admin/generate-weektables`, `/admin/free-slot-period`. Added: `/bookings`, `/my-day`, `/programs`, `/courses`, `/semesters`, `/timetable/*`, `PUT /users/:userId`. See [API.md](API.md).

**Scripts.** `migrate-class-timetables.js` replaces the Phase 3 and 5 migrations and `drop-enrollments.js`. `seed-dev.js` and `api-smoke.js` are rewritten for the new model.

### Today's Periods for any date and every role (2026-12-22)

The page opens on today and has a date picker with previous and next day; the date is kept in the address. It is now in every role's menu: admin and CSEA choose a class, and CSEA see their own bookings until they do. `GET /my-day` accepts `classKey` for those two roles. Links from a period open Classrooms or Projectors on the same date. Verified by `booking.test.js`, `TodayPage.test.jsx` and an E2E journey over all four roles.

**Later the same day:** renamed **Daily Timetable**, since it shows any date, and limited to faculty and student reps again (page and `GET /my-day`). The class picker for admin and CSEA is gone.

## Email notifications (2026-12-22)

New `src/notifications/` module, called by the routes after each event listed in [NOTIFICATIONS.md](NOTIFICATIONS.md). It replaces the three separate emails that existed (receipt, freed slot, hall cancelled) and adds the rest. Sending moved to a background queue with retries, and the mailbox sign-in is checked at startup. Freed classes now notify the faculty member and reps whoever freed them, not only when an admin did. Verified by `notifications.test.js` (11 tests); Gmail accepted a real test message once the App Password was set.

### Password reset by email (2026-12-22)

"Forgot password?" on the sign-in page emails a one-time link; `/reset-password` sets the new password. Rules in [AUTH.md](AUTH.md#forgotten-passwords). Verified by six tests in `notifications.test.js`, three in `auth.test.jsx` and an E2E journey that follows the link from a captured email.

### Guide for your own server (2026-12-22)

[DEPLOYMENT_LOCAL.md](DEPLOYMENT_LOCAL.md), with `deploy/nginx/facility-booking.conf` and `deploy/systemd/facility-booking.service`. New optional `HOST` setting, so the backend can listen on the local machine only. The files were tested with Nginx 1.27, a password-protected MongoDB 7 and the backend in a systemd sandbox; see Run 16 in [TEST_REPORT.md](TEST_REPORT.md).

## Names, bulk courses, same-day booking, admin bookings and facility types (2026-12-23)

Six requested changes. The decisions are in [DECISIONS.md](DECISIONS.md#names-facility-types-and-admin-bookings-2026-12-23).

| # | Change | Verified by |
|---|---|---|
| 1 | Every new account needs a name; names replace user IDs in lists, receipts and the page header. The admin can edit their own row | `academic.test.js`, `auth.test.jsx`, E2E users |
| 2 | `POST /courses/bulk` and "Add many courses" under Academic Setup → Courses, sharing `BulkImport` with user registration | `academic.test.js`, `coursesCsv.test.js`, `AcademicSetupPage.test.jsx`, E2E |
| 3 | Booking closes 5 minutes before the start; freeing is refused once the period has started. Refusals give the server's time | `booking.test.js`, `FacilityGridPage.test.jsx` |
| 4 | Admins book by period and book halls directly | `booking.test.js`, `requests.test.js`, E2E booking and halls |
| 5 | Facility types (`/facility-types`), with a kind that decides how they are booked and a page each | `facilityTypes.test.js`, `FacilitiesPage.test.jsx`, E2E |
| 6 | "Facilities" is now "Manage Facilities"; the admin's hall list is "Hall Bookings" | Menu tests |

**The reported error in item 3** ("This period has already started" at 14:45 for the 15:00 period) wasn't a fault in the rule. The clock of the computer running the backend was about 5 h 27 min fast, so for the server it was already evening. The steps to fix that are in [TROUBLESHOOTING.md](TROUBLESHOOTING.md#the-servers-clock).

No data migration is needed.

## Academic and event bookings (2026-12-23)

Six requested changes. The decisions are in [DECISIONS.md](DECISIONS.md#academic-and-event-bookings-2026-12-23).

| # | Change | Verified by |
|---|---|---|
| 1 | Events for any facility and time range; faculty book directly with a required PDF | `requests.test.js`, `EventBookingPage.test.jsx`, E2E requests |
| 2 | Faculty menu: expandable Academic Booking and Event Booking, listing every facility type. Halls and equipment can be booked by period too | `booking.test.js`, `routes.test.js`, `auth.test.jsx`, E2E menus |
| 3 | Student reps reserve everything in Class Timetable: weekly or one date, with equipment; halls by request | `timetable.test.js`, `TimetablePage.test.jsx`, E2E timetable |
| 4 | CSEA: every booking is an event request with a PDF | `requests.test.js`, `authorization.test.js`, E2E requests |
| 5 | Pending counts per period, time range and dropdown choice. A direct booking rejects the requests it overlaps | `requests.test.js`, `FacilityGridPage.test.jsx`, E2E |
| 6 | Admin menu of fixed length: one page for all types, and a Setup group. Hall Bookings merged into Facility Bookings | `routes.test.js`, E2E menus |

**Structure.** `HallRequest` became `FacilityRequest` with a `purpose`. `schedule.isTaken` is the only check whether a facility is free, and every writer holds that facility's lock. That a booking wins over a class is now worked out instead of stored. `services/pending.js` is new.

**API.** Removed: `/hall-request`, `/hall-requests*`, `/admin/free-slot-hall`. Added: `/event-bookings`, `/class-requests`, `/requests*`, `/my-bookings`. `/bookings` no longer takes a `type`. See [API.md](API.md).

**Data.** Existing databases need `migrate-event-bookings.js`; see [MIGRATION.md](MIGRATION.md#event-bookings).

### Clearer booking pages and menu (2026-12-23)

Four requested changes; decisions in [DECISIONS.md](DECISIONS.md#clearer-booking-pages-and-menu-2026-12-23). The event form moved into a dialog (`EventBookingPage.jsx`, `FacilityCards`). The "needs approval; add it as a new class" note on halls appeared for the admin in the Edit tab by mistake; the server had always allowed it. `DailyTimetablePage` became `MySchedulePage`, with `AddEquipmentDialog`. `GET /timetable/options` is now open to faculty, who need the list of free equipment. Verified by `EventBookingPage.test.jsx`, `MySchedulePage.test.jsx`, `TimetablePage.test.jsx`, `auth.test.jsx` and the E2E suite.

### Course and class of an academic booking (2026-12-23)

**Book** on Academic Booking opens `BookPeriodDialog` with an optional course and class; `POST /bookings` accepts `courseCode` and `classKey` from faculty and admins and checks that they exist. A program can't be deleted while an upcoming booking names one of its classes. Existing bookings need no migration. Verified by `booking.test.js`, `FacilityGridPage.test.jsx` and `e2e/tests/booking.spec.js`.

### Free search, reasons and maintenance (2026-12-23)

Decisions in [DECISIONS.md](DECISIONS.md#free-search-reasons-and-maintenance-2026-12-23).

- **Find a Free Facility** (`FindFacilityPage.jsx`, `freeFacilities.js`) works on the existing `GET /admin/usage-status`; no new endpoint. The event form moved to `EventDialog.jsx`, shared with Event Booking.
- **Reasons:** `FacilityRequest.decisionReason`, `reason` on the endpoints that reject, cancel or free, and `reasonFor` in `useConfirm`.
- **Maintenance:** `Facility.maintenance`, two endpoints, `MaintenanceDialog.jsx`. `schedule.assertOpen` is the one check, called under the facility's lock wherever something is booked for a date. A class whose room is closed has the new status `closed`.

Existing data needs no migration. Verified by `maintenance.test.js`, `notifications.test.js`, `FindFacilityPage.test.jsx`, `freeFacilities.test.js`, `FacilitiesPage.test.jsx`, `RequestsPage.test.jsx`, `MessagesPage.test.jsx` and the E2E suite.

### Holidays, request label and moving to a hall (2026-12-24)

Three requested changes; decisions in [DECISIONS.md](DECISIONS.md#holidays-request-label-and-moving-to-a-hall-2026-12-24).

- **Events on holidays:** `submitEvent` no longer checks the calendar. Event Booking and Find a Free Facility say when a date is a holiday, and the admin can open holidays in Academic Booking to see and cancel events.
- **Label:** `studentRequests()` in `lib/requests.js` words the count everywhere.
- **Moving a class to a hall:** `POST /class-requests` accepts an `entryId`; accepting calls `timetable.moveEntry`. New optional fields `entryId` and `movesFrom`; existing data needs no migration.

Verified by `requests.test.js`, `FacilityGridPage.test.jsx`, `FindFacilityPage.test.jsx`, `EventBookingPage.test.jsx`, `TimetablePage.test.jsx` and the E2E suite.

### Events on weekends (2026-12-25)

Decision in [DECISIONS.md](DECISIONS.md#events-on-weekends-2026-12-25). The server already accepted events on any date; only the pages left weekends out.

- **Event Booking and Find a Free Facility** offer every day of the role's window (`requestableDates`).
- **Academic Booking** lets the admin open weekends, as holidays, to see and cancel events. Nothing can be booked for a class there.
- **My Schedule and Home** list the user's events on weekends and holidays; before, the "no classes" message hid them.

Existing data needs no migration. Verified by `requests.test.js`, `eventSlots.test.js`, `EventBookingPage.test.jsx`, `FindFacilityPage.test.jsx`, `FacilityGridPage.test.jsx`, `MySchedulePage.test.jsx`, `HomePage.test.jsx` and the E2E suite.
