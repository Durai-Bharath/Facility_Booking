# Authentication and authorization

The server decides who may do what. The frontend hides pages a role can't use, but that's a convenience: every rule below is enforced by the API, and `backend/tests/integration/authorization.test.js` calls every endpoint as every role to prove it.

## Signing in

1. `POST /api/login` with `{ userId, password }`. The password is checked against a bcrypt hash (10 rounds). An unknown user and a wrong password give the same answer (`401 INVALID_CREDENTIALS`), so the response doesn't reveal which user ids exist.
2. Failed attempts are limited to 10 per user id and client address every 15 minutes (`LOGIN_RATE_LIMIT_*`); after that the server answers `429`. Counting per user id means one person's typos don't lock out a whole campus behind one shared IP. Successful logins don't count. Behind a proxy such as Render's, `TRUST_PROXY` (default `1` in production) makes the real client address visible.
3. The server returns a JWT signed with `JWT_SECRET` (HS256 only; at least 32 characters, checked at startup) that holds `userId` and `role` and expires after `JWT_EXPIRES_IN` (default `24h`).

The frontend keeps the token and `{ userId, role, name }` in `localStorage` (`frontend/src/lib/session.js`) and sends `Authorization: Bearer <token>` on every call (`frontend/src/lib/apiClient.js`). Signing out clears both.

## Forgotten passwords

"Forgot password?" on the sign-in page emails a link to the address on the account (`services/passwordReset.js`).

- The link holds a random 256-bit token after `#`, so it never reaches a server log. The database stores only the token's SHA-256 hash.
- It works once, for 30 minutes. A newer link, any password change and a change of email address cancel it.
- The answer is the same whether or not the user ID exists, and it is sent before the lookup, so its timing says nothing either.
- At most 5 requests per user id and address every 15 minutes, and one email per account every two minutes.
- Setting the password signs the user out everywhere and sends them a notice.
- While email is off, the page says so and points to the administrator, who can still set a password.

## Every request

`auth` middleware (`backend/src/middleware/auth.js`):

1. Verifies the token's signature and expiry. A missing, bad or expired token gives `401 UNAUTHORIZED`.
2. Loads the user from the database. The role used for permission checks is the **current** one in the database, not the one in the token, so a role change or a deletion takes effect at once. A deleted user gets `401 ACCOUNT_REMOVED`.
3. Rejects tokens issued before the user's `passwordChangedAt` (`401 PASSWORD_CHANGED`). Changing or resetting a password therefore signs out every other session. The session that made the change receives a fresh token.

On any 401 the frontend clears the session and shows the login page with the reason ("Your session has expired", "Your password was changed…", "Your account no longer exists…"). A 401 from the login form itself is shown as a wrong password instead.

## Roles and permissions

Permissions are named in one place, `backend/src/constants/roles.js`, and routes check them with `requirePermission('<name>')` or `adminOnly`:

| Permission | Roles | Used for |
|---|---|---|
| `viewAvailability` | admin, CSEA, faculty | Which facilities are taken, and by whom (student reps see it per period, in their timetable) |
| `book` | admin, faculty, student rep | Booking any facility by period (reps: not halls) |
| `releaseBooking` | admin, faculty, student rep | Freeing a booking (own, or any for an admin) |
| `viewMyDay` | faculty, student rep | My Schedule: your own classes and bookings on a date |
| `editTimetable` | admin, student rep | Class timetables (reps: their own class) |
| `viewChoices` | admin, faculty, student rep | What is free in a period, for the booking forms |
| `freeClass` | admin, faculty, student rep | Freeing or restoring one date of a class |
| `bookEvent` | admin, CSEA, faculty | Booking a facility for an event (CSEA: a request) |
| `requestClassHall` | student rep | Requesting a hall for your own class |
| `viewRequestsAndHistory` | every role | Requests and events, their PDFs, booking history; withdrawing your own |
| `manage` (`adminOnly`) | admin | Users, facilities, programs, courses, semesters, calendar, approvals |

The full role-by-feature table, and the decisions behind it, are in [DECISIONS.md](DECISIONS.md).

## Whose data

Holding a permission isn't enough. Each endpoint also limits **which records** a caller can reach:

- **Acting user from the token.** Bookings, requests, frees and password changes always act for the signed-in user. A `userId` in the body is dropped by validation (mass-assignment protection).
- **Reads scoped to yourself.** Non-admins get only their own requests, request PDFs and booking history, whatever `?userId=` they send. Profiles: only your own (`403` otherwise). Emails are visible to admins only.
- **Not found looks the same as not yours.** A request PDF or withdrawal for someone else's request answers `404`, exactly as for an id that doesn't exist.
- **Freeing.** A user frees only bookings they made themselves; an admin frees any. A faculty member can also free an extra class a rep booked with them. One date of a timetabled class can be freed by the class's reps, the faculty member who teaches it, or an admin.
- **Class timetables.** A student rep reads and changes only the timetable of the class on their account, whatever class they ask for (`403` otherwise).
- **Shared availability.** Everyone who can book sees who holds a taken slot (name or user id, and for a class its course, class and faculty member). That's agreed behaviour (Q5): it shows names, never documents or emails.

## Other protections

- **Input validation** on every body, query and route parameter (zod schemas in `backend/src/validators/schemas.js`). Unknown keys are dropped. Searches escape regular-expression characters, so a search can't become an expensive or injected pattern.
- **Uploads:** a single PDF, checked by MIME type, at most 2 MB, kept in memory and stored in the database. JSON bodies are limited to 1 MB.
- **Headers:** `helmet` defaults, including no `X-Powered-By`, `nosniff`, a frame-ancestors policy and HSTS.
- **CORS:** only the origins in `CORS_ORIGINS` (required in production). Requests without an `Origin` header (server-to-server, health checks) aren't CORS requests and pass.
- **Errors:** unexpected errors are logged and answered with a generic `500 INTERNAL_ERROR`. Stack traces and database messages never reach the client.
- **Secrets:** they live only in environment variables, which are checked at startup. The server refuses to start in development or test when its database URI equals the production one. Logs never print connection strings (only the host) or passwords.

## Known limitations

- **Tokens in `localStorage`.** Script injected into the page (XSS) could read them. React escapes everything it renders, and the app never inserts raw HTML, which keeps that risk low. Moving to `httpOnly` cookies would also need CSRF protection and a different CORS setup: a possible later change, not done here.
- **Signing out doesn't revoke a token on the server.** A copied token stays valid until it expires (24 h), unless the password is changed or the user is deleted.
- **No account lockout** beyond the per-address rate limit, and no password strength rules beyond 1–72 characters. These were left out because no requirement asked for them.

These are also listed in [KNOWN_ISSUES.md](KNOWN_ISSUES.md).
