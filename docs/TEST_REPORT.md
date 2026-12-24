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

## Run 4: Phase 4 gate (2026-12-21)

### Frontend: `cd frontend && npm test`

**16 files, 74 tests, all passed.** `npm run lint`: **0 problems** (the 6 hook warnings are gone). `npm run build`: succeeds.

New tests:

| File | Tests | Covers |
|---|---|---|
| `app/routes.test.js` | 8 | Each role's menu equals the DECISIONS.md matrix; no menu entry a role can't open; booking sub-pages |
| `app/auth.test.jsx` | 6 | Sign in returns to the requested page and stores the session; wrong password keeps the server message on the form; empty fields; role menu; sign out without reload; expired session → login page with notice |
| `hooks/useApi.test.jsx` | 4 | Loading → data; errors; reload keeps data; stale answer ignored when deps change |
| `components/ui/FeedbackProvider.test.jsx` | 4 | Confirm: focus on Cancel, Escape, Tab stays inside, focus returns; error toast is an alert and can be dismissed |
| `features/booking/TodayPage.test.jsx` | 4 | Today's 8 periods in IST with a pinned clock; started period locked; free own booking after confirm; student read-only; holiday |
| `features/booking/RoomListingPage.test.jsx` | 4 | Period from the URL; invalid period; booking for the chosen course; 409 message shown and list refreshed |
| `features/requests/MessagesPage.test.jsx` | 5 | Both request types for faculty; no auditorium call for reps (Q2b); status filter; withdraw only after confirm; error + retry |
| `features/admin/timetable/grid.test.js` | 4 | Slot ↔ day/period; server periods placed correctly; default room/lab; 40 periods sent |
| `features/admin/users/csv.test.js` | 2 | Bulk CSV: header, CRLF, blank lines; short lines and bad roles reported by line |
| `lib/pdfFile.test.js`, additions to `lib/campusTime.test.js` | 4 + 4 | PDF type/size; time-range overlap (touching ranges free); date display |

Existing tests were moved with their modules (`utils/*` → `lib/*`); the API client test now checks the in-app sign-out instead of a page reload.

### Backend: `cd backend && npm test`

**9 files, 425 tests, all passed** (backend unchanged in this phase).

### Live check (real server, throwaway Docker MongoDB, then stopped)

A script replayed the exact calls the new frontend makes (same paths, params and bodies, no `userId` where the client stopped sending it) as admin, faculty and student: **24 of 24 as expected**, including login failure text, booking and a 409 conflict message, timetable save with the 40-period shape (returns `conflicts`), own-data calls without `userId`, an invalid token (401), booking history's user object and the admin free-period payload.

The production build was served with `vite preview` through the `/api` proxy: `/`, `/rooms?period=3-2` and `/timetable` return the app (deep links work), and login through the proxy returns a token. Server log: no errors, no passwords. Server, preview and container were stopped.

### Not covered yet

- No browser-driven E2E run (Playwright, Phase 6). Pages were exercised through component tests with a mocked API and the API through the replay script, but not clicked through in a real browser against the real server.

## Run 5: Phase 5 gate (2026-12-21)

### Frontend: `cd frontend && npm test`

**27 files, 105 tests, all passed.** `npm run lint`: **0 problems**. `npm run build`: succeeds.

New tests:

| File | Tests | Covers |
|---|---|---|
| `features/home/HomePage.test.jsx` | 4 | Q11 summaries per role from (mocked) API data; student never asks for requests; admin counts; one failing summary doesn't hide the others |
| `features/account/AccountPage.test.jsx`, `validation.test.js` | 3 + 2 | Q14 change password; wrong current password shown on the field; mismatched new passwords not sent |
| `features/admin/facilities/FacilitiesPage.test.jsx`, `facilityTypes.test.js` | 2 + 3 | Q13 details only for halls/auditoriums and sent with the facility; invalid capacity caught before sending |
| `features/requests/hallSlots.test.js`, `validation.test.js` | 5 + 2 | Free start/end times around bookings; request form checks |
| `features/booking/today.test.js`, `facilityFilters.test.js` | 3 + 2 | Calendar default date with a pinned clock; filter chips and counts |
| `components/ui/Tabs.test.jsx`, `Field.test.jsx` | 1 + 2 | Tabs keyboard model; fields' accessible name, description, required and invalid state |

`app/auth.test.jsx`, `routes.test.js`, `TodayPage.test.jsx` and `RoomListingPage.test.jsx` were updated for the new labels and layout.

### Backend: `cd backend && npm test`

**11 files, 456 tests, all passed.** `npm run lint`: clean. New: `accounts.test.js` (6: change, wrong password, old token rejected, admin reset, own-account refusal, permissions), `migration-phase5.test.js` (3: dry run writes nothing, apply, idempotent), Q13 tests in `requests.test.js` (4), and the new endpoints in the role matrix.

### Live check (real server, throwaway Docker MongoDB, headless Chrome; all stopped afterwards)

- Seeded through the API: 13 facilities, 6 users, enrollment, a timetable, generated weeks, a holiday, a special Saturday, bookings and requests.
- Production build (backend URL left empty, checked not to be in the bundle) served by `vite preview` through the `/api` proxy.
- **44 screenshots** (22 pages × 1366 px and 390 px) for admin, faculty, secretary, student rep, student and signed out: **no horizontal page overflow, no console errors, no failed API calls.** Fixed after review: grid cut off at 1366 px, unthemed date picker, scrollbar under tabs, wrapping table buttons.
- API replay: password change (400 on a wrong current password, new token works, old token 401 with the message), admin reset (signs the user out; new password logs in), auditorium request to a hall name refused, auditorium list returns 2.
- `migrate-phase5.js` dry run on the throwaway database: reports both auditoriums present, writes nothing.

### Not covered yet

- Clicking through flows in a real browser (Playwright, Phase 6). The screenshots check rendering and layout only.
- Screen-reader testing with an actual screen reader.

## Run 6: Phase 6 gate (2026-12-21)

### End-to-end: `cd e2e && E2E_BROWSER_CHANNEL=chrome npm test`

**40 tests, all passed, twice in a row** (1.6 min each) on Google Chrome (installed browser; Playwright's own Chromium was not downloaded on this machine). Real backend, production frontend build, fresh in-memory MongoDB, clock pinned to Monday 28 Dec 2026 08:00 IST. Ports were free afterwards.

| Project | Tests |
|---|---|
| seed | 2 (bundle has no configured backend URL; seed through the API) |
| desktop (1280×720) | 34: auth 15, booking 7 (incl. a real two-browser race), requests 4 (incl. a two-browser approval), admin 8 |
| mobile (Pixel 7) | 4 (menu drawer; no sideways scrolling on 15 pages) |

The first runs found 7 defects, listed in IMPLEMENTATION_LOG.md Phase 6; all fixed and re-run. Other first-run failures were wrong test assumptions (e.g. the Student Rep window is today plus 6 days), corrected in the tests, not the app.

### Backend: `cd backend && npm test`

**11 files, 457 tests, all passed** (+1: 401 codes for an invalid token and a deleted account). Lint clean.

### Frontend: `cd frontend && npm test`

**27 files, 106 tests, all passed** (+1: the sign-out reason reaches the handler). Lint 0 problems. Build succeeds.

### Not covered

- Email (receipts, free-slot notices): mail is off in every test run, and nothing checks what would be sent.
- PDF receipt contents (the download button is checked, not the file).
- Firefox and Safari engines (Chrome only).
- Screen-reader use with a real screen reader.

## Run 7: Phase 7 gate (2026-12-21)

### Backend: `cd backend && npm test`

**14 files, 483 tests, all passed** (+26):
- PDF endpoints: admin and owner download, other user and missing id give the same 404, bad id 400, and lists carry `hasPdf` and no file.
- The two new endpoints in the role matrix.
- Paging: sizes, total, order, type filter, limits, and the CORS-exposed header.
- Concurrent week generation.

Lint clean.

### Frontend: `cd frontend && npm test`

**29 files, 111 tests, all passed** (+5):
- Paging helpers.
- History page: Show more, server-side type filter, and a CSV export that collects every page.

Lint 0 problems. Build succeeds; entry chunk 313.5 kB (104.4 kB gzip), up from 294 kB after the axios and router upgrades.

### End-to-end: `cd e2e && E2E_BROWSER_CHANNEL=chrome npm test`

**40 tests, all passed, in three full runs.** The third run came after the last code change. The hall-request journey now also opens the uploaded PDF from the admin's Requests page and checks the "Showing N of M" line on History.

### Performance measurements (throwaway in-memory MongoDB, production-sized seed)

- `explain()` of every query the main endpoints run: 16 used a full scan or an in-memory sort before the new indexes; 5 after, all on small collections or lists meant to be complete (IMPLEMENTATION_LOG.md Phase 7).
- Week generation for 2,021 users × 60 days: 41.4 s and 20,412 database calls before; 5.6 s and 2,268 after.

### Dependency audit

`npm audit --omit=dev`: 0 vulnerabilities in backend and frontend; e2e 0. Two moderate dev-only advisories remain (`minimatch` in `nodemon`).

### Not covered

- Timings on Atlas itself. The measurements above are in-memory, so they understate network cost, which the batching reduces most.
- Email, PDF receipt contents, Firefox and Safari, and real screen readers (unchanged from Run 6).

## Run 8: Phase 8 gate (2026-12-21)

### Backend: `cd backend && npm test`

**15 files, 490 tests, all passed** (+7):
- `routeInventory.test.js` (new, 4 tests): every Express route has a row in the permission matrix (except the public `POST /api/login`), every matrix row is a real route, and the `###` headings in `docs/API.md` match the routes exactly.
- Tokens signed with any algorithm other than HS256 are refused, even with the right secret.
- Query operators (`{ $ne: … }`, `status[$ne]`) never reach the database: login, list filters, booking and bulk delete.

The first run found 2 failures: two tests matched the old Student Rep message ("7 days"). The message was reworded on purpose ("today and the next 6 days"; the rule is unchanged), so I updated the tests. Lint clean.

### Frontend: `cd frontend && npm test`

**29 files, 111 tests, all passed.** Lint 0 problems. Build succeeds.

### End-to-end: `cd e2e && E2E_BROWSER_CHANNEL=chrome npm test`

The first run had 1 failure, for the same reworded message (1 failed, 4 serial tests after it did not run). After the fix: **40 passed, two runs in a row.** Ports 8199 and 4299 were free afterwards.

### User manuals: `cd e2e && E2E_BROWSER_CHANNEL=chrome npm run manuals`

**9 passed.** The run seeds a throwaway database, takes 28 screenshots as each role, and prints 5 PDFs: admin 12 pages, faculty 11, student rep 10, secretary 9, student 5. I checked sample pages as images.

## Run 9: K6 facility delete guard (2026-12-21)

- Backend: **16 files, 497 tests, all passed** (+7 in the new `facilityDelete.test.js`). Lint clean.
- Frontend: **111 tests, all passed.** Lint 0 problems. Build succeeds.
- End-to-end: **41 passed, two runs in a row** (+1 admin journey: deleting KP101, which the timetable uses, is refused with the reason; a new unused room is deleted). Ports were free afterwards.
- Manuals rebuilt: 9 passed.

## Run 10: live API check on the dev database (2026-12-22)

Reported: other users' bookings visible, "Missing fields" when booking, errors loading today's periods and the generated weeks. **Cause:** `frontend/.env` set `VITE_BACKEND_URL` to the deployed backend, which still runs the original code. Its `/health` returns plain text, its errors have no `code`, and its booking endpoint answers "Missing fields". Nothing in the new code caused these. The line is now commented out, so local development goes through the Vite proxy to `localhost:8080`.

**Live check:** I started the new backend on port 8090 against the freshly restarted dev cluster (empty except for the startup admin), with mail off, and ran `scripts/api-smoke.js`.
- First runs: failures in my script (wrong expected status and response shape for request creation; a body sent on GET). After fixing the script: **118/118 checks, 59/59 endpoints**, including every role against every endpoint (403) and every endpoint without a token (401).
- **Bug found:** after clean-up, 11 week views remained for a deleted test user. Fixed in `services/schedule.js`. New regression test (fails without the fix, passes with it). Backend **498 passed**, lint clean.
- After the fix: **118/118 twice in a row**, nothing tagged left. Two early runs had stopped before their clean-up and left 80 test timetable periods; I removed them (all had only the test course codes) and the script now cleans that case.
- The dev database now holds what the server creates on first start: the `admin` account and its 11 week views.

## Run 11: class timetables and the CSEA role (2026-12-22)

- Backend: **16 files, 414 tests, all passed.** Lint clean. (Fewer than before because the role matrix lost the student role and the removed endpoints.)
- Frontend: **29 files, 107 tests, all passed.** Lint 0 problems. Build succeeds.
- End-to-end: the first run had 2 failures, both wrong locators in new tests. After fixing them, **42 passed, three runs in a row.** Ports were free afterwards.
- Live check (`scripts/api-smoke.js`) against the running server on a throwaway database: **337/337 checks, 55/55 endpoints** on an empty database, and 335/335 after `seed-dev.js` had filled it (it then uses the existing semester, so it runs two checks fewer).
- Manuals rebuilt: 9 passed; admin 14 pages, student rep 13, faculty 9, CSEA 8.
- Not tested: email content, PDF receipt layout, Firefox and Safari, a real screen reader, speed on Atlas.

## Run 12: Today's Periods for any date and every role (2026-12-22)

- Backend **416 passed**, frontend **109 passed**, lint clean in both. The browser runs include the production build.
- End-to-end: **43 tests, all passed**, run as three isolated groups side by side (each also repeats the 2 seed tests). Manuals rebuilt: 9 passed.

## Run 13: Daily Timetable for faculty and student reps (2026-12-22)

- Backend **415 passed**, frontend **109 passed**, lint clean in both.
- End-to-end: **43 tests, all passed**, in isolated groups side by side (each also repeats the 2 seed tests). Manuals rebuilt: 9 passed.

## Run 14: email notifications (2026-12-22)

- Backend **426 passed** (11 new in `notifications.test.js`), frontend **109 passed**, lint clean in both.
- End-to-end: **43 tests, all passed**, in isolated groups with mail off. Manuals rebuilt: 9 passed.
- Real mailbox: the sign-in was tried with the settings in `backend/.env`. **Gmail refused it (535)**: the password isn't an App Password. No real email has been sent.

## Run 15: password reset by email (2026-12-22)

- Backend **432 passed**, frontend **112 passed**, lint clean in both.
- End-to-end: **45 tests, all passed**, in isolated groups. One follows the reset link from a captured email. Manuals rebuilt: 9 passed.
- Live check on a throwaway database: **339/339 checks, 57/57 endpoints.**
- Real mailbox: with the new App Password in `backend/.env`, the sign-in works and Gmail accepted one test message, sent from the mailbox to itself.

## Run 16: own-server deployment files (2026-12-22)

- Backend **433 passed** (+1, the `HOST` setting). Lint clean.
- The Nginx site (only ports and name changed) in an Nginx 1.27 container, the production build, MongoDB 7 with password checking and the app's limited user, and the backend in production mode under systemd with a read-only system: health, sign-in, reloading inner pages, caching and security headers, compression, a 1.9 MB PDF accepted, a 2.5 MB PDF refused with the app's own message, the backend listening on 127.0.0.1 only, backup and restore as the app user, and restart after a forced kill. All worked, and everything was removed afterwards.
- The download addresses for MongoDB 8.0 and Node 24 answer.
- **Not run:** the installation commands themselves on a clean Ubuntu server, MongoDB 8.0 from its package, `ufw`, Certbot and the HTTPS variant.

## Run 17: names, bulk courses, cutoff, admin bookings, facility types (2026-12-23)

- Backend **468 passed**, frontend **121 passed**, lint clean in both.
- End-to-end: **47 tests, all passed**, in four isolated groups side by side. Manuals rebuilt.
- Live check on a throwaway local database: **377/377 checks, 62/62 endpoints.** `seed-dev.js` ran on the same database.
- The 5-minute cutoff is tested with a set clock in the backend and page tests, not in the browser suite, whose day starts at 08:00.

## Run 18: academic and event bookings (2026-12-23)

- Backend **488 passed**, frontend **136 passed**, lint clean in both.
- End-to-end: **51 tests, all passed**, in six isolated groups side by side, twice. Manuals rebuilt: 9 passed.
- Live check on a throwaway local database: **389/389 checks, 62/62 endpoints**; again after `seed-dev.js` had filled it: 387/387.
- `migrate-event-bookings.js` is covered by `migration.test.js`. On the development database it has only been run as a dry run (8 hall requests to move).

## Run 19: clearer booking pages and menu (2026-12-23)

- Backend **488 passed**, frontend **140 passed**, lint clean in both.
- End-to-end: **52 tests, all passed**, in six isolated groups side by side. In the run before, one test failed because it read the decorative "3 pages" next to Setup as part of the menu entry's name; the test helper was corrected.
- Manuals rebuilt: 9 passed. The new screens were looked at in the screenshots; an undimmed strip above open windows was found there and fixed (`Dialog.jsx`).

## Run 20: course and class of an academic booking (2026-12-23)

- Backend **492 passed**, frontend **141 passed**, lint clean in both. One sign-in test timed out once while both suites ran at the same time; it passed when they ran one after the other.
- End-to-end: **53 tests, all passed**, in six isolated groups; the booking group was run again after correcting the text one test expected. Manuals rebuilt: 9 passed.

## Run 21: free search, reasons and maintenance (2026-12-23)

- Backend **512 passed**, frontend **152 passed**, lint clean in both.
- End-to-end: **56 tests, all passed**, in six isolated groups. Manuals rebuilt: 10 passed. The new screens were looked at in the screenshots; the list of affected classes was then made clearer (it now names the weekday), and the frontend suite, the admin group and the manuals were run again.
- Live check on a throwaway local database: **402/402 checks, 64/64 endpoints.**
- Emails were checked with a stand-in mail server, not a real mailbox.

## Run 22: final test before launch (2026-12-23)

Commit `193bdd5`; no code changed.

- Backend **512 passed**, frontend **152 passed**, end-to-end **56 passed** (desktop and phone size). Lint clean; `npm audit` finds 0 vulnerabilities in the deployed packages.
- A fresh clone installs with `npm ci`; its backend loads and its frontend builds.
- **Production mode** on a throwaway database: 402/402 checks, 64/64 endpoints. Also checked: CORS allows only the configured site, security headers, the 11th wrong password is blocked, no stack traces or secrets in replies and logs, clean shutdown, and no start without `CORS_ORIGINS`.
- **Both migrations** on throwaway copies of two dev backups, one from before the class timetables: applied, and a second run of the event migration changed nothing. Afterwards one account of each role signed in (with passwords set for the check on the copies) and read its data. Not run on production.
- Gmail accepted the sign-in; no email was sent.
- Not covered: the real hosting, Firefox and Safari, a screen reader, and load from many users at once.

## Run 23: holidays, request label and moving to a hall (2026-12-24)

- Backend **516 passed**, frontend **154 passed**, lint clean in both.
- End-to-end: **57 tests, all passed**, in six isolated groups. New: an event on a holiday, booked by faculty and seen by the admin; a student rep moving a class to a hall by request.
- Manuals rebuilt: 10 passed. The new label was looked at in the Academic Booking screenshot.

## Run 24: events on weekends (2026-12-25)

- Backend **518 passed**, frontend **159 passed**, lint clean in both; the frontend builds.
- End-to-end: **57 of 58 passed**, in six isolated groups. New: an event on a Saturday, booked by faculty and seen by the admin.
- The one failure is "CSEA requests a classroom with a PDF": the PDF's new tab stays at `about:blank` in Playwright's headless Chromium 161. The code from before this change fails at the same step, in the same browser. The steps after it (accepting, history) were therefore not run in the browser.
- Manuals rebuilt: 10 passed.
