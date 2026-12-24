# Known issues and limitations

What is still open after the re-engineering, ordered by how much it matters. Each entry says why it is open and what would close it. Fixed items are in [FIXED_ISSUES.md](FIXED_ISSUES.md).

## Needs your action before or at deployment

| # | Issue | What to do |
|---|---|---|
| K1 | **Credentials have been exposed.** `backend/.env` holds real Atlas passwords, a Gmail App Password and a JWT secret, and `users.txt` lists account passwords. Neither file is committed, but they existed in plain text on shared machines (audit C6). | Rotate the Atlas database user passwords, the Gmail App Password and `JWT_SECRET`, and change every account listed in `users.txt`. Changing `JWT_SECRET` signs everyone out once. |
| K2 | **The data migrations haven't been run on Atlas production.** The current code expects classes, semesters, the new roles and event bookings. | Back up, then run `migrate-class-timetables.js` and `migrate-event-bookings.js` as described in [MIGRATION.md](MIGRATION.md), as a dry run first. |
| K3 | **Hosting settings.** The backend needs Node ≥ 20.19, `NODE_ENV=production` and `CORS_ORIGINS`. The frontend needs `VITE_BACKEND_URL`. | See [DEPLOYMENT.md](DEPLOYMENT.md). |
| K4 | **The Vercel rewrite is untested.** `frontend/vercel.json` sends every path to the app so that reloading `/history` works. Without a Vercel project it couldn't be tried. | After deploying, open any page except `/` and reload it. |

## Needs a business decision

None. See [DECISIONS.md](DECISIONS.md).

## Agreed behaviour that may surprise users

These follow decisions in [DECISIONS.md](DECISIONS.md) and are working as intended:

- Adding a holiday, or removing a special Saturday, keeps bookings already made for that day. The admin can free them.
- Closing a facility for maintenance keeps what is already planned there. The admin sees the list and can free it.
- A class added to a timetable gives way to bookings its room already has; the page lists the dates.
- Freeing a class releases one date. The other weeks stay reserved until the class is removed from the timetable.
- Bookings close 5 minutes before the period starts. Bookings and classes can be freed until it starts, by anyone who may free them.
- Accounts from before names were required are shown by user ID until the admin adds a name.
- All times come from the server's clock. If that is wrong, periods open and close at the wrong time ([TROUBLESHOOTING.md](TROUBLESHOOTING.md#the-servers-clock)).
- A direct booking or class rejects pending requests for the same time, however long they have waited. The booking pages show the count first.
- CSEA no longer book by period. Period bookings they made earlier stay; the admin can free them.
- Admins, CSEA and faculty see who holds a taken slot (name or user id, never the email).
- On weekends and holidays, facilities can be booked or requested only for events. The admin sees and cancels those in Academic Booking, where these days can be chosen.
- A facility, program, course, semester or faculty member that is still in use can't be deleted. The message says what uses it.

## Technical limitations

| # | Limitation | Why it's left | What would change it |
|---|---|---|---|
| K7 | No database transactions. Deleting a user, renaming a facility and adding a class are sequences of writes. A failure partway through leaves a partial change. | Each sequence is ordered so that repeating the action finishes it, and unique indexes and locks prevent double use. Transactions need a replica set, which Atlas has but the test database doesn't. | Wrap those services in `session.withTransaction` and run the tests on an in-memory replica set. |
| K8 | Tokens live in `localStorage`, and signing out doesn't revoke a token on the server. | React escapes output and the app inserts no raw HTML, so the XSS risk is low. A copied token is valid until it expires (24 h) unless the password changes. | `httpOnly` cookies with CSRF protection, or a server-side token deny-list. |
| K9 | No password strength rule (1–72 characters) and no account lockout beyond the per-address login rate limit. | No requirement asked for them. | A minimum length or complexity rule in `validators/schemas.js`. |
| K10 | Success responses vary (`{ success }`, `{ message }`, plain arrays), and some original URLs are irregular (`/Facilities`, `/allFacilities`). | Kept so that existing clients keep working. Errors are uniform (`{ error, code }`). | A versioned `/api/v2` if a second client appears. |
| K11 | `facilities.free` and `facilities.bookedBy` are deprecated fields that never change, but `GET /allFacilities` and `/Facilities` still return them. Nothing reads them. | Removing them means deleting stored data, which needs an approved migration. | A migration that `$unset`s them, plus removal from the schema. |
| K12 | `GET /users` returns every user without paging (about 200 kB for 2,000 users). | It's admin-only, and the Users page searches the whole list in the browser. | Paging like the history lists. |
| K14 | Past use of a room by a class follows the timetable as it is now: changing a class mid-semester also changes what is shown for past dates. | The pages show only dates from today on, and bookings have their own history. | Start and end dates per timetable entry. |
| K15 | Student reps keep their year. At the start of a new academic year, the admin moves each rep to the next year (Users → Edit) or registers new ones. | No rule was given for moving classes up. | A "move all classes up a year" action. |
| K13 | Two moderate `npm audit` advisories in `minimatch`, inside `nodemon`. | Development tool only, never deployed. `npm audit fix --force` would downgrade nodemon. | A nodemon release with a fixed dependency. |

## Not tested

| Area | Why |
|---|---|
| Delivery of each kind of email | Who is emailed, the content and the retries are tested with the mail server replaced. One real test message was accepted by Gmail on 2026-12-22. How each message looks in different mail programs, and whether it lands in spam, is unchecked. |
| What's inside the PDF receipts | Tests check that the download happens, not the layout. |
| Firefox and Safari | The E2E suite runs on Chrome. The app uses no browser-specific APIs. |
| A real screen reader | Labels, roles and focus are covered by tests, but no one has used the app with NVDA or VoiceOver. |
| Speed on Atlas | Performance was measured on an in-memory database at production scale. Network time on Atlas adds to each database call, which is why the calls were batched. |
