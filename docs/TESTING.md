# Testing

Four levels, each with one tool, and none of them can touch a real database. The latest results are in [TEST_REPORT.md](TEST_REPORT.md).

| Level | Run | Count (25 Dec 2026) |
|---|---|---|
| Backend unit + API integration | `cd backend && npm test` | 518 |
| Frontend unit + component | `cd frontend && npm test` | 163 |
| End-to-end (browser) | `cd e2e && npm test` | 59 |
| Lint | `npm run lint` in `backend/` and `frontend/` | 0 problems |
| Production build | `cd frontend && npm run build` | – |

**Live check against a real database:** `backend/scripts/api-smoke.js` (see the [README](../README.md#maintenance-scripts)) walks the real workflows and calls all 62 endpoints as every role against a running server. It cleans up after itself. Use it after a database reset or a deployment.

## Isolation: why tests never reach real data

- Backend tests run with `NODE_ENV=test`, which **skips `backend/.env`**. Each test file starts its own in-memory MongoDB (`mongodb-memory-server`; the first run downloads a binary of about 100 MB).
- Frontend component tests mock the feature's `api.js` and make no network calls.
- E2E starts its own backend on an in-memory database (ports 8199 and 4299), builds the frontend with the API pointed at that backend, writes emails to a file instead of sending them, and fails if the configured production backend URL ends up in the bundle.
- **Time is pinned.** Booking rules depend on "now", so backend tests freeze the clock (`freezeTime`) and E2E shifts it to the next Monday at 08:00 IST, in both the server and the browser. Results don't depend on the day or time zone the tests run in.

## Backend (`backend/tests`)

- `unit/`: configuration rules, campus time, error mapping.
- `integration/`: the real Express app through Supertest.
  - `authorization.test.js`: every endpoint × every role (in `helpers/permissionMatrix.js`), plus 401 without a token.
  - `routeInventory.test.js`: every route the app serves is in the matrix and in [API.md](API.md), and nothing stale is listed.
  - `security.test.js`: identity from the token, own-data rules, query-operator injection, validation.
  - `booking.test.js`: one booking per slot (including simultaneous bookings and a booking racing a new class), windows, freeing, who sees what, special Saturdays, holidays.
  - `timetable.test.js`: who may edit which class, room and faculty clashes, electives, freeing and restoring one date, classes added over bookings.
  - `academic.test.js`: programs, courses, semesters, registering and editing users, facility capacity and renaming.
  - `notifications.test.js`: who is emailed about each event, wording, retries, mail off. The mail server is replaced.
  - `requests.test.js`: events for any facility, who needs a PDF or approval, class requests for halls, pending counts, simultaneous approvals and bookings.
  - `accounts.test.js`: password change and reset, 401 reasons, the token algorithm.
  - `facilityTypes.test.js`: adding, renaming and deleting types, and booking each kind.
  - `facilityDelete.test.js`: a facility still in use (bookings, weekly classes, open requests) can't be deleted (K6).
  - `requestPdf.test.js`, `paging.test.js`, `migration.test.js`, `app.test.js` (headers, CORS, rate limit, errors).

Helpers in `tests/helpers/testApp.js` start the database, build the app, create users per role and freeze time.

## Frontend (`frontend/src/**/*.test.js[x]`)

Vitest with jsdom and React Testing Library. Pages are rendered with `renderPage()` (`src/test/renderPage.jsx`), which supplies a signed-in user, the router and the feedback providers. Tests find elements by role and label, the way a user or a screen reader would.

## End-to-end (`e2e/`)

Playwright, with three projects: `seed` (checks the bundle and seeds data through the API), `desktop` (1280×720) and `mobile` (Pixel 7).

```bash
cd e2e
npm install
npx playwright install chromium   # once; or use an installed Chrome: E2E_BROWSER_CHANNEL=chrome npm test
npm test
npm run report                    # HTML report; traces are kept for failed tests
```

The journeys cover sign-in and sign-out, expired sessions, each role's menu and blocked pages, booking and freeing on the booking pages, a two-browser race for one slot, building a class timetable and freeing one date, direct event bookings, extra classes and hall requests by reps, pending counts, the request → approval → history flow with the PDF, user, facility and academic setup, and phone layouts without sideways scrolling.

To run groups of specs side by side, give each its own `E2E_BACKEND_PORT`, `E2E_FRONTEND_PORT`, `E2E_DIST_DIR` and `--output` folder; each run then has its own server, database and build.

The same harness also rebuilds the user manuals: `npm run manuals` uses `playwright.manuals.config.js` and the specs in `e2e/manuals/`, which the normal test run never picks up. See [CONTRIBUTING.md](../CONTRIBUTING.md#user-manuals).

## Writing a test

- A new API endpoint needs an entry in `tests/helpers/permissionMatrix.js` and a `###` section in `docs/API.md`; the route inventory test fails until both exist. Then add tests for its rules next to the matching feature's tests.
- A bug fix comes with a test that fails without the fix.
- Use the helpers instead of new fixtures. Freeze time whenever a rule depends on the date.
- In the frontend, mock the feature's `api.js`, not axios.
- In E2E, seed through the API (`support/api.js`), use role and label locators, and never wait for fixed times.

## Not covered

What emails contain, what's inside the PDF receipts, Firefox and Safari, real screen readers, and timings on Atlas ([KNOWN_ISSUES.md](KNOWN_ISSUES.md)).
