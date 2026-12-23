# Data migrations

Two scripts bring a database of an earlier version up to date. Run each **once** per database, in this order, right before starting the new backend. On an old database the backend logs a warning that names the missing script.

1. `migrate-class-timetables.js`: only for a database from before class timetables (22 Dec 2026).
2. `migrate-event-bookings.js`: for every database from before event bookings (23 Dec 2026).

## Class timetables

**It deletes data on purpose** (see [DECISIONS.md](DECISIONS.md#class-timetables-and-the-csea-role-2026-12-22)), so take a backup first.

### What it does

`backend/scripts/migrate-class-timetables.js`:

| Step | Change | Deletes? |
|---|---|---|
| 1 | Faculty get their display name from the old enrollment data | No |
| 2 | Role `secretary` becomes `csea`. Plain `student` accounts are deleted; their booking history stays | **Yes** |
| 3 | Drops `enrollments`, `timetables`, `periods`, `weektables` and `auditoriumrequests` | **Yes** |
| 4 | Deletes facilities of type `auditorium` | **Yes** |
| 5 | `reservations` keep only real bookings; rows made from old timetables are deleted, along with old fields and indexes | **Yes** |
| 6 | Adds ME CSE, ME CSE (DSCS) and BE CSE (batches P, Q, N), if there are no programs yet | No |

Users, hall requests, remaining bookings, history, holidays and special Saturdays are kept.

### Procedure

1. **Back up:** `mongodump --uri "<connection string>" --out backup-before-class-timetables`
2. **Dry run** from `backend/`, with the server's environment. It prints what would change and writes nothing:
   ```bash
   node scripts/migrate-class-timetables.js
   ```
3. **Apply.** Production also needs `--allow-production`:
   ```bash
   node scripts/migrate-class-timetables.js --confirm
   ```
4. Start the new backend.
5. **As the admin, fill in what the old data didn't have.** The report lists the first three under `toDoForAdmin`:
   - Users: a class for each student rep, and a name for faculty without one.
   - Facilities: the capacity of each room, lab and hall.
   - Academic Setup: the semester's dates and the course list.
   - Then the reps, or you, fill in the class timetables.

Running it again changes nothing (checked by `tests/integration/migration.test.js`).

### A database that still runs the original version

The deployed Atlas database has never been migrated. The original version kept room, lab and projector bookings inside the week tables, which this script drops, so **bookings made there are not carried over**. The database holds only test data (Q12), so that should not matter. To keep them, first check out branch `app_v1` and run its `migrate-phase3.js`, then run this script.

## Event bookings

`backend/scripts/migrate-event-bookings.js` deletes no bookings:

- Every hall booking and request, with its PDF and status, moves from `hallrequests` to `facilityrequests` as an event booking. The old collection is dropped only once all are copied.
- The stored marks "room was already booked when the class was added" are deleted, because this is now worked out.

Requests for events that student reps sent earlier stay valid; the admin can still decide them.

Back up, stop the backend, then from `backend/`:

```bash
node scripts/migrate-event-bookings.js
```

```bash
node scripts/migrate-event-bookings.js --confirm
```

The first only reports. Production also needs `--allow-production` on both.

## Rollback

Restore the backup (`mongorestore --drop`) and deploy the previous backend version.
