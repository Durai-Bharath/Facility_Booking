# Database

MongoDB, accessed through Mongoose 9. The schemas are in `backend/src/models/`. Mongoose builds any missing index when the server starts (`autoIndex` is on), and `scripts/migrate-phase3.js` also syncs them. Data changes to an existing database are made with the scripts described in [MIGRATION.md](MIGRATION.md), never by hand.

Users are referenced by their **`userId` string** (for example `fac1`), not by `_id`, except in `bookinghistories`. Facilities are referenced by **name**. Dates are campus dates, stored as `YYYY-MM-DD` strings, unless a field says otherwise.

## How the pieces fit

```
users ──< enrollments (one per faculty: courses → students, studentReps)
  │
  ├──< timetables (one per faculty) ──< periods (40 per timetable: day × period, room/lab, course)
  │
  │          materialised for each date ▼
  ├──< reservations ── source 'timetable' (a class on a date)  ┐ the one source of truth
  │                └── source 'booking'   (made by a user)     ┘ for who uses what, when
  │
  │          rebuilt from the above ▼
  ├──< weektables (per user per week: the 40-period view the pages show; a cache)
  ├──< bookinghistories (audit trail of bookings and releases; outlives deleted users)
  ├──< hallrequests / auditoriumrequests (event requests, with their PDF)
facilities (rooms, labs, projectors, halls, auditoriums)
holidaydays, specialworkingdays (the campus calendar)
locks (short-lived, for accepting requests safely)
```

Booking rules write only to `reservations`. `weektables` is derived from the timetables, enrollments and reservations by `services/schedule.js`, and is never edited directly.

## Collections

### `users`

| Field | Type | Notes |
|---|---|---|
| `userId` | string | Unique. The login name and the key other collections use. |
| `password` | string | bcrypt hash. Never sent in a response. |
| `role` | string | `admin`, `secretary`, `faculty`, `student_rep`, `student` |
| `email` | string | Used for receipts and notices. Visible only to admins. |
| `passwordChangedAt` | date \| null | Tokens issued before this moment are rejected ([AUTH.md](AUTH.md)). |

Index: `userId` (unique).

### `facilities`

| Field | Type | Notes |
|---|---|---|
| `name` | string | Unique. Bookings and requests refer to it. |
| `type` | string | `room`, `lab`, `projector`, `hall`, `auditorium` |
| `bookable` | boolean | `false` means "Stop bookings": nothing new can be booked or requested. |
| `location`, `capacity`, `features` | string, number \| null, string[] | Shown on the auditorium request page (Q13). Optional for other types. |
| `free`, `bookedBy` | boolean, string | **Deprecated.** Left over from the original design; never read or updated. See [KNOWN_ISSUES.md](KNOWN_ISSUES.md). |

Index: `name` (unique).

### `enrollments`

One document per faculty member.

| Field | Type | Notes |
|---|---|---|
| `facultyId` | string | Unique; a `users.userId` |
| `staffName` | string | Display name, for example "Dr. Meena" |
| `courses[]` | subdocuments | `{ courseCode, courseName, lab, studentReps: [userId], students: [userId] }` |

A course group is identified by `(facultyId, courseCode)`: two faculty members can teach the same course code to different sections (Q7).

### `timetables` and `periods`

`timetables`: `{ userId (unique, the faculty member), periods: [ObjectId → periods] }`.

`periods`: 40 per timetable, `{ periodNo 1–8, day 1–5, periodId "p-d", free, roomNo, lab, courseCode, staffName, startTime, endTime }`. Saving a timetable inserts a new set of 40 and deletes the old set.

### `reservations`

Who is using a room, lab or projector in one period on one date.

| Field | Type | Notes |
|---|---|---|
| `facilityName`, `type` | string | `type` is `room`, `lab` or `projector` |
| `date`, `periodNo` | string, 1–8 | |
| `source` | string | `booking` (made by a user) or `timetable` (a class) |
| `bookedBy` | string \| null | The user who booked, or the faculty member for a class |
| `facultyId`, `courseCode`, `staffName` | string | The course group a booking belongs to; empty for a personal booking |
| `cancelledAt` | date \| null | Set when an admin cancels a class for that date only |
| `createdAt`, `updatedAt` | date | |

| Index | Purpose |
|---|---|
| `one_booking_per_slot`: unique `{facilityName, date, periodNo}` where `source: 'booking'` | The database itself rejects a second booking of a slot, even when two arrive at the same moment. |
| `one_row_per_class`: unique `{facultyId, date, periodNo, type, facilityName, courseCode}` where `source: 'timetable'` | Re-generating classes never duplicates them. Not unique per room, because timetables may give one room to two faculty members (Q9). |
| `{date, periodNo}`, `{facultyId, date}`, `{bookedBy, date}` | Availability, and a user's or course group's bookings |

A booking is also refused when an uncancelled class holds that room in that period. This is checked in code, because the two kinds of row are covered by different indexes.

### `weektables`

A cache of one user's view of one week: `{ userId, weekStart (UTC midnight of the campus Monday), periods: [40 × { periodNo, day, periodId, free, roomNo, lab, projector, courseCode, staffName, facultyId, ownBookings[], startTime, endTime }] }`. Rebuilt whenever a booking, timetable, enrollment or special day affects that user. Written in batches of 500 through the driver (Phase 7).

Indexes: unique `{userId, weekStart}`, and `{weekStart}`.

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

### `hallrequests` and `auditoriumrequests`

| Field | Type | Notes |
|---|---|---|
| `userId` | string | The requester |
| `hallName` / `venue` | string | A facility name of type `hall` / `auditorium` |
| `date`, `startTime`, `endTime` | string | `HH:MM` |
| `eventName` | string | |
| `additionalInfo` | string | Auditorium requests only |
| `pdf` | `{ data: Buffer, contentType }` | The supporting document, at most 2 MB. Sent only by the `/:id/pdf` endpoints. |
| `bookedAt` | date | When it was submitted |
| `status` | string | `pending`, `accepted`, `rejected`, `withdrawn` |

| Index | Purpose |
|---|---|
| `{hallName / venue, date, status}` | Overlap checks and a hall's accepted slots |
| `{userId, bookedAt:-1}` | A requester's own list |
| `{status, bookedAt:-1}` | The admin's pending list |
| `{date, status}` | The usage page (accepted on a date) |
| `{bookedAt:-1, _id:-1}` | Hall request history, newest first (hall only) |

### `holidaydays` and `specialworkingdays`

`holidaydays`: `{ date (unique), label }`. Nothing can be booked or requested for a hall on these days.

`specialworkingdays`: `{ date (unique, a Saturday), followsDay 1–5 or null, label }`. A Saturday that follows a weekday runs that weekday's timetable (Q8).

### `locks`

`{ key (unique), expiresAt }`. Held for at most 30 s while a request is being accepted, so two admins can't accept overlapping requests at once. Removed by a TTL index when they expire.

## Deleting things

| Deleted | What happens to related data |
|---|---|
| A user | History is kept and names them. Future bookings are released, future pending and accepted requests are withdrawn, and their timetable, enrollment entries and week views are removed. The week views of their course groups are rebuilt. |
| A faculty member's enrollment | Their timetable and future classes are removed too, and their students' views are rebuilt. |
| A special Saturday | Its classes are removed. Bookings made for it are kept, and the count is returned. |
| A holiday added over existing bookings | The bookings are kept. |
| A facility | Refused (409 `FACILITY_IN_USE`) while it has bookings or timetabled classes from today on, or pending or accepted requests (K6). Past bookings, requests and history keep its name. |
