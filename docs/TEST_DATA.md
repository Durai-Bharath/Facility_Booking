# Test data (development database)

Loaded by `backend/scripts/seed-dev.js` on **22 Dec 2026**. The script clears the development database (keeping the `admin` account) and creates everything below through the API, so all booking rules apply. Dates of bookings and requests are relative to the day it runs. To reload:

```bash
cd backend && NODE_ENV=development PORT=8090 MAIL_USER= MAIL_PASS= npm start
```

```bash
cd backend && NODE_ENV=development node scripts/seed-dev.js http://localhost:8090 --confirm
```

The first command runs a server with email switched off, so no messages are sent to the test addresses. The script refuses a production configuration.

## Sign-in

Every seeded user's password is **`Test@123`**. Emails are `<userId>@example.com`. The admin signs in with `ADMIN_USERID` / `ADMIN_PASSWORD` from `backend/.env`.

| User ID | Role | Name / notes |
|---|---|---|
| `admin` | Admin | From `backend/.env` |
| `fac1` | Faculty | Dr. Meena Rao: CS101 (Section A), CS102L lab |
| `fac2` | Faculty | Dr. Arjun Kumar: CS201, CS202L lab |
| `fac3` | Faculty | Dr. Priya Sharma: MA101 (both groups) |
| `fac4` | Faculty | Dr. Rahul Nair: CS101 (Section B, same code as fac1) |
| `sec1`, `sec2` | Secretary | |
| `rep1` | Student Rep | fac1's CS101 and CS102L |
| `rep2` | Student Rep | fac2's CS201 and CS202L, fac4's CS101 |
| `rep3` | Student Rep | fac3's MA101 |
| `stu1`–`stu4` | Student | Group A: fac1's CS101, CS102L; MA101 |
| `stu5`–`stu8` | Student | Group B: fac4's CS101, fac2's CS201, CS202L; MA101 |

## Facilities (17)

| Type | Names |
|---|---|
| Rooms | KP101, KP102, KP103, KP104, KP105, KP106 |
| Labs | CS Lab 1, CS Lab 2, IT Lab |
| Projectors | P1, P2, P3, P4 |
| Halls | Seminar Hall A (Block C, 1st floor, 120 seats, Projector, AC, Sound system), Seminar Hall B (Block C, 2nd floor, 80 seats, Projector) |
| Auditoriums | Vivekananda Auditorium (Block A, 500 seats, AC, Stage lighting), Tag Auditorium (Block B, 300 seats, AC) |

## Weekly timetable

Periods: P1 08:30, P2 09:25, P3 10:30, P4 11:25, P5 13:10, P6 14:05, P7 15:00, P8 15:55 (50 minutes each).

| Day | fac1 (Meena Rao) | fac2 (Arjun Kumar) | fac3 (Priya Sharma) | fac4 (Rahul Nair) |
|---|---|---|---|---|
| Mon | P1 CS101 KP101 · P5–P6 CS102L CS Lab 1 | P2 CS201 KP102 | P3 MA101 KP103 | P4 CS101 KP104 |
| Tue | P2 CS101 KP101 | P1 CS201 KP102 | P3 MA101 KP103 | – |
| Wed | P1 CS101 KP101 | P3 CS201 KP102 · P5–P6 CS202L CS Lab 2 | – | P2 CS101 KP104 |
| Thu | P3 CS101 KP101 · P5–P6 CS102L CS Lab 1 | – | P1 MA101 KP103 | P2 CS101 KP104 |
| Fri | P2 CS101 KP101 | P1 CS201 KP102 | P4 MA101 KP103 | P3 CS101 KP104 |

Week views are generated up to the week of 1 Mar 2027.

## Calendar

| Date | Entry |
|---|---|
| Fri 15 Jan 2027 | Holiday: Pongal |
| Tue 26 Jan 2027 | Holiday: Republic Day |
| Sat 9 Jan 2027 | Special working day, follows Monday's timetable |

Christmas (25 Dec) is **not** a holiday in this data, so bookings exist on it.

## Bookings (11)

| Date | Period | Facility | Booked by | How |
|---|---|---|---|---|
| Wed 23 Dec | P4 | KP105 + projector P1 | fac1 | Facility Booking |
| Wed 23 Dec | P3 | projector P3 | fac2 | Today's Periods, added to their CS201 class |
| Wed 23 Dec | P7 | KP106 | rep1 | Today's Periods, for fac1's CS101 (shown to stu1–stu4) |
| Wed 23 Dec | P8 | IT Lab | rep1 | Facility Booking |
| Thu 24 Dec | P2 | KP106 | sec1 | Facility Booking |
| Thu 24 Dec | P7 | IT Lab | fac2 | Facility Booking |
| Fri 25 Dec | P5 | KP106 | fac3 | Facility Booking |
| Fri 25 Dec | P8 | KP104 | rep2 | Facility Booking |
| Mon 28 Dec | P7 | KP105 | sec2 | Facility Booking |
| Tue 29 Dec | P1 | projector P2 | fac4 | Facility Booking |

## Hall requests (7)

| Status | Hall | Date | Time | Event | By |
|---|---|---|---|---|---|
| Accepted | Seminar Hall A | Thu 24 Dec | 10:00–12:00 | Guest Lecture on AI | fac1 |
| Rejected (automatically: overlapped the accepted one) | Seminar Hall A | Thu 24 Dec | 11:00–12:30 | Coding Club Meetup | rep1 |
| Rejected | Seminar Hall A | Fri 25 Dec | 15:00–16:30 | Inter-class Quiz | rep2 |
| Pending | Seminar Hall B | Fri 25 Dec | 14:00–15:00 | Department Meeting | sec1 |
| Pending | Seminar Hall B | Mon 28 Dec | 09:00–11:00 | Mathematics Workshop | fac3 |
| Withdrawn by the requester | Seminar Hall B | Tue 29 Dec | 10:00–11:00 | Section B Doubt Session | fac4 |
| Accepted | Seminar Hall A | Wed 30 Dec | 13:30–15:30 | Project Review | fac2 |

## Auditorium requests (4)

| Status | Venue | Date | Time | Event | By |
|---|---|---|---|---|---|
| Accepted | Tag Auditorium | Tue 5 Jan 2027 | 10:00–16:00 | Tech Symposium 2027 | fac2 |
| Rejected | Tag Auditorium | Thu 7 Jan 2027 | 14:00–16:00 | Research Seminar | fac1 |
| Pending | Vivekananda Auditorium | Mon 18 Jan 2027 | 09:30–13:00 | Annual Day Celebrations | sec1 |
| Pending | Vivekananda Auditorium | Mon 1 Feb 2027 | 15:00–18:00 | Alumni Meet | sec2 |

Each request has a small placeholder PDF attached.

## Things to try

- **Admin → Requests:** two pending halls and two pending auditorium requests. Accept "Department Meeting", or try accepting a request that overlaps an accepted one.
- **fac1 → Today's Periods / Facility Booking:** a full week of classes. Booking KP101 at Monday P1 is refused because of the timetabled class.
- **stu1 vs stu5:** both see MA101, but only stu1 sees rep1's KP106 booking on Wed P7. Course groups are per faculty, so fac1's and fac4's CS101 stay separate.
- **rep1:** can book only today plus the next 6 days. A date further out is refused.
- **Admin → Facilities:** deleting KP101 is refused because timetabled classes use it.
- **Admin → History & Reports:** 11 booking rows and 7 hall requests, with CSV download.
