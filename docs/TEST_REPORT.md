# Test Execution Report

Every result below was produced by actually running the command shown. Nothing is mocked unless stated.

## Run 1: Phase 0–1 gate (2026-12-21)

Environment: Linux, Node v24.21.0, npm 11.19.0.

### Backend: `cd backend && npm test`

**3 files, 38 tests, all passed.** In-memory MongoDB (mongodb-memory-server); `NODE_ENV=test`, so `backend/.env` is not read.

| File | Tests | Covers |
|---|---|---|
| `tests/unit/config.test.js` | 11 | Dev never uses the prod DB; prod requires CORS; JWT secret length; empty values; admin env all-or-none; mail enablement; invalid `NODE_ENV` |
| `tests/unit/errorHandler.test.js` | 7 | AppError passthrough; 500 hides details and logs; CastError → 400; duplicate → 409; ValidationError → 400 + details; bad JSON → 400; JSON 404 |
| `tests/integration/app.test.js` | 20 | `/health`; security headers and no `X-Powered-By`; CORS allow/deny; API 404; login success, identical failure messages, missing fields; login rate limit (successes not counted, other users unaffected); missing/forged/foreign-secret/expired tokens; admin-only 403; non-PDF upload 400 JSON; oversized PDF 413; invalid id 400; duplicate facility 409; admin seeding (created, exists, skipped, password never logged) |

`npm run lint` (backend): 0 problems.

### Frontend: `cd frontend && npm test`

**3 files, 10 tests, all passed** (jsdom).

| File | Tests | Covers |
|---|---|---|
| `src/utils/api.test.js` | 4 | Bearer token attached; none when logged out; 401 clears the session and redirects; other errors keep the session. The real axios interceptors run against a stub network adapter. |
| `src/App.test.jsx` | 4 | Signed-out visitor sent to login; student redirected away from an admin page; admin allowed; unknown path → home. Data calls are stubbed; the route guards are what's tested. |
| `src/components/LoadingSpinner.test.jsx` | 2 | Default and custom messages |

`npm run lint`: 0 errors, 6 warnings (`react-hooks/exhaustive-deps`, listed in the implementation log and scheduled for Phase 4).
`npm run build`: succeeds; one JS chunk is over 500 kB (L2, Phase 4/7).

### Live smoke run (real entry point, throwaway database)

`node server.js` was started with `NODE_ENV=development`, `MONGODB_URI` set to a disposable `mongo:7` Docker container, and mail disabled. The container was removed afterwards.

| Check | Result |
|---|---|
| `NODE_ENV=production` without `CORS_ORIGINS` | Exit code 1, message names the missing variable |
| Startup log | Shows mode, DB host and "Initial admin account "admin" created."; **no password** |
| `/health` | `{"status":"ok","database":"connected"}` |
| Admin: bulk register, add facility, duplicate facility (409), invalid facility type (400 + details), enrollment, timetable upload | All behave as before, apart from the documented error-format changes |
| Student-rep week view, available dates, facility-wise booking, usage status, rooms availability, enrollment courses, booking history, add holiday | Unchanged responses |
| Auditorium upload with a text file | 400 JSON `INVALID_FILE_TYPE` (previously an HTML stack trace) |
| Disallowed `Origin` | No `Access-Control-Allow-Origin` header and no `X-Powered-By` |
| Frontend dev server (`vite`, proxy → backend) | Index page 200; `POST /api/login` through the proxy returns a token |

### Not covered yet

- No browser-driven end-to-end tests (Playwright, Phase 6). The UI was not clicked through in this run.
- No tests yet for booking, approval, timetable or enrollment business rules. They come with the Phase 2–3 changes and are written against current behaviour first.
- Known defects confirmed during the audit (Appendix A of the audit report) are **still present** and are not tested as "passing".

## Run 2: Phase 2 gate (2026-12-21)

### Backend: `cd backend && npm test`

**5 files, 374 tests, all passed.** `npm run lint`: 0 problems.

| File | Tests | Covers |
|---|---|---|
| `tests/unit/config.test.js` | 11 | unchanged |
| `tests/unit/errorHandler.test.js` | 7 | unchanged |
| `tests/integration/app.test.js` | 20 | unchanged, except the invalid-id case, which is now rejected by validation (`VALIDATION_ERROR`) before reaching the database |
| `tests/integration/authorization.test.js` | 306 | 51 endpoints: 401 without a token; and each of the 5 roles gets 403 exactly where DECISIONS.md denies access |
| `tests/integration/security.test.js` | 30 | identity from the token (today's page, date-based page, hall and auditorium requests); bookable-facility checks; no overwriting class rooms; Free ownership (own booking, timetabled class, projector on a class, another member's propagated booking, nothing to free); own-data visibility (requests, search, slots without PDFs, profiles, history, week periods, courses); deleted user and role change take effect immediately; validation (operator injection, missing body, periodId, blank names, dates/slots/types, hall time order, unknown hall, regex literals, timetable slot uniqueness, bulk-register per-row errors, weektable cap, duplicate registration 409) |

### Frontend: `cd frontend && npm test`

**4 files, 19 tests, all passed.** `npm run lint`: 0 errors, 6 warnings (unchanged, Phase 4). `npm run build`: succeeds.

New: `src/utils/errors.test.js` (4 tests: API `error`, legacy `message`, unexpected bodies, network failure). `src/App.test.jsx` +5 route-role cases (Faculty can open today's periods and the auditorium page; a Student Rep is sent away from the auditorium page; a Student from Messages; a Secretary from the today-page room listing).

### Live replay of the audit attacks (real entry point, throwaway Docker MongoDB)

| Audit finding | Before (audit Appendix A) | Now |
|---|---|---|
| A1#4 student books a room as `fac1` | booked | 403 |
| A1#5 student frees `fac1`'s period | freed | 403 |
| A1#6 student reads another user's email | returned | 403 |
| A1#7 student reads all booking history | returned | 403 |
| A1#9 `facilityName=(` | 500 | 200 `[]` |
| A1#10 invalid id | 400 with a Mongoose cast message | 400 `id is not a valid id` |
| A2 student files a hall request as `sec1` with 15:00–09:00 | accepted | 403 |
| A2 faculty files a request with 15:00–09:00 | accepted | 400 `endTime must be after the start time` |
| A2 one user lists everyone's requests (with PDFs) | returned | own only |
| Secretary approves | 403 | 403 (Admin only, as decided in Q1) |
| Login with `{"userId":{"$ne":null}}` | – | 400 `userId must be a string` |
| Booking with no body | 500 | 400 `periodId is required` |
| Server log | – | no errors, no passwords |

Still reproducible (scheduled for Phase 3): two users booking the same room and period (A1#1–3) and double hall acceptance (A2).

### Not covered yet

- No browser-driven E2E run (Phase 6). I didn't click through the Faculty today's-periods page in a browser; it's covered by route tests and the backend tests.

## Run 3: Phase 3 gate (2026-12-21)

### Backend: `cd backend && npm test`

**9 files, 425 tests, all passed**, in three separate runs with the server time zone set to `UTC`, `Asia/Kolkata` and `America/Los_Angeles`. `npm run lint`: 0 problems.

| File | Tests | Covers |
|---|---|---|
| `tests/unit/campusTime.test.js` | 6 | IST "today" and time of day from a UTC instant; weekdays, Mondays, month/year boundaries; stored-date round trip; started/not started |
| `tests/unit/config.test.js`, `errorHandler.test.js` | 18 | unchanged |
| `tests/integration/app.test.js` | 20 | unchanged |
| `tests/integration/authorization.test.js` | 318 | now 53 endpoints, including the two withdraw endpoints |
| `tests/integration/security.test.js` | 30 | unchanged expectations; the clock is now pinned (Monday 08:00 IST) because booking depends on the time |
| `tests/integration/booking.test.js` | 19 | concurrent date-based and today-page bookings (exactly one wins); timetabled class occupies its room; one room per user per period; 60/7-day windows; started periods; IST "today" at 00:30 IST; holidays and non-working days; per-faculty course groups (spread, own classroom, extra class, foreign course); special Saturday following Wednesday; Saturday with no timetable, then removed; admin cancels one class date; admin releases a booking (history recorded); timetable change rebuilds views and reports conflicts; enrollment removal; user deletion keeps history, frees future bookings, withdraws future requests |
| `tests/integration/requests.test.js` | 11 | request windows (60/7 days, started time); two overlapping requests accepted concurrently → one 200, one 409; auto-reject overlapping pending; decide only pending; 404 unknown; new request overlapping accepted → 409; auditorium overlap per venue; withdraw pending; withdraw accepted (slot freed); refuse after start; not someone else's, not twice; auditorium withdraw |
| `tests/integration/migration.test.js` | 3 | legacy data (local-midnight dates from IST and UTC servers, duplicate view, propagated booking, old double booking, Saturday booked then freed, orphan period, overlapping and badly-cased request statuses): dry run writes nothing and reports; apply produces the right reservations, views, history and cleanup; second run changes nothing |

### Frontend: `cd frontend && npm test`

**6 files, 24 tests, all passed.** `npm run lint`: 0 errors, 6 warnings (unchanged, Phase 4). `npm run build`: succeeds.

New: `src/utils/campusTime.test.js` (2), `src/utils/requests.test.js` (3).

### Live run (real server, throwaway Docker MongoDB, then stopped)

| Check | Result |
|---|---|
| Startup | Server listens immediately; "Week views ready (9 created)": 9 weeks cover the 60-day window |
| Migration CLI dry run | Reports, writes nothing |
| Migration CLI with `NODE_ENV=production --confirm` | Refused without `--allow-production` |
| 5 users book R101, Wed period 4, as 5 parallel HTTP requests | 1 × 200, 4 × 409; usage shows one booking |
| Booking a started period / 61 days ahead | 400 "This period has already started" / "…at most 60 days ahead" |
| Two overlapping hall requests accepted as 2 parallel requests | 1 × 200, 1 × 409; the other is now `rejected` |
| Requester withdraws an accepted request | 200 |
| Booker's `weekperiod-details` | `{ roomNo: "R101", free: false, ownBookings: ["R101"] }` |
| Server log | no errors, no passwords |

### Not covered yet

- No browser-driven E2E run (Phase 6). The Messages withdraw button and the "Free my booking" button were not clicked in a browser.
- The migration hasn't been run against your Atlas databases. That's your step, after a backup (docs/MIGRATION.md).
