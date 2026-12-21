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
