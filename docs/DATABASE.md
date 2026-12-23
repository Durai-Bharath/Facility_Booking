# Database

MongoDB, accessed through Mongoose 9. The schemas are in `backend/src/models/`. Mongoose builds any missing index when the server starts (`autoIndex` is on). Data changes to an existing database are made with the scripts described in [MIGRATION.md](MIGRATION.md), never by hand.

Users are referenced by their **`userId` string** (for example `fac1`), not by `_id`, except in `bookinghistories`. Facilities are referenced by **name**. Dates are campus dates, stored as `YYYY-MM-DD` strings, unless a field says otherwise.

## How the pieces fit

```
programs (years, batches) ── a class = program + year + batch, identified by classKey
  │
  ├──< users          a student rep belongs to one class; a class can have several reps
  │
semesters ──< timetableentries   one weekly class: classKey, day, period, course, faculty, room or lab
courses  ───┘      └──< classcancellations   one date on which that class doesn't use its room
  
facilitytypes (types the admin added; the four built-in ones are in code)
facilities (rooms, labs, projectors, halls and added types)
  ├──< reservations     a user's booking of a facility for one period on one date
  └──< hallrequests     hall bookings and requests, with their PDF
bookinghistories (audit trail; outlives deleted users)
holidaydays, specialworkingdays (the campus calendar)
locks (short-lived, for check-then-write steps)
```

Who uses a room on a date is worked out when asked for, from `reservations` plus the `timetableentries` of the weekday that applies, minus `classcancellations` (`services/schedule.js`). Nothing is generated in advance.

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
| `facilityType` | string | Key of a type of kind `place`, such as `room` or `lab` |

| Index | Purpose |
|---|---|
| `one_class_per_place`: unique `{semesterId, day, periodNo, facilityName}` | The database refuses a room used by two classes |
| `one_class_per_faculty`: unique `{semesterId, day, periodNo, facultyId}` | The database refuses a faculty member in two places |
| `{semesterId, classKey}`, `{facilityName}` | A class's timetable; use of a facility |

A class may have several entries in one period, so there is no unique index on `classKey`.

### `classcancellations`

`{ entryId, date, reason, by }`, unique per `{entryId, date}`. `reason` is `freed` (someone freed that date) or `booked` (the room already had a booking when the class was added; removed again when that booking is freed).

### `reservations`

Bookings made by users: `{ facilityName, type, date, periodNo, bookedBy, classKey }`. `classKey` is the class a student rep booked for, so its other reps see the booking.

`unique_slot` on `{facilityName, date, periodNo}` makes the database refuse a second booking of a slot, even when two arrive at the same moment. A clash between a booking and a timetabled class is checked in code, under a lock per facility that both sides take.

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

### `hallrequests`

Hall bookings and requests. A faculty booking is created as `accepted`.

| Field | Type | Notes |
|---|---|---|
| `userId` | string | Who booked or asked |
| `hallName` | string | A facility name of type `hall` |
| `date`, `startTime`, `endTime` | string | `HH:MM` |
| `eventName` | string | |
| `pdf` | `{ data: Buffer, contentType }` | The supporting document, at most 2 MB; faculty bookings usually have none. Sent only by the `/:id/pdf` endpoints. |
| `bookedAt` | date | When it was submitted |
| `status` | string | `pending`, `accepted`, `rejected`, `withdrawn` |

| Index | Purpose |
|---|---|
| `{hallName, date, status}` | Overlap checks and a hall's accepted slots |
| `{userId, bookedAt:-1}` | A requester's own list |
| `{status, bookedAt:-1}` | The admin's pending list |
| `{date, status}` | The usage page (accepted on a date) |
| `{bookedAt:-1, _id:-1}` | Hall request history, newest first |

### `holidaydays` and `specialworkingdays`

`holidaydays`: `{ date (unique), label }`. Nothing can be booked or requested for a hall on these days.

`specialworkingdays`: `{ date (unique, a Saturday), followsDay 1–5 or null, label }`. A Saturday that follows a weekday runs that weekday's class timetables (Q8).

### `locks`

`{ key (unique), expiresAt }`. Held for at most 30 s while a hall booking is accepted (per hall and date), or while a booking or timetable change is checked and written (per facility). Removed by a TTL index when they expire.

## Deleting things

| Deleted | What happens to related data |
|---|---|
| A user | History is kept and names them. Future bookings are released, and future pending and accepted hall requests withdrawn. Refused for a faculty member with classes in a current or coming semester (`FACULTY_IN_TIMETABLE`). |
| A weekly class | Its cancellations are deleted and the room is free every week. |
| A program, course or semester | Refused while student reps or timetables use it. |
| A special Saturday, or adding a holiday | Classes no longer take place that day. Bookings made for it are kept. |
| A facility | Refused (409 `FACILITY_IN_USE`) while it has bookings from today on, weekly classes of a semester that hasn't ended, or pending or accepted requests (K6). Past records and history keep its name. |
