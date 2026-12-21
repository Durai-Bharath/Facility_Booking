# Known issues and limitations

What is still open after the re-engineering, ordered by how much it matters. Each entry says why it is open and what would close it. Fixed items are in [FIXED_ISSUES.md](FIXED_ISSUES.md).

## Needs your action before or at deployment

| # | Issue | What to do |
|---|---|---|
| K1 | **Credentials have been exposed.** `backend/.env` holds real Atlas passwords, a Gmail App Password and a JWT secret, and `users.txt` lists account passwords. Neither file is committed, but they existed in plain text on shared machines (audit C6). | Rotate the Atlas database user passwords, the Gmail App Password and `JWT_SECRET`, and change every account listed in `users.txt`. Changing `JWT_SECRET` signs everyone out once. |
| K2 | **The data migrations haven't been run on Atlas.** The current code expects the Phase 3 `reservations` data and the Phase 5 auditorium facilities. | Back up, then run `migrate-phase3.js` and `migrate-phase5.js` as described in [MIGRATION.md](MIGRATION.md), as a dry run first. |
| K3 | **Hosting settings.** The backend needs Node ≥ 20.19, `NODE_ENV=production` and `CORS_ORIGINS`. The frontend needs `VITE_BACKEND_URL`. | See [DEPLOYMENT.md](DEPLOYMENT.md). |
| K4 | **The Vercel rewrite is untested.** `frontend/vercel.json` sends every path to the app so that reloading `/history` works. Without a Vercel project it couldn't be tried. | After deploying, open any page except `/` and reload it. |

## Needs a business decision

| # | Issue | Options |
|---|---|---|
| K5 | Hall requests are refused on holidays, but **auditorium requests are accepted on holidays**. The original code did the same, and events on holidays may be intended. | Keep as is, or refuse holidays for auditoriums too (one check in `routes/audiRoutes.js`). |
| K6 | **Deleting a facility leaves its bookings and requests in place**; they still name it. The Facilities page offers "Stop bookings" for facilities in use. | Keep, block deleting a facility that has future bookings, or release them on delete. |

## Agreed behaviour that may surprise users

These follow decisions in [DECISIONS.md](DECISIONS.md) and are working as intended:

- The timetable editor lets two faculty members have the same room in the same period (Q9 left this unchecked). A booking can't take a room that a class holds.
- Adding a holiday, or removing a special Saturday, keeps bookings already made for that day. The admin can free them.
- Today's Periods covers Monday to Friday. On a special working Saturday it points to Facility Booking, which handles those days.
- Users can free their own booking even after its period has started.
- Everyone who can book sees who holds a taken slot (user id only).

## Technical limitations

| # | Limitation | Why it's left | What would change it |
|---|---|---|---|
| K7 | No database transactions. Deleting a user, saving a timetable and changing an enrollment are sequences of writes. A failure partway through leaves a partial change. | Each sequence is ordered so that repeating the action finishes it, and bookings undo themselves on failure. Transactions need a replica set, which Atlas has but the test database doesn't. | Wrap those services in `session.withTransaction` and run the tests on an in-memory replica set. |
| K8 | Tokens live in `localStorage`, and signing out doesn't revoke a token on the server. | React escapes output and the app inserts no raw HTML, so the XSS risk is low. A copied token is valid until it expires (24 h) unless the password changes. | `httpOnly` cookies with CSRF protection, or a server-side token deny-list. |
| K9 | No password strength rule (1–72 characters) and no account lockout beyond the per-address login rate limit. | No requirement asked for them. | A minimum length or complexity rule in `validators/schemas.js`. |
| K10 | Success responses vary (`{ success }`, `{ message }`, plain arrays), and some original URLs are irregular (`/Facilities`, `/allFacilities`, `/audi-…`). | Kept so that existing clients keep working. Errors are uniform (`{ error, code }`). | A versioned `/api/v2` if a second client appears. |
| K11 | `facilities.free` and `facilities.bookedBy` are deprecated fields that never change, but `GET /allFacilities` and `/Facilities` still return them. Nothing reads them. | Removing them means deleting stored data, which needs an approved migration. | A migration that `$unset`s them, plus removal from the schema. |
| K12 | `GET /users` returns every user without paging (about 200 kB for 2,000 users). | It's admin-only, and the Users page searches the whole list in the browser. | Paging like the history lists. |
| K13 | Two moderate `npm audit` advisories in `minimatch`, inside `nodemon`. | Development tool only, never deployed. `npm audit fix --force` would downgrade nodemon. | A nodemon release with a fixed dependency. |

## Not tested

| Area | Why |
|---|---|
| What emails contain (hall receipt, free-slot notices) | Mail is off in every test run, so no real mailbox is used. The receipt PDF is built by the same code that tests exercise for downloads. |
| What's inside the PDF receipts | Tests check that the download happens, not the layout. |
| Firefox and Safari | The E2E suite runs on Chrome. The app uses no browser-specific APIs. |
| A real screen reader | Labels, roles and focus are covered by tests, but no one has used the app with NVDA or VoiceOver. |
| Speed on Atlas | Performance was measured on an in-memory database at production scale. Network time on Atlas adds to each database call, which is why the calls were batched. |
