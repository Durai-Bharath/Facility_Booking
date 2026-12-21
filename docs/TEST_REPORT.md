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
