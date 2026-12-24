# API reference

All endpoints are under `/api` and exchange JSON, except two kinds: request submissions, which are `multipart/form-data` because they carry a PDF, and the PDF downloads. Each endpoint has its own `###` heading, and `backend/tests/integration/routeInventory.test.js` fails when an endpoint the app serves is missing here, or when a heading names one it doesn't serve.

Who may call what is in [DECISIONS.md](DECISIONS.md) and [AUTH.md](AUTH.md). In the tables below, roles are written A = admin, C = CSEA, F = faculty, R = student rep.

## Conventions

**Authentication.** Send `Authorization: Bearer <token>` from `POST /api/login`. Every endpoint except login and password reset needs it.

**Validation.** Bodies, query strings and route parameters are checked before anything runs. Unknown fields are dropped, so a client can't set fields it shouldn't (for example a `userId` on a booking). Types are strict: dates are `YYYY-MM-DD`, times are `HH:MM` (24-hour), and ids are 24-character hex strings. A `periodNo` is 1–8 and a weekday `day` is 1–5 (Monday–Friday). A `classKey` is `"<programId>|<year>|<batch>"` and identifies one class.

**The acting user.** Requests, bookings and frees always act for the signed-in user. Where an endpoint accepts `?userId=`, only admins can use it to look at someone else. Everyone else always gets their own data.

**Errors** have one shape:

```json
{ "error": "Readable message for the user", "code": "MACHINE_CODE", "details": [{ "field": "body.date", "message": "must be a date in YYYY-MM-DD format" }] }
```

`details` is present only for validation errors. Stack traces and database messages are never sent; they go to the server log.

| Status | `code` | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Input failed validation (`details` lists every problem) |
| 400 | `RESET_LINK_INVALID` | The password reset link was used, replaced or has expired |
| 400 | `BAD_REQUEST`, `WRONG_PASSWORD`, `OWN_ACCOUNT`, `INVALID_FILE_TYPE` | A business rule refused it (past period, holiday, outside the booking window, …) |
| 401 | `UNAUTHORIZED` | No token, or a bad or expired one |
| 401 | `PASSWORD_CHANGED` | The token was issued before the user's password was changed or reset |
| 401 | `ACCOUNT_REMOVED` | The user has been deleted |
| 401 | `INVALID_CREDENTIALS` | Wrong user id or password at login |
| 403 | `FORBIDDEN` | The role may not do this, or the user tried to free someone else's booking |
| 404 | `NOT_FOUND` | No such record, or one the caller may not see (the two look the same) |
| 409 | `CONFLICT`, `DUPLICATE` | Slot already taken, request already decided, name or id already exists |
| 409 | `TIMETABLE_CLASH` | Another class already has that room or faculty member in the period |
| 409 | `FACILITY_IN_USE`, `TYPE_IN_USE`, `PROGRAM_IN_USE`, `COURSE_IN_USE`, `SEMESTER_IN_USE`, `FACULTY_IN_TIMETABLE` | Can't be deleted because something still uses it |
| 413 | `PAYLOAD_TOO_LARGE` | Upload over 2 MB, or a JSON body over 1 MB |
| 429 | `TOO_MANY_REQUESTS` | Too many failed logins (10 per user id and address per 15 minutes by default) |
| 503 | `EMAIL_OFF` | A reset link was asked for while email is off |
| 500 | `INTERNAL_ERROR` | Anything unexpected (logged on the server) |

**Paged lists** (`/booking-history`, `/requests/filter`) take `limit` (1–500, default 100) and `skip` (default 0). The response body is still a plain array, and the total number of matches is in the `X-Total-Count` header, which CORS exposes to the frontend.

**Time.** All dates and times are campus time (Asia/Kolkata), whatever the server's own time zone. The eight periods are fixed:

| Period | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|---|---|
| Time | 08:30–09:20 | 09:25–10:15 | 10:30–11:20 | 11:25–12:15 | 13:10–14:00 | 14:05–14:55 | 15:00–15:50 | 15:55–16:45 |

The authoritative times are `PERIOD_TIMES` in `backend/src/constants/periods.js`.

**Health.** `GET /health` (outside `/api`, no token) answers `200 {"status":"ok","database":"connected"}`, or `503` with `"degraded"` when the database is unreachable.

---

## Authentication and accounts

### `POST /api/login`

Public. Body: `{ userId, password }`. Returns `{ success: true, token, userId, role, name }`. Tokens last `JWT_EXPIRES_IN` (default 24 h). A wrong id or password gives `401 INVALID_CREDENTIALS`, and repeated failures give `429` for that user id from that address.

### `POST /api/password-reset`

Public ("Forgot password"). Body: `{ userId }`. Emails a one-time link to the account's address, valid for 30 minutes. The answer is always `200 { message }`, whether or not the user exists. A second request within two minutes sends nothing. Limited to 5 per user id and address every 15 minutes (`429`). When email is off: `503 EMAIL_OFF`.

### `POST /api/password-reset/confirm`

Public. Body: `{ token, newPassword }`, with the token from the link. Sets the password and signs the user out everywhere. An unknown, used or expired token gives `400 RESET_LINK_INVALID`. Returns `{ message }`.

### `POST /api/account/password`

Any signed-in user. Body: `{ currentPassword, newPassword }` (new password: 1–72 characters). Returns `{ message, token }`. The new token keeps this session signed in; the user's other sessions get `401 PASSWORD_CHANGED`. A wrong current password gives `400 WRONG_PASSWORD`, not a 401, so the client doesn't treat it as an expired session.

### `POST /api/register`

A. Body: `{ userId, password, role, email, name, program?, year?, batch? }`. `role` is one of `admin`, `csea`, `faculty`, `student_rep`.

- **Everyone** needs a `name` (up to 100 characters). Accounts from before names were required are shown by their user ID until an admin adds one.
- **Student reps** also need the class they represent: `program` (a program's name), `year`, and `batch` if the program has batches. Several reps can represent one class.

Returns `201 { message }`. An existing id gives `409 DUPLICATE`.

### `POST /api/register/bulk`

A. Body: `{ users: [ …rows with the fields of /register… ] }`, 1–1000 rows. Each row is checked on its own. Returns `{ created: [userId…], failed: [{ userId, reason }…] }`.

## Users

### `GET /api/users`

A. Every user as `{ _id, userId, role, email, name }`, plus `{ programId, year, batch, classKey, classLabel }` for student reps with a class.

### `GET /api/users/:userId`

Any signed-in user, but only for their own id; admins may ask about anyone. The same fields as above. Anyone else's id gives `403`.

### `PUT /api/users/:userId`

A. Body: any of `{ name, email, program, year, batch }`. `program` and `year` go together and move a student rep to another class. The user ID and role can't change. Returns the user.

### `POST /api/users/:userId/password`

A. Body: `{ newPassword }`. Sets a new password for another user and signs them out everywhere. Your own id gives `400 OWN_ACCOUNT` (use `/account/password`).

### `DELETE /api/users/:userId`

A, not on their own account. Deletes the user, but keeps their booking history (shown as "<id> (deleted)"), releases their future bookings and withdraws their pending and future accepted requests (Q10). A faculty member who still has classes in a current or coming semester gives `409 FACULTY_IN_TIMETABLE`.

### `POST /api/users/bulk-delete`

A. Body: `{ userIds: [...] }`. The caller's own id is skipped. Returns `{ deleted: [...], failed: [{ userId, reason }] }`.

## Academic setup

### `GET /api/programs`

Any signed-in user. `[{ _id, name, years, batches }]`, sorted by name. One class is a program + year + batch.

### `POST /api/programs`

A. Body: `{ name, years, batches? }` (`years` 1–6; no batches means one class per year). Returns `201` with the program.

### `PUT /api/programs/:id`

A. Body: any of `{ name, years, batches }`. Removing a year or batch that reps, timetables or upcoming bookings use gives `409 PROGRAM_IN_USE`.

### `DELETE /api/programs/:id`

A. `409 PROGRAM_IN_USE` while reps, timetables or upcoming bookings use it.

### `GET /api/courses`

Any signed-in user. `[{ _id, code, name }]`, sorted by code.

### `POST /api/courses`

A. Body: `{ code, name }`. The code is stored in capitals. Returns `201` with the course.

### `POST /api/courses/bulk`

A. Body: `{ courses: [{ code, name }…] }`, 1–1000 rows. Each row is checked on its own; codes that exist already are left as they are. Returns `{ created: [code…], failed: [{ code, reason }…] }`.

### `PUT /api/courses/:id`

A. Body: `{ name }`. The code is fixed, because timetables refer to it.

### `DELETE /api/courses/:id`

A. `409 COURSE_IN_USE` while a timetable uses it.

### `GET /api/semesters`

Any signed-in user. `[{ _id, name, startDate, endDate }]`, sorted by start date.

### `POST /api/semesters`

A. Body: `{ name, startDate, endDate }`. Semesters can't overlap (`409`). Returns `201` with the semester.

### `PUT /api/semesters/:id`

A. Same body. Classes follow the new dates at once; bookings already made on added dates are kept.

### `DELETE /api/semesters/:id`

A. `409 SEMESTER_IN_USE` once it has timetables.

## Class timetables

A timetable entry is one weekly class. It reserves its room or hall, and its equipment, every week of the semester, except on holidays and on dates it was freed. Admins work on every class; a student rep only on the class they represent (`403` otherwise). The rules are in `backend/src/services/timetable.js`.

### `GET /api/timetable`

A R. `?semesterId=&classKey=` (`classKey` is required for admins; a rep always gets their own class). Returns `{ classKey, classLabel, entries }`, each entry:

```json
{ "_id": "…", "semesterId": "…", "classKey": "…", "classLabel": "BE CSE · Year 2 · Batch P", "day": 1, "periodNo": 1,
  "courseCode": "CS101", "courseName": "DBMS", "facultyId": "fac1", "facultyName": "Dr. John Doe", "facilityName": "R1", "facilityType": "room", "equipment": ["P1"] }
```

### `GET /api/timetable/options`

A F R. The dropdown choices for one period, either weekly (`?semesterId=&day=&periodNo=`, and `excludeId` to ignore the entry being edited) or on one date (`?date=&periodNo=`):

```json
{ "courses": [{ "code": "CS101", "name": "DBMS" }], "faculty": [{ "userId": "fac1", "name": "Dr. John Doe", "usedBy": null }],
  "places": [{ "name": "R1", "type": "room", "typeName": "Classroom", "kind": "place", "capacity": 60, "usedBy": "ME CSE · Year 1", "pending": 2, "closed": null }],
  "equipment": [{ "name": "P1", "type": "projector", "typeName": "Projector", "kind": "equipment", "capacity": null, "usedBy": null, "pending": 0, "closed": null }] }
```

`places` are rooms and halls. `usedBy` says who already has the choice, or is `null`. `pending` counts the requests waiting for the administrator: weekly ones for a weekly period, all that overlap for a date. `closed` is the reason a facility is under maintenance on the date.

### `POST /api/timetable/entries`

A R. Body: `{ semesterId, classKey, day, periodNo, courseCode, facultyId, facilityName, equipment? }`. `facilityName` is a room or hall, `equipment` a list of names. A student rep gets `403` for a hall and sends `POST /class-requests` instead. A class may have several entries in one period (electives). A facility or faculty member another entry already has gives `409 TIMETABLE_CLASH`, enforced by unique indexes. Returns `201 { entry, keptBookings }`: `keptBookings` lists existing bookings of its facilities, `[{ facilityName, date, startTime, endTime, bookedBy }]`. They stay, and the class doesn't use the facility on those dates. Pending requests it makes impossible are rejected and their senders emailed.

### `PUT /api/timetable/entries/:id`

A R. Body: `{ courseCode, facultyId, facilityName, equipment? }`. Same checks and response as adding. Dates already freed stay freed.

### `DELETE /api/timetable/entries/:id`

A R. Removes the class for the whole semester. A pending request to move it to a hall is withdrawn.

### `GET /api/timetable/entries/:id/dates`

A R. The upcoming dates of the class, `[{ date, status }]`. `status` is `on`, `freed`, `closed` (the room is under maintenance), or `booked` (a booking or event has the room).

### `POST /api/timetable/entries/:id/free`

A F R: an admin, the faculty member who teaches the class, or a rep of the class. Body: `{ date, reason? }`; the reason goes into the email. Frees the room and equipment on that date only. When an admin does it, the faculty member and reps are emailed. A class that has started, or doesn't take place that day, gives `400`.

### `POST /api/timetable/entries/:id/restore`

A F R, as above. Body: `{ date }`. Takes the room back, unless someone has booked it since or it is under maintenance (`409`).

## Academic bookings (by period)

Any facility, halls and equipment included, for one period on one date. The rules, in `backend/src/services/booking.js`:

- Only working days: weekdays that aren't holidays, plus special Saturdays.
- Booking closes 5 minutes before the period starts, on the same day too. The refusal includes the server's time.
- Up to 60 days ahead, or today and the next 6 days for student reps (Q4). Admins have no limit.
- The facility must exist and be open for booking.
- In one period, a user can hold one place or hall plus one of each type of equipment. Admins have no such limit. A class counts for its faculty member and its reps, and the reps of a class share their bookings. The faculty member a rep names must be free too.
- The database rejects a second booking of the same slot, even when two arrive at the same moment (`409`). A timetabled class or an accepted event there also counts as taken.
- A booking wins over pending requests: those it overlaps are rejected and their senders emailed.

### `POST /api/bookings`

A F R. Body: `{ date, periodNo, facilityName }`; student reps also send `courseCode` and `facultyId` (an extra class); faculty and admins may send `courseCode` and `classKey` (see `/users`), each optional. The reps of that class then see the booking. Unknown ones give `400`. For reps `classKey` is always their own class. A rep gets `403` for a hall and sends `POST /class-requests` instead. Returns `201 { message, id }`.

### `DELETE /api/bookings/:id`

A F R. Frees a booking: the caller's own, an extra class that names the caller as faculty member, or any for an admin. Optional body: `{ reason }` (up to 300 characters), for the email. The booker is emailed when someone else does it. Someone else's gives `403`, and a period that has started gives `400`.

### `GET /api/my-day`

F R. `?date=`, past or future. Returns `{ date, holiday, workingDay, items }`: the classes the caller teaches or represents, including freed ones, the bookings made by them, for their class or with them as faculty member, and their events. Items have the shape shown under `/admin/usage-status`.

### `GET /api/my-bookings`

F R. The caller's bookings (as in `/my-day`) from now on, soonest first.

## Facilities

### `GET /api/allFacilities`

Any signed-in user. Every facility that's open for booking (full documents), with its `maintenance`: `[{ _id, from, to, reason }]`.

### `GET /api/Facilities`

A. Every facility, including ones that are closed for booking. (The capital F is kept from the original API.)

### `POST /api/facilities`

A. Body: `{ name, type, bookable?, location?, capacity?, features? }`. `type` is the key of a facility type. `capacity` (seats) is required for places and halls, and refused for equipment. Returns `201` with the facility. A duplicate name gives `409 DUPLICATE`.

### `PUT /api/facilities/:id`

A. Body: any of `{ name, bookable, location, capacity, features }`. The type can't be changed. A new name is carried over to bookings, timetables and requests; history keeps the name used at the time. Setting `bookable: false` ("Stop bookings") stops new bookings and requests; existing ones stay.

### `POST /api/facilities/:id/maintenance`

A. Closes the facility from the first to the last day, both included. Body: `{ from, to, reason }`. On those dates every booking, event, request and acceptance for it gives `409 MAINTENANCE` with the reason, and weekly classes go without it. What is already planned stays; the people are emailed. Returns:

```json
{ "facility": { "_id": "…", "name": "KP101", "maintenance": [{ "_id": "…", "from": "2026-12-28", "to": "2026-12-30", "reason": "AC repair" }] },
  "emailed": true,
  "affected": { "bookings": [{ "date": "2026-12-28", "periodNo": 2, "bookedByName": "Dr. Meena Rao" }],
    "requests": [{ "date": "2026-12-29", "startTime": "10:00", "endTime": "11:00", "status": "pending", "title": "Tech talk", "userName": "Ravi Menon" }],
    "classes": [{ "courseCode": "CS101", "classLabel": "BE CSE · Year 2 · Batch P", "periodNo": 1, "dates": ["2026-12-28"] }] } }
```

`400` when it starts in the past; `409` when it overlaps other maintenance of the facility.

### `DELETE /api/facilities/:id/maintenance/:maintenanceId`

A. Removes maintenance, planned or under way. Returns the facility; `404` when it no longer exists.

### `DELETE /api/facilities/:id`

A. Deletes the facility, unless it is still in use from today on (K6): a booking, a weekly class of a semester that hasn't ended, or a pending or accepted request. Past use doesn't count, and its records keep the name.

- **409 `FACILITY_IN_USE`**: `{ error: "KP101 can't be deleted: it still has 3 weekly classes. Use \"Stop bookings\" instead, or free them first.", code, details: { bookings, classes, requests } }`.
- **404**: no facility with that id.

## Facility types

Built in: `room`, `lab`, `projector` and `hall`. Admins add more. Every type can be booked by period and for events. The `kind` can't be changed later:

| `kind` | Seats | Notes |
|---|---|---|
| `place` | required | One per person and period |
| `equipment` | none | One of each type per person and period; can be added to a class |
| `hall` | required | Like a place, but student reps need an admin's approval |

### `GET /api/facility-types`

Any signed-in user. `[{ _id?, key, name, kind, builtIn }]`, built-in types first. Built-in types have no `_id`.

### `POST /api/facility-types`

A. Body: `{ name, kind }`. The `key` is made from the name (`Smart Board` → `smart-board`) and never changes. Returns `201` with the type. A name in use, ignoring case, gives `409 DUPLICATE`.

### `PUT /api/facility-types/:id`

A. Body: `{ name }`. Renames a type an admin added.

### `DELETE /api/facility-types/:id`

A. `409 TYPE_IN_USE` while a facility has this type.

## Events and requests

Any facility can be booked for an event, for a time range. Admins and faculty book directly; CSEA sends a request, and only the admin decides (Q1). Student reps send a request when their class needs a hall.

Workflow (`backend/src/services/requests.js`): `pending → accepted | rejected`, then `pending | accepted → withdrawn`. Accepting checks under a lock that the facility is free of classes, bookings and events, so nothing is ever booked twice, and rejects the pending requests it overlaps. A direct booking starts as `accepted` and does the same. An accepted class request becomes a weekly class or a booking, and is changed there from then on.

### `POST /api/event-bookings`

A C F. `multipart/form-data` with fields `facilityName`, `date`, `startTime`, `endTime`, `eventName` (up to 200 characters), and `pdf` (one PDF of at most 2 MB; required for CSEA and faculty, optional for admins). The facility must exist and be open for booking. The date may be a weekend or a holiday. The start must be at least 5 minutes away and within the role's window. The time can't overlap a class, booking or accepted event (`409`). Returns `201 { id, status }`: `accepted` for admins and faculty, who are also emailed the receipt, and `pending` for CSEA.

### `POST /api/class-requests`

R. A hall for the caller's class. Body: `{ periodNo, courseCode, facultyId, facilityName }` and either `date` (one date) or `semesterId` and `day` (every week). No PDF. With a weekly request, `entryId` names a class of the caller's timetable in that period that should move to the hall: it keeps its facility until the admin accepts, then moves with its equipment. `404` if there is no such class; the request then lists its current facility as `movesFrom`. The checks are those of a booking or a timetable entry; a facility that isn't a hall gives `400`. Returns `201 { id, status: "pending" }`.

### `GET /api/requests`

A C F R. `?status=&userId=` (`userId` only for admins). Newest first; non-admins get their own. An event and a class request:

```json
[{ "_id": "…", "purpose": "event", "userId": "csea1", "userName": "Ravi Menon", "facilityName": "KP106", "facilityType": "room", "date": "2027-01-06",
   "startTime": "10:00", "endTime": "11:00", "eventName": "Tech talk", "status": "pending", "hasPdf": true, "bookedAt": "…" },
 { "_id": "…", "purpose": "class", "userId": "rep3", "userName": "Nila Devi", "facilityName": "Seminar Hall A", "facilityType": "hall", "weekly": true, "day": 2, "semesterId": "…",
   "periodNo": 6, "startTime": "14:05", "endTime": "14:55", "courseCode": "CS101", "courseName": "DBMS", "facultyName": "Dr. John Doe",
   "classLabel": "BE CSE · Year 2 · Batch Q", "status": "accepted", "hasPdf": false, "bookedAt": "…" }]
```

The PDF itself is never included in a list. Fetch it with `GET /api/requests/:id/pdf`.

### `GET /api/requests/filter`

A C F R. The history search, paged. `?facilityName=` (case-insensitive "contains"), `?date=`, `limit`, `skip`. Newest first, with `X-Total-Count`. Non-admins search only their own.

### `GET /api/requests/:id/pdf`

A, or the requester. The supporting document (`application/pdf`); `404` when there is none, or for someone else's request.

### `POST /api/requests/:id/status`

A. Body: `{ status, reason? }`; `status` is one of `accepted`, `rejected`, `withdrawn`. The `reason` (up to 300 characters) for rejecting or withdrawing is emailed to the requester and returned in lists as `decisionReason`. Requests rejected automatically have one too. Only a pending request can be accepted or rejected; `withdrawn` also cancels an accepted event. The requester is emailed. `409` when the request was already decided or the facility is taken.

### `POST /api/requests/:id/withdraw`

A C F R, own requests only. Withdraws a pending request at any time, or an accepted event until it starts (Q6), which frees the facility. An accepted class request gives `409`: free or remove the class instead.

## Booking history

### `GET /api/booking-history`

A C F R. Paged, newest first, with `X-Total-Count`. Filters: `?facilityName=` (case-insensitive "contains"), `?facilityType=`, and `?date=` (the day the entry was logged). Admins see everyone's history, and everyone else only their own. Each entry:

```json
{ "_id": "…", "userId": { "userId": "fac1", "name": "Dr. John Doe" }, "periodId": "3-2", "usageDate": "2027-01-05T00:00:00.000Z",
  "facility": { "name": "KP101", "type": "room", "free": false }, "date": "2026-12-28T03:10:00.000Z" }
```

`facility.free` is `false` for a booking and `true` for a release. `usageDate` is the campus date the booking is for, and `date` is when the entry was logged. A deleted user shows as `{ "userId": "fac1 (deleted)" }`.

## Calendar, usage and admin overrides

### `GET /api/admin/available-week-dates`

Any signed-in user. The working dates from today on, as a sorted list of `YYYY-MM-DD` strings: weekdays and special Saturdays, minus holidays, up to the end of the last semester or 60 days ahead (a year for admins), whichever is later.

### `GET /api/admin/holidays`

Any signed-in user. `[{ date, label }]`, sorted by date.

### `POST /api/admin/holidays`

A. Body: `{ dates: [...], label? }` (1–366 dates). Adds the holidays, or relabels ones that exist. Bookings already made for those days are kept. Returns `{ added, skipped }`.

### `DELETE /api/admin/holidays/:date`

A. Removes a holiday.

### `GET /api/admin/usage-status`

A C F. `?date=`. Who is using what on that date, keyed by facility name:

```json
{ "KP101": { "name": "KP101", "usage": [{ "kind": "class", "id": "…", "facilityName": "KP101", "type": "room",
    "periodNo": 1, "startTime": "08:30", "endTime": "09:20", "bookedBy": "fac1", "bookedByName": "Dr. John Doe",
    "courseCode": "CS101", "courseName": "DBMS", "classLabel": "BE CSE · Year 2 · Batch P", "equipment": [], "status": "on", "canFree": true, "canRestore": false }],
    "pending": [{ "startTime": "14:00", "endTime": "15:00" }] },
  "Seminar Hall A": { "name": "Seminar Hall A", "pending": [], "usage": [{ "kind": "event", "id": "…", "startTime": "10:00", "endTime": "11:00", "bookedBy": "fac1", "bookedByName": "Dr. John Doe", "eventName": "Guest lecture", "canFree": false }] } }
```

`kind` is `class`, `booking` or `event`. `id` is the timetable entry, booking or request. An event is freed with `/requests/:id/withdraw`, or by an admin with `/requests/:id/status`. `pending` lists the times of requests waiting for the administrator, without saying who sent them. `canFree` says whether the caller may free it. Classes freed for that date aren't listed here; `/my-day` lists them with `status: "freed"`.

### `GET /api/admin/special-days`

Any signed-in user. `[{ date, followsDay, label }]`. `followsDay` is 1–5 (Monday–Friday), or `null` for a Saturday with no timetable.

### `POST /api/admin/special-days`

A. Body: `{ date, followsDay?, label? }`. The date must be a Saturday. A Saturday that follows a weekday runs that day's timetable, so its classes occupy their rooms (Q8). Returns the special day.

### `DELETE /api/admin/special-days/:date`

A. Removes the special day and its classes. Bookings made for it are kept. Returns `{ message, bookingsKept }`.
