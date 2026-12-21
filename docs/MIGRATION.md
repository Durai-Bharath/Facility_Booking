# Data migration: Phase 3 (reservations and IST dates)

Phase 3 changes how bookings are stored. Run this migration **once** on any database that was used with an earlier version, before (or right after) deploying the Phase 3 backend. Q12 in [DECISIONS.md](DECISIONS.md) records that production currently holds only test data, but the procedure below is safe for real data too.

## What it does

`backend/scripts/migrate-phase3.js`:

| Step | Change | Destructive? |
|---|---|---|
| 1 | `weektables.weekStart` and `bookinghistories.usageDate` become UTC midnight of their IST date. Earlier versions stored "midnight" in whatever time zone the server ran in. Duplicate week views of the same user and week are merged. | Deletes duplicate week views (they are rebuilt in step 6) |
| 2 | Fills `bookinghistories.userIdText`, so history keeps the user's name after they are deleted (Q10) | No |
| 3 | Copies current and future bookings into `reservations`. Weekday bookings come from the week views (anything that isn't the user's timetabled class), with the booker taken from booking history. Saturday bookings come from booking history. | No |
| 4 | Creates `reservations` rows for timetabled classes in generated weeks and on special Saturdays | No |
| 5 | Deletes `periods` documents that no timetable references (left behind by earlier timetable saves) | Yes (orphans only) |
| 6 | Creates the new indexes, then rebuilds every user's week views from this week on | Rebuilds views |

Past dates are not converted into reservations; history stays in `bookinghistories`.

**Report only, nothing changed:**
- `doubleBookedSlots`: slots that two users still hold, because the old code allowed it. The earliest booking keeps the slot; tell the other users.
- `overlappingAccepted`: overlapping accepted hall or auditorium requests. Withdraw one from the admin dashboard.
- `unknownRequestStatuses`: requests whose status isn't pending, accepted, rejected or withdrawn.

## Procedure

1. **Back up** the database:
   ```bash
   mongodump --uri "<connection string>" --out backup-before-phase3
   ```
2. **Dry run** from `backend/`, with the same environment the server uses. It prints what would change and writes nothing:
   ```bash
   node scripts/migrate-phase3.js
   ```
3. Review the report, especially `doubleBookedSlots` and `overlappingAccepted`.
4. **Apply** it. Production additionally needs `--allow-production`:
   ```bash
   node scripts/migrate-phase3.js --confirm
   ```
5. Deploy or restart the Phase 3 backend.

The script is idempotent: running it again changes nothing. This is checked by `tests/integration/migration.test.js`.

## Rollback

Restore the backup (`mongorestore --drop`) and deploy the previous backend version. The new `reservations` and `locks` collections are ignored by older versions.

# Data migration: Phase 5 (auditoriums become facilities)

Run after the Phase 3 migration, once per database used with an earlier version. Without it the auditorium request page lists no venues and the server refuses auditorium requests.

`backend/scripts/migrate-phase5.js` creates **Vivekananda Auditorium** (Block A, 500 seats) and **Tag Auditorium** (Block B, 300 seats) as facilities of type `auditorium`, if they don't exist. It changes nothing else.

**Report only:** `alreadyPresent` (skipped), `nameTakenByOtherType` (a facility of another type already uses the name: rename one, then re-run), `requestsWithUnknownVenue` (auditorium requests naming a venue that isn't a facility: add it on the Facilities page).

1. Back up: `mongodump --uri "<connection string>" --out backup-before-phase5`
2. Dry run from `backend/`: `node scripts/migrate-phase5.js`
3. Apply: `node scripts/migrate-phase5.js --confirm` (production also needs `--allow-production`)

Idempotent (checked by `tests/integration/migration-phase5.test.js`). Rollback: delete the two facilities, or restore the backup.
