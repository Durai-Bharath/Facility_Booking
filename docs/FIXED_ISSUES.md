# Fixed issues

Every issue from the audit ([AUDIT_REPORT.md](AUDIT_REPORT.md) §4), with what was done, the phase that did it, and how it was verified. Phase details are in [IMPLEMENTATION_LOG.md](IMPLEMENTATION_LOG.md), and test runs are in [TEST_REPORT.md](TEST_REPORT.md). Items not fully fixed are also listed in [KNOWN_ISSUES.md](KNOWN_ISSUES.md).

**Status:** ✔ fixed · ◐ partly fixed (the rest is a known issue) · ✋ needs your action

## Critical

| # | Issue | Status | What was done | Verified by |
|---|---|---|---|---|
| C1 | Identity spoofing: endpoints trusted `userId` from the client | ✔ | The acting user always comes from the token. Client `userId`s are dropped, and reads are scoped to the caller. (Phase 2) | `security.test.js`; E2E "requests use the signed-in user" |
| C2 | No conflict check: two users could book the same room and period | ✔ | A `reservations` collection with a unique index per facility, date and period, plus a check against timetabled classes. (Phase 3) | Five simultaneous bookings: 1 succeeds, 4 get `409` (`booking.test.js`); E2E two-browser race |
| C3 | Overlapping hall requests could both be accepted; a rejected one could be accepted later | ✔ | Only pending requests can be decided. Accepting re-checks overlaps under a lock and rejects overlapping pending requests. Auditoriums are covered too. (Phase 3) | `requests.test.js` (incl. concurrent accepts); E2E two-admin approval |
| C4 | No server-side role checks outside the admin pages | ✔ | A permission map plus `requirePermission` on every route, matching [DECISIONS.md](DECISIONS.md). (Phase 2) | `authorization.test.js`: every endpoint × every role; `routeInventory.test.js` keeps the list complete |
| C5 | Development and tests used the production database | ✔ | `MONGODB_URI` per environment; startup refuses the production URI outside production. Tests use in-memory MongoDB and skip `.env`. (Phase 0–1) | `config.test.js`; all test runs |
| C6 | Secrets and default credentials in the repo | ◐ ✋ | `.env` and `users.txt` are never committed; there are `.env.example` templates, no default admin password, and startup checks the configuration. (Phase 0–1). **The credentials themselves still need rotating** (see KNOWN_ISSUES). | `git ls-files`; checked before every commit |

## High

| # | Issue | Status | What was done | Verified by |
|---|---|---|---|---|
| H1 | Anyone could list all requests with their PDFs, any user's email, everyone's history | ✔ | Non-admins see only their own requests and history. Emails are visible to admins only. Lists carry `hasPdf`, and the file comes from an owner-checked endpoint. (Phases 2, 7) | `security.test.js`, `requestPdf.test.js` |
| H2 | No input validation | ✔ | A zod schema for every body, query and parameter; unknown keys are dropped. (Phase 2) | `security.test.js`, `app.test.js`, `requests.test.js` |
| H3 | Internal error details leaked | ✔ | Central error handler, `{ error, code }` everywhere; details go to the log. (Phases 1, 7) | `errorHandler.test.js`, `app.test.js` |
| H4 | NoSQL operator injection through JSON bodies | ✔ | Schemas accept only strings and numbers where those are expected; searches escape regex characters. (Phase 2) | `security.test.js` "query operators never reach the database" |
| H5 | Business logic depended on the server's time zone | ✔ | All dates and times go through `lib/campusTime.js` (Asia/Kolkata). (Phase 3) | `campusTime.test.js` (fixed instants); E2E on a shifted clock |
| H6 | History recorded the wrong usage date | ✔ | `usageDate` is the date of the booked period. (Phase 3) | `booking.test.js` |
| H7 | Deleted users and changed roles kept access for 24 h | ✔ | `auth` loads the user and their current role on every request; a password change signs out other sessions. (Phases 2, 5) | `accounts.test.js` (401 codes) |
| H8 | Multi-step writes weren't atomic | ◐ | Bookings undo themselves if the follow-up steps fail. A timetable save inserts the new periods before deleting the old ones. User deletion removes the user record last, so a retry finishes the job. There are no database transactions (see KNOWN_ISSUES). (Phase 3) | `booking.test.js` |
| H9 | Home page showed fake numbers and dead buttons | ✔ | A per-role summary from real data, plus shortcuts (Q11). (Phases 4–5) | `HomePage.test.jsx`; E2E menus |
| H10 | No automated tests | ✔ | 498 backend, 111 frontend and 41 end-to-end tests. (Phases 1–7) | [TEST_REPORT.md](TEST_REPORT.md) |
| H11 | Lint crashed | ✔ | ESLint fixed for the frontend and added for the backend; both report 0 problems. (Phases 1, 4) | Each gate |
| H12 | Vulnerable dependencies | ✔ | Upgrades; `npm audit --omit=dev` reports 0 in both packages. (Phase 7) | Run 7 audit |
| H13 | No helmet, open CORS, no login rate limit | ✔ | helmet, a CORS allow-list, and a failed-login limit per user and address. (Phase 1) | `app.test.js` (headers, CORS, login limit) |

## Medium

| # | Issue | Status | What was done | Verified by |
|---|---|---|---|---|
| M1 | Duplicate booking systems and dead code | ✔ | One booking service behind both pages; the dead page was removed. (Phases 3–4) | `booking.test.js`; E2E both pages |
| M2 | No layering, duplicated helpers | ✔ | Routes → services → models; shared `lib/` helpers. (Phases 1–3) | Code layout ([ARCHITECTURE.md](ARCHITECTURE.md)) |
| M3 | Bookings spread to other sections that share a course code | ✔ | Course groups are `(faculty, course)` (Q7). (Phase 3) | `booking.test.js` "course groups are per faculty" |
| M4 | "Free" cancelled a class for a whole course group | ✔ | Users free only their own bookings (Q3); admins can cancel one date of a class. (Phases 2–3) | `booking.test.js`; E2E |
| M5 | Week views merged by array index after a timetable change | ✔ | Views are rebuilt from reservations, never merged. (Phase 3) | `booking.test.js` |
| M6 | Stale views after enrollment or user changes | ✔ | Every change rebuilds the affected users' views. (Phase 3) | `booking.test.js`, `accounts.test.js`; E2E enrollment journey |
| M7 | Freeing a Saturday slot didn't free it | ✔ | Overrides work on reservations, so every date is handled the same way. (Phase 3) | `booking.test.js` "admin overrides" |
| M8 | Loading every week view; sequential startup queries; PDFs in lists; no paging | ✔ | Reservation queries, paged history, indexes found with `explain()`, batched week generation (41.4 s → 5.6 s), PDFs on demand. (Phases 3, 7) | `paging.test.js`; Run 7 measurements |
| M9 | Inconsistent responses and URLs | ◐ | Every error is `{ error, code }`. Success bodies and the original URLs (`/Facilities`, `/allFacilities`, `/audi-…`) are kept so existing clients keep working (see KNOWN_ISSUES). (Phases 1, 7) | `errors.test.js`; [API.md](API.md) |
| M10 | No auth context; `localStorage` read in about 12 places | ✔ | `AuthProvider` and a single session module. (Phase 4) | `auth.test.jsx`, `apiClient.test.js` |
| M11 | No layout; the sidebar remounted on every page | ✔ | One `AppLayout`; menus come from the route config. (Phase 4) | `App.test.jsx`, `routes.test.js`; E2E menus |
| M12 | `alert()`/`confirm()`; errors shown as empty lists | ✔ | Toasts and an accessible confirm dialog; loading, error and empty states on every page. (Phase 4) | `FeedbackProvider.test.jsx`, `useApi.test.jsx`; E2E |
| M13 | Accessibility gaps | ✔ | Labels, text alongside colour, focus outlines, a keyboard-usable menu and dialogs, screen-reader names on grid buttons. (Phases 4–6) | Component tests; E2E role-based locators. A real screen reader hasn't been tried (KNOWN_ISSUES). |
| M14 | Inconsistent visual design | ✔ | A design system ([DESIGN_SYSTEM.md](DESIGN_SYSTEM.md)) and every page redesigned. (Phase 5) | 44 screenshots (Run 5); E2E mobile overflow check |
| M15 | Times compared as strings without format checks | ✔ | `HH:MM` enforced by validation, so string comparison is safe. (Phase 2) | `security.test.js`, `app.test.js`, `requests.test.js` |
| M16 | Auditoriums hard-coded in the frontend | ✔ | Auditoriums are facilities the admin manages (Q13), plus a migration. (Phase 5) | `requests.test.js`, `migration-phase5.test.js`; E2E |
| M17 | Users couldn't see pending requests or withdraw them | ✔ | My Requests shows every status, with Withdraw (Q6). (Phase 3) | `requests.test.js`; E2E withdrawal |

## Low

| # | Issue | Status | What was done | Verified by |
|---|---|---|---|---|
| L1 | Unused dependencies and assets | ✔ | Removed, including an 8.6 MB image. (Phase 4) | Build output |
| L2 | One 958 kB bundle; silent error handlers | ✔ | Pages load on demand (entry 313 kB); no silent catch-all handlers are left. (Phases 4, 7) | Build output; code search |
| L3 | Inconsistent naming | ✔ | Pages renamed by feature (`HistoryPage`, `RequestsPage`, …); API paths unchanged. (Phase 4) | — |
| L4 | README inconsistent; no `.env.example` | ✔ | README rewritten; templates for both packages. (Phases 0, 8) | Setup re-run in Phase 8 |
| L5 | `.DS_Store`, no `engines`, no EditorConfig, no backend lint | ✔ | All addressed. (Phases 0–1) | `git ls-files` |
| L6 | Sunday mapped to Monday; dates built in UTC | ✔ | Replaced by `campusTime` helpers. (Phases 3–4) | `campusTime.test.js` (both packages) |
| L7 | Email failures swallowed silently | ✔ | Logged as warnings; mail is off cleanly when unconfigured. (Phase 1) | `config.test.js` (mail off unless configured). What emails contain isn't tested (KNOWN_ISSUES). |

## Found later and fixed

| Found in | Issue | Fix |
|---|---|---|
| Live API check on the dev database | Deleting a faculty member, then a rep who had booked for that faculty's course, re-created 11 weeks of views for the deleted faculty member | Views are rebuilt only for users that still exist (`rebuildViews` in `services/schedule.js`); test in `booking.test.js` |
| Phase 6 (E2E) | Facility Usage scrolled sideways on phones | Hidden text kept inside its scroll area |
| Phase 6 | The calendar looked as if the 1st was selected after changing month | Styling of the keyboard-focus day |
| Phase 6 | Users signed out by a password change were told "session expired" | 401 codes with a specific message |
| Phase 6 | The duplicate-user message showed a field name | "A user with ID X already exists." |
| Phase 6 | Hall request history had no event name | Event column, also in the CSV |
| Phase 6 | Grid and toggle buttons had no names for screen readers | `aria-label`s |
| Phase 8 | No Vercel rewrite, so reloading any page except `/` gave 404 on Vercel | `frontend/vercel.json` (not tested on Vercel: see KNOWN_ISSUES) |
| Phase 8 | The token check accepted any HMAC algorithm | Pinned to HS256 and tested |
| Phase 8 | The Student Rep error said "within 7 days"; the rule is today plus 6 | Message corrected |
| Phase 8 | Admin free-slot replies said "user notified" even with mail off | They say so only when an email is sent |
