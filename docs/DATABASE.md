# Database

MongoDB, accessed through Mongoose 9. The schemas are in `backend/src/models/`. Mongoose builds any missing index when the server starts (`autoIndex` is on). Data changes to an existing database are made with the scripts described in [MIGRATION.md](MIGRATION.md), never by hand.

Users are referenced by their **`userId` string** (for example `fac1`), not by `_id`, except in `bookinghistories`. Facilities are referenced by **name**. Dates are campus dates, stored as `YYYY-MM-DD` strings, unless a field says otherwise.

## How the pieces fit

```
programs (years, batches) ── a class = program + year + batch, identified by classKey
  │
  ├──< users          a student rep belongs to one class; a class can have several reps
  │
semesters ──< timetableentries   one weekly class: classKey, day, period, course, faculty, room or hall, equipment
courses  ───┘      └──< classcancellations   one date on which that class doesn't use its room
  
facilitytypes (types the admin added; the four built-in ones are in code)
facilities (rooms, labs, projectors, halls and added types)
  ├──< reservations     a user's booking of a facility for one period on one date
  └──< facilityrequests  event bookings and requests, with their PDF
bookinghistories (audit trail; outlives deleted users)
holidaydays, specialworkingdays (the campus calendar)
locks (short-lived, for check-then-write steps)
```

Who uses a facility on a date is worked out when asked for, from `reservations`, accepted `facilityrequests` and the `timetableentries` of the weekday that applies, minus `classcancellations`. A booking or event wins over a class (`services/schedule.js`). Nothing is generated in advance.

## Collections

### `users`

| Field | Type | Notes |
|---|---|---|
| `userId` | string | Unique. The login name and the key other collections use. |
| `password` | string | bcrypt hash. Never sent in a response. |
| `role` | string | `admin`, `csea`, `faculty`, `student_rep` |
| `name` | string | Required for new accounts. Older ones without it are shown by user ID. |
| `programId`, `year`, `batch` | ObjectId, number, string | Student reps: the class they represent |
| `classKey` | string | `"<programId>\|<year>\|<batch>"`, derived from the three above; `''` for other roles |
| `email` | string | Used for receipts and notices. Visible only to admins. |
| `resetTokenHash`, `resetTokenExpiresAt` | string, date | An outstanding "forgot password" link (hash only); absent otherwise |
| `passwordChangedAt` | date \| null | Tokens issued before this moment are rejected ([AUTH.md](AUTH.md)). |

Indexes: `userId` (unique), `classKey`, `resetTokenHash` (sparse).

### `facilities`

| Field | Type | Notes |
|---|---|---|
| `name` | string | Unique. Bookings and requests refer to it. |
| `type` | string | Key of a facility type: `room`, `lab`, `projector`, `hall` or an added one. Fixed once added. |
| `bookable` | boolean | `false` means "Stop bookings": nothing new can be booked or requested. |
| `capacity` | number \| null | Seats. Required for places and halls; `null` for equipment. |
| `location`, `features` | string, string[] | Optional, shown to people booking |
| `maintenance` | `[{from, to, reason}]` | Dates (first and last day) on which it is closed; never overlapping |
| `free`, `bookedBy` | boolean, string | **Deprecated.** Left over from the original design; never read or updated. See [KNOWN_ISSUES.md](KNOWN_ISSUES.md). |

Index: `name` (unique).

### `facilitytypes`

`{ key (unique, fixed), name (unique, ignoring case), kind }`, only for types the admin added. `kind` is `place`, `equipment` or `hall` and decides how facilities of the type are booked. The built-in types are in `backend/src/constants/facilityTypes.js`.

### `programs`, `courses`, `semesters`

- `programs`: `{ name (unique), years 1–6, batches: [string] }`. No batches means one class per year.
- `courses`: `{ code (unique, capitals, fixed), name }`.
- `semesters`: `{ name (unique), startDate, endDate }`. They never overlap (checked in code).

### `timetableentries`

One weekly class, held every week of its semester.

| Field | Type | Notes |
|---|---|---|
| `semesterId`, `classKey` | ObjectId, string | |
| `day`, `periodNo` | 1–5, 1–8 | |
| `courseCode`, `facultyId`, `facilityName` | string | Refer to `courses.code`, `users.userId`, `facilities.name` |
| `facilityType` | string | Key of a type of kind `place` or `hall` |
| `equipment` | [string] | Names of facilities of kind `equipment` |

| Index | Purpose |
|---|---|
| `one_class_per_place`: unique `{semesterId, day, periodNo, facilityName}` | The database refuses a room used by two classes |
| `one_class_per_faculty`: unique `{semesterId, day, periodNo, facultyId}` | The database refuses a faculty member in two places |
| `one_class_per_equipment`: unique `{semesterId, day, periodNo, equipment}`, for entries that have any | The database refuses equipment used twice |
| `{semesterId, classKey}`, `{facilityName}`, `{equipment}` | A class's timetable; use of a facility |

A class may have several entries in one period, so there is no unique index on `classKey`.

### `classcancellations`

`{ entryId, date, by }`, unique per `{entryId, date}`: someone freed the class on that date. That a room was booked already isn't stored; it is worked out.

### `reservations`

Academic bookings made by users, of any facility: `{ facilityName, type, date, periodNo, bookedBy, classKey, courseCode, facultyId }`. The last three are set for a student rep's extra class. Faculty and admins may set `classKey` and `courseCode`, each optional. The class's reps and the faculty member see the booking.

`unique_slot` on `{facilityName, date, periodNo}` makes the database refuse a second booking of a slot, even when two arrive at the same moment. A clash with a timetabled class or an event is checked in code, under a lock per facility that both sides take.

### `bookinghistories`

An audit trail. One row per booking (`facility.free: false`) and per release (`free: true`).

| Field | Type | Notes |
|---|---|---|
| `userId` | ObjectId → users | `null` after the user is deleted |
| `userIdText` | string | The user id as text, so the history still names deleted users (Q10) |
| `periodId` | string | `"p-d"`; `d` is 6 for a special Saturday |
| `facility` | `{ name, type, free }` | |
| `usageDate` | date | UTC midnight of the campus date the booking is for |
| `date` | date | When the entry was logged |

Indexes: `{userId, date:-1}` (a user's own history), `{usageDate}`, `{date:-1, _id:-1}` (admin history, newest first) and `{facility.type, date:-1, _id:-1}` (filtered by type).

### `facilityrequests`

Event bookings, and requests the admin decides. A booking by an admin or faculty member is created as `accepted`.

| Field | Type | Notes |
|---|---|---|
| `userId` | string | Who booked or asked |
| `purpose` | string | `event`, or `class` (a student rep asks for a hall for their class) |
| `facilityName`, `facilityType` | string | Any facility; for `class`, a hall |
| `date` | string | Empty for a weekly class request |
| `startTime`, `endTime` | string | `HH:MM`; for `class`, those of the period |
| `eventName` | string | Events only |
| `pdf` | `{ data: Buffer, contentType }` | Events only: the supporting document, at most 2 MB; admins may leave it out. Sent only by `/requests/:id/pdf`. |
| `classKey`, `courseCode`, `facultyId`, `periodNo` | | Class requests only |
| `entryId`, `movesFrom` | ObjectId, string | Weekly class requests: the `timetableentries` row to move to the hall, and the facility it had |
| `weekly`, `semesterId`, `day` | | `weekly` requests cover every week of the semester |
| `bookedAt` | date | When it was submitted |
| `decisionReason` | string | Optional: why it was rejected, or cancelled by the admin |
| `status` | string | `pending`, `accepted`, `rejected`, `withdrawn` |

An accepted event occupies its facility. An accepted class request doesn't: accepting it creates the `timetableentries` or `reservations` row that does.

| Index | Purpose |
|---|---|
| `{facilityName, date, status}` | Overlap checks |
| `{userId, bookedAt:-1}` | A requester's own list |
| `{status, bookedAt:-1}` | The admin's pending list |
| `{date, status}` | Events and pending requests on a date |
| `{bookedAt:-1, _id:-1}` | History, newest first |

### `holidaydays` and `specialworkingdays`

`holidaydays`: `{ date (unique), label }`. No classes take place, and facilities can be booked or requested only for events.

`specialworkingdays`: `{ date (unique, a Saturday), followsDay 1–5 or null, label }`. A Saturday that follows a weekday runs that weekday's class timetables (Q8).

### `locks`

`{ key (unique), expiresAt }`. One per facility, held for at most 30 s while a booking, event or timetable change is checked and written. Removed by a TTL index when they expire.

## Deleting things

| Deleted | What happens to related data |
|---|---|
| A user | History is kept and names them. Future bookings are released, and future pending and accepted requests withdrawn. Refused for a faculty member with classes in a current or coming semester (`FACULTY_IN_TIMETABLE`). |
| A weekly class | Its cancellations are deleted and the room is free every week. |
| A program, course or semester | Refused while student reps or timetables use it. |
| A special Saturday, or adding a holiday | Classes no longer take place that day. Bookings made for it are kept. |
| A facility | Refused (409 `FACILITY_IN_USE`) while it has bookings from today on, weekly classes of a semester that hasn't ended, or pending or accepted requests (K6). Past records and history keep its name. |
