# API reference

All endpoints are under `/api` and exchange JSON, except two kinds: request submissions, which are `multipart/form-data` because they carry a PDF, and the PDF downloads. Each endpoint has its own `###` heading, and `backend/tests/integration/routeInventory.test.js` fails when an endpoint the app serves is missing here, or when a heading names one it doesn't serve.

Who may call what is in [DECISIONS.md](DECISIONS.md) and [AUTH.md](AUTH.md). In the tables below, **Roles** uses A = admin, S = secretary, F = faculty, R = student rep, T = student.

## Conventions

**Authentication.** Send `Authorization: Bearer <token>` from `POST /api/login`. Every endpoint except login needs it.

**Validation.** Bodies, query strings and route parameters are checked before anything runs. Unknown fields are dropped, so a client can't set fields it shouldn't (for example a `userId` on a booking). Types are strict: dates are `YYYY-MM-DD`, times are `HH:MM` (24-hour), and ids are 24-character hex strings. A `periodId` is `"<period 1–8>-<day 1–5>"` (for example `"3-2"` is period 3 on Tuesday).

**The acting user.** Requests, bookings and frees always act for the signed-in user. Where an endpoint accepts `?userId=`, only admins can use it to look at someone else. Everyone else always gets their own data.

**Errors** have one shape:

```json
{ "error": "Readable message for the user", "code": "MACHINE_CODE", "details": [{ "field": "body.date", "message": "must be a date in YYYY-MM-DD format" }] }
```

`details` is present only for validation errors. Stack traces and database messages are never sent; they go to the server log.

| Status | `code` | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Input failed validation (`details` lists every problem) |
| 400 | `BAD_REQUEST`, `WRONG_PASSWORD`, `OWN_ACCOUNT`, `INVALID_FILE_TYPE` | A business rule refused it (past period, holiday, outside the booking window, …) |
| 401 | `UNAUTHORIZED` | No token, or a bad or expired one |
| 401 | `PASSWORD_CHANGED` | The token was issued before the user's password was changed or reset |
| 401 | `ACCOUNT_REMOVED` | The user has been deleted |
| 401 | `INVALID_CREDENTIALS` | Wrong user id or password at login |
| 403 | `FORBIDDEN` | The role may not do this, or the user tried to free someone else's booking |
| 404 | `NOT_FOUND` | No such record, or one the caller may not see (the two look the same) |
| 409 | `CONFLICT`, `DUPLICATE`, `FACILITY_IN_USE` | Slot already taken, request already decided, user id already exists, facility still in use |
| 413 | `PAYLOAD_TOO_LARGE` | Upload over 2 MB, or a JSON body over 1 MB |
| 429 | `TOO_MANY_REQUESTS` | Too many failed logins (10 per user id and address per 15 minutes by default) |
| 500 | `INTERNAL_ERROR` | Anything unexpected (logged on the server) |

**Paged lists** (`/booking-history`, `/hall-requests/filter`) take `limit` (1–500, default 100) and `skip` (default 0). The response body is still a plain array, and the total number of matches is in the `X-Total-Count` header, which CORS exposes to the frontend.

**Time.** All dates and times are campus time (Asia/Kolkata), whatever the server's own time zone. The eight periods are fixed:

| Period | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|---|---|
| Time | 08:30–09:20 | 09:25–10:15 | 10:30–11:20 | 11:25–12:15 | 13:10–14:00 | 14:05–14:55 | 15:00–15:50 | 15:55–16:45 |

The authoritative times are `PERIOD_TIMES` in `backend/src/services/schedule.js`.

**Health.** `GET /health` (outside `/api`, no token) answers `200 {"status":"ok","database":"connected"}`, or `503` with `"degraded"` when the database is unreachable.

---

## Authentication and accounts

### `POST /api/login`

Public. Body: `{ userId, password }`. Returns `{ success: true, token, userId, role }`. Tokens last `JWT_EXPIRES_IN` (default 24 h). A wrong id or password gives `401 INVALID_CREDENTIALS`, and repeated failures give `429` for that user id from that address.

### `POST /api/account/password`

Any signed-in user. Body: `{ currentPassword, newPassword }` (new password: 1–72 characters). Returns `{ message, token }`. The new token keeps this session signed in; the user's other sessions get `401 PASSWORD_CHANGED`. A wrong current password gives `400 WRONG_PASSWORD`, not a 401, so the client doesn't treat it as an expired session.

### `POST /api/register`

A. Body: `{ userId, password, role, email }`. `role` is one of `admin`, `secretary`, `faculty`, `student_rep`, `student`. Returns `201 { message }`. An existing id gives `409 DUPLICATE`.

### `POST /api/register/bulk`

A. Body: `{ users: [{ userId, password, role, email }, …] }`, 1–1000 rows. Each row is checked on its own. Returns `{ created: [userId…], failed: [{ userId, reason }…] }`. Rows can fail validation, appear twice in the upload, or already exist.

## Users

### `GET /api/users`

A. Every user as `{ userId, role, email }`.

### `GET /api/users/:userId`

Any signed-in user, but only for their own id; admins may ask about anyone. Returns `{ userId, role, email }`. Anyone else's id gives `403`.

### `POST /api/users/:userId/password`

A. Body: `{ newPassword }`. Sets a new password for another user and signs them out everywhere. Your own id gives `400 OWN_ACCOUNT` (use `/account/password`).

### `DELETE /api/users/:userId`

A, not on their own account. Deletes the user, but keeps their booking history (shown as "<id> (deleted)"), releases their future bookings and withdraws their pending and future accepted requests (Q10). Their timetable and enrollment are removed.

### `POST /api/users/bulk-delete`

A. Body: `{ userIds: [...] }`. The caller's own id is skipped. Returns `{ deleted: [...], failed: [{ userId, reason }] }`.

## Timetable and week view

### `GET /api/weekperiod-details`

Any signed-in user; admins may pass `?userId=`. The current week's 40 periods (Mon–Fri × 8), each:

```json
{ "periodNo": 3, "day": 2, "periodId": "3-2", "free": false, "roomNo": "KP101", "lab": "", "projector": "P1",
  "courseCode": "CS101", "staffName": "Dr. Meena", "facultyId": "fac1", "ownBookings": ["P1"], "startTime": "10:30", "endTime": "11:20" }
```

`ownBookings` lists what the caller booked themselves, which is what they can free. A period with nothing scheduled or booked has `free: true` and empty fields. The week is generated on the first call if it doesn't exist yet.

### `POST /api/timetable`

A. Body: `{ userId, periods: [40 × { periodNo, day, free?, roomNo?, courseCode?, staffName?, lab?, startTime, endTime }] }`. Each day and period combination must appear exactly once. Replaces the faculty member's timetable, re-reserves their classes from today on, and updates the week view of everyone in their courses. Returns `{ success, timetable, conflicts }`. `conflicts` lists existing bookings that now clash with a class; they are kept, and the admin decides what to do with them.

### `GET /api/timetable`

A. `?userId=`. Returns `{ periods: [...] }` sorted by day, then period (empty if none is set).

## Booking rooms, labs and projectors

The same rules apply to both booking pages (`backend/src/services/booking.js`):

- The date must be a working day: a weekday that isn't a holiday, or a special Saturday that follows a weekday.
- The period must not have started yet.
- The date must fall within the role's window: student reps get today plus 6 days; faculty and secretaries get 60 days.
- The facility must exist and be open for booking.
- In one period, a user can hold one room or lab plus one projector.
- The database rejects a second booking of the same slot, even when two arrive at the same moment (`409`). A timetabled class in that room also counts as taken.
- A booking made for a course period also appears in the week view of that course's students and reps, for that faculty member's section only (Q7).

### `GET /api/rooms`

A S F R. `?periodId=`. Every bookable room as `{ name, type, free }` for that period of the current week.

### `GET /api/labs`

A S F R. As `/rooms`, for labs.

### `GET /api/projectors`

A S F R. `?periodId=`. The projectors that are **in use** in that period of the current week, as `{ name, type }`. The today's-periods page combines this with `/facilities/projectors`.

### `POST /api/book-room`

F R. Body: `{ periodId, roomName, courseCode?, facultyId? }`, for the current week. `courseCode` (with `facultyId` if two faculty members teach that code) must be one of the caller's own courses. Without it, the class in that period, if there is one, decides who else sees the booking. Returns `{ success: true }`.

### `POST /api/book-lab`

F R. As `/book-room`, with `labName`.

### `POST /api/book-projector`

F R. Body: `{ periodId, projectorName }`. Returns `{ success: true }`.

### `POST /api/free-period/:periodId`

F R. Frees **the caller's own** bookings in that period of the current week (Q3). Returns `{ success: true, freed: [{ name, type }] }`. A period that holds only someone else's booking or a timetabled class gives `403`; ask an admin. A period with nothing in it gives `400`.

### `GET /api/faculty/facilities/available`

A S F R. `?date=&slot=` (`slot` is 0–7, meaning periods 1–8). Every bookable room, lab and projector with `free: true|false`. If the caller already holds a room or lab in that period, only projectors are offered; if they also hold a projector, the list is empty. A date that isn't a working day gives `400`.

### `POST /api/faculty/facilities/book`

S F R. Body: `{ date, slot, facility, type }`, where `type` is `room`, `lab` or `projector`. Books for the caller on any working date in their window. Returns `{ message }`.

## Facilities

### `GET /api/allFacilities`

Any signed-in user. Every facility that's open for booking (full documents).

### `GET /api/facilities/projectors`

Any signed-in user. Bookable projectors as `{ name, type }`.

### `GET /api/facilities/auditoriums`

Any signed-in user. Auditoriums that can be requested, as `{ name, location, capacity, features }`, sorted by name.

### `GET /api/Facilities`

A. Every facility, including ones that are closed for booking. (The capital F is kept from the original API.)

### `POST /api/facilities`

A. Body: `{ name, type, bookable?, location?, capacity?, features? }`. `type` is one of `room`, `lab`, `projector`, `hall`, `auditorium`. Returns `201` with the facility. A duplicate name gives `409 DUPLICATE`.

### `PUT /api/facilities/:id`

A. Body: any of `{ bookable, location, capacity, features }`. The name and type can't be changed. Returns the facility. Setting `bookable: false` ("Stop bookings") stops new bookings and requests; existing ones stay.

### `DELETE /api/facilities/:id`

A. Deletes the facility, unless it is still in use from today on (K6). In use means: a booking or a timetabled class that isn't cancelled (rooms, labs, projectors), or a pending or accepted request (halls, auditoriums). Past use doesn't count, and its records keep the name.

- **409 `FACILITY_IN_USE`**: `{ error: "KP101 can't be deleted: it still has 3 timetabled classes. Use \"Stop bookings\" instead, or free them first.", code, details: { bookings, classes, requests } }`.
- **404**: no facility with that id.

## Hall requests

Workflow (`backend/src/services/requests.js`): `pending → accepted | rejected`, then `pending | accepted → withdrawn`. Accepting checks for an overlapping accepted request while holding a lock, so two overlapping requests can never both be accepted. Accepting also rejects every overlapping pending request. Only the admin decides (Q1).

### `POST /api/hall-request`

S F R. `multipart/form-data` with fields `hallName`, `date`, `startTime`, `endTime`, `eventName` (up to 200 characters), and `pdf` (one PDF of at most 2 MB, required). The hall must exist and be open for booking. The date can't be a holiday, and the start must be in the future and within the role's window. The time can't overlap an accepted request for that hall (`409`). Returns `{ success: true }`.

### `GET /api/hall-requests`

A S F R. `?status=pending|accepted|rejected|withdrawn`; admins may also pass `?userId=`. Admins see everyone's requests, and everyone else only their own, newest first. Each request:

```json
{ "_id": "…", "userId": "fac1", "hallName": "Seminar Hall A", "date": "2027-01-06", "startTime": "10:00", "endTime": "11:00",
  "eventName": "Guest lecture", "status": "pending", "bookedAt": "2026-12-28T03:00:00.000Z", "hasPdf": true }
```

The PDF itself is never included in a list. Fetch it with `GET /api/hall-requests/:id/pdf`.

### `GET /api/hall-requests/filter`

A S F R. The history search, paged. `?hallName=` (case-insensitive "contains"), `?date=`, `limit`, `skip`. Newest first, with `X-Total-Count`. Non-admins search only their own requests.

### `GET /api/hall-requests/slots`

A S F R. `?hallName=&date=`. The accepted requests for that hall on that date (the times already taken), in the same shape as above.

### `GET /api/hall-requests/:id/pdf`

A S F R. The supporting PDF (`Content-Type: application/pdf`, `Cache-Control: private, no-store`). The admin can fetch any request's file; everyone else only their own. Someone else's request gives the same `404` as a missing one.

### `POST /api/hall-requests/:id/status`

A. Body: `{ status: "accepted" | "rejected" | "withdrawn" }`. Only a pending request can be accepted or rejected; a pending or accepted one can be withdrawn. When a request is accepted and mail is configured, the requester is emailed a PDF receipt. Returns `{ success: true }`. A request that has already been decided gives `409`.

### `POST /api/hall-requests/:id/withdraw`

S F R, own requests only. Withdraws a pending request at any time, or an accepted one until the event starts (Q6), which frees the hall. Returns `{ success: true }`.

## Auditorium requests

Same workflow as hall requests. Faculty and secretaries may request (not student reps). The venue must be an auditorium facility that's open for booking (Q13).

### `POST /api/audi-request`

S F. `multipart/form-data`: `venue`, `date`, `startTime`, `endTime`, `eventName`, `additionalInfo` (optional, up to 1000 characters), and `pdf` (required, at most 2 MB). Returns `{ message }`. Unlike hall requests, holidays are not refused (see [KNOWN_ISSUES.md](KNOWN_ISSUES.md)).

### `GET /api/audi-requests`

A S F R. As `/hall-requests`, with `venue` and `additionalInfo` instead of `hallName`. Student reps can't create auditorium requests, so their list is always empty.

### `GET /api/audi-requests/:id/pdf`

A S F R. As `/hall-requests/:id/pdf`.

### `POST /api/audi-requests/:id/status`

A. As `/hall-requests/:id/status`, except that no receipt email is sent.

### `POST /api/audi-requests/:id/withdraw`

S F, own requests only. As `/hall-requests/:id/withdraw`.

## Booking history

### `GET /api/booking-history`

A S F R. Paged, newest first, with `X-Total-Count`. Filters: `?facilityName=` (case-insensitive "contains"), `?facilityType=`, and `?date=` (the day the entry was logged). Admins see everyone's history, and everyone else only their own. Each entry:

```json
{ "_id": "…", "userId": { "userId": "fac1" }, "periodId": "3-2", "usageDate": "2027-01-05T00:00:00.000Z",
  "facility": { "name": "KP101", "type": "room", "free": false }, "date": "2026-12-28T03:10:00.000Z" }
```

`facility.free` is `false` for a booking and `true` for a release. `usageDate` is the campus date the booking is for, and `date` is when the entry was logged. A deleted user shows as `{ "userId": "fac1 (deleted)" }`.

## Course enrollment

### `GET /api/enrollment/courses`

Any signed-in user; admins may pass `?userId=`. A faculty member gets their own courses; a student or rep gets every course they're enrolled in. Each course is `{ courseCode, courseName, lab, staffName, facultyId }`.

### `GET /api/enrollment/all`

A. Every enrollment document.

### `GET /api/enrollment/course-groups`

A. One entry per (faculty, course): `{ facultyId, staffName, courseCode, courseName, lab, studentReps, students }`.

### `POST /api/enrollment`

A. Body: `{ facultyId, staffName, courses: [{ courseCode, courseName, lab, studentReps?, students? }] }` (1–50 courses). Creates or replaces that faculty member's enrollment and updates the week views of everyone added or removed. Returns the enrollment.

### `PATCH /api/enrollment/:facultyId/courses/:courseCode`

A. Body: any of `{ addStudents, removeStudents, addReps, removeReps }` (lists of user ids). Returns the enrollment.

### `DELETE /api/enrollment/:facultyId`

A. Removes the faculty member's enrollment and timetable, along with their timetabled classes from today on.

## Calendar, usage and admin overrides

### `GET /api/admin/available-week-dates`

Any signed-in user. The working dates from today on, as a sorted list of `YYYY-MM-DD` strings: the weekdays of generated weeks, plus special Saturdays, minus holidays.

### `GET /api/admin/holidays`

Any signed-in user. `[{ date, label }]`, sorted by date.

### `POST /api/admin/holidays`

A. Body: `{ dates: [...], label? }` (1–366 dates). Adds the holidays, or relabels ones that exist. Bookings already made for those days are kept. Returns `{ added, skipped }`.

### `DELETE /api/admin/holidays/:date`

A. Removes a holiday.

### `GET /api/admin/usage-status`

A S F R. `?date=`. Who is using what on that date, keyed by facility name:

```json
{ "KP101": { "name": "KP101", "type": "room", "usage": [{ "periodNo": 1, "startTime": "08:30", "endTime": "09:20", "bookedBy": "fac1", "source": "timetable", "courseCode": "CS101" }] },
  "Seminar Hall A": { "name": "Seminar Hall A", "type": "hall", "usage": [{ "startTime": "10:00", "endTime": "11:00", "bookedBy": "fac1", "eventName": "Guest lecture" }] } }
```

`source` is `booking` or `timetable`. A class the admin has cancelled for that date isn't listed.

### `GET /api/admin/special-days`

Any signed-in user. `[{ date, followsDay, label }]`. `followsDay` is 1–5 (Monday–Friday), or `null` for a Saturday with no timetable.

### `POST /api/admin/special-days`

A. Body: `{ date, followsDay?, label? }`. The date must be a Saturday. A Saturday that follows a weekday runs that day's timetable, so its classes occupy their rooms (Q8). Returns the special day.

### `DELETE /api/admin/special-days/:date`

A. Removes the special day and its classes. Bookings made for it are kept. Returns `{ message, bookingsKept }`.

### `GET /api/admin/weektable-coverage`

A. `{ latestWeekStart }`: the Monday of the last week that has been generated, or `null`.

### `POST /api/admin/generate-weektables`

A. Body: `{ tillDate }`, at most 400 days ahead. Generates week views and class reservations for every user up to the week containing that date. On startup the server already does this for the next 60 days. Returns `{ success, created, skipped, users }`.

### `POST /api/admin/free-slot-period`

A. Body: `{ facilityName, date, periodNo, type?, userId? }`. Releases whatever holds that facility in that period. A booking is deleted, and a timetabled class is cancelled for that date only. The affected users are emailed if mail is configured. Returns `{ message }`.

### `POST /api/admin/free-slot-hall`

A. Body: `{ hallName, date, startTime, endTime, userId }`. Withdraws that user's accepted hall request covering the time, and emails them. Returns `{ message }`.
