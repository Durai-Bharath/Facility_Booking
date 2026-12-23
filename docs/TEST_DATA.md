# Test data (development database)

`backend/scripts/seed-dev.js` clears the development database (keeping the `admin` account) and creates everything below through the API, so all booking rules apply. Dates are relative to the day it runs; the ones below are for **22 Dec 2026**. To load it:

```bash
cd backend && NODE_ENV=development PORT=8090 MAIL_USER= MAIL_PASS= npm start
```

```bash
cd backend && NODE_ENV=development node scripts/seed-dev.js http://localhost:8090 --confirm
```

The first command runs a server with email switched off, so no messages are sent to the test addresses. The script refuses a production configuration.

## Sign-in

Every seeded user's password is **`Test@123`**. Emails are `<userId>@example.com`. The admin signs in with `ADMIN_USERID` / `ADMIN_PASSWORD` from `backend/.env`.

| User ID | Role | Name or class |
|---|---|---|
| `admin` | Admin | From `backend/.env` |
| `fac1` | Faculty | Dr. John Doe |
| `fac2` | Faculty | Dr. Meena Rao |
| `fac3` | Faculty | Dr. Arjun Kumar |
| `fac4` | Faculty | Dr. Priya Sharma |
| `csea1` | CSEA | Ravi Menon |
| `csea2` | CSEA | Divya Nair |
| `rep1` | Student Rep | Asha Kumar, BE CSE · Year 2 · Batch P |
| `rep2` | Student Rep | Vikram Rao, the same class |
| `rep3` | Student Rep | Nila Devi, BE CSE · Year 2 · Batch Q |
| `rep4` | Student Rep | Kiran Das, ME CSE · Year 1 |
| `rep5` | Student Rep | Fathima Ali, the same class |

## Facilities (15)

| Type | Names (seats) |
|---|---|
| Classrooms | KP101 (60), KP102 (60), KP103 (70), KP104 (45), KP105 (45), KP106 (30) |
| Labs | CS Lab 1 (40), CS Lab 2 (40), IT Lab (30) |
| Projectors | P1, P2, P3, P4 |
| Halls | Seminar Hall A (120, Block C, 1st floor), Seminar Hall B (80, Block C, 2nd floor) |

## Academic setup

- **Semester:** Even Semester 2026-27, 14 Dec 2026 to 30 Apr 2027
- **Programs:** BE CSE (4 years, batches P, Q, N), ME CSE (2 years), ME CSE (DSCS) (2 years)
- **Courses:** CS101 DBMS, CS102 Data Structures, CS103L DBMS Lab, MA101 Engineering Mathematics, CP501 Advanced Algorithms, CP502 Machine Learning, CP503 Cloud Computing
- **Holidays:** Fri 15 Jan 2027 (Pongal), Tue 26 Jan 2027 (Republic Day). Christmas is **not** a holiday in this data.
- **Special working day:** Sat 9 Jan 2027, follows Monday

## Class timetables

| Day | BE CSE · Year 2 · Batch P | BE CSE · Year 2 · Batch Q | ME CSE · Year 1 |
|---|---|---|---|
| Mon | P1 CS101 fac1 KP101 · P2 MA101 fac4 KP101 | P1 CS102 fac2 KP102 · P3 CS101 fac1 KP102 | P4 CP501 fac3 KP104 |
| Tue | P1 CS102 fac2 KP101 · P3 CS101 fac1 KP101 | P2 MA101 fac4 KP102 | P4 CP501 fac3 KP104 |
| Wed | P1 CS101 fac1 KP101 · P5–P6 CS103L fac1 CS Lab 1 | P2 CS102 fac2 KP102 | P4 elective: CP502 fac3 KP104, and CP503 fac2 KP105 |
| Thu | P2 MA101 fac4 KP101 · P3 CS102 fac2 KP101 | P1 CS101 fac1 KP102 · P5–P6 CS103L fac1 CS Lab 1 | – |
| Fri | P1 CS101 fac1 KP101 · P4 CS102 fac2 KP101 | P3 MA101 fac4 KP102 | P2 CP501 fac3 KP104 |

`rep2` freed Batch P's first class on Thu 24 Dec (P2 MA101 in KP101).

## Bookings (8)

| Date | Period | Facility | Booked by |
|---|---|---|---|
| Wed 23 Dec | P7 | KP105 and projector P1 | fac1 |
| Wed 23 Dec | P8 | IT Lab | rep1 (rep2 sees it too) |
| Thu 24 Dec | P7 | IT Lab | fac3 |
| Thu 24 Dec | P8 | KP106 | csea1 |
| Fri 25 Dec | P6 | KP103 | rep4 (rep5 sees it too) |
| Mon 28 Dec | P7 | KP105 | csea2 |
| Tue 29 Dec | P5 | projector P2 | fac4 |

## Halls (8)

| Status | Hall | Date | Time | Event | By |
|---|---|---|---|---|---|
| Accepted (booked directly) | Seminar Hall A | Thu 24 Dec | 10:00–12:00 | Guest Lecture on AI | fac1 |
| Rejected (overlapped fac1's booking) | Seminar Hall A | Thu 24 Dec | 11:00–12:30 | Coding Club Meetup | rep1 |
| Rejected by the admin | Seminar Hall A | Fri 25 Dec | 15:00–16:30 | Inter-class Quiz | rep3 |
| Pending | Seminar Hall B | Fri 25 Dec | 14:00–15:00 | CSEA General Meeting | csea1 |
| Pending | Seminar Hall B | Mon 28 Dec | 09:00–11:00 | ME Orientation | rep4 |
| Accepted by the admin | Seminar Hall B | Tue 29 Dec | 10:00–12:00 | CSEA Tech Talk | csea1 |
| Withdrawn | Seminar Hall A | Tue 29 Dec | 10:00–11:00 | Poster Session | csea2 |
| Accepted (booked directly) | Seminar Hall A | Wed 30 Dec | 13:30–15:30 | Project Review | fac3 |

## Things to try

- **rep1 → Class Timetable:** choose **+ Add** on Monday P1: KP102 and Dr. Meena Rao are greyed out, because Batch Q has them then. Free one date of a class, then look at Classrooms on that date.
- **rep2:** sees and edits the same timetable as rep1.
- **fac1 → Daily Timetable or Classrooms:** free a class; its other weeks stay reserved.
- **fac3 → Halls:** book a hall over csea1's pending request on 25 Dec, and see it rejected.
- **Admin → Classrooms:** Free appears on every period. **Admin → Manage Facilities:** rename KP101 and see it change in the timetables; deleting it is refused. Under **Facility types**, add one and see its page appear in the menu.
