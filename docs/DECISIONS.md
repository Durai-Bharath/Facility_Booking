# Business Decisions

Answers to the open questions in [AUDIT_REPORT.md §9](AUDIT_REPORT.md#9-business-questions-needing-your-decision). These are the agreed rules; the server enforces them from Phase 2 onward.

## Decided (2026-12-21)

| # | Question | Decision |
|---|---|---|
| Q1 | Who approves hall and auditorium requests? | **Admin only** (as currently coded). Secretaries submit requests but don't approve them. |
| Q2a | Who may book rooms, labs and projectors? | **Faculty, Secretary, Student Rep.** Students can't book. The Student Rep 7-day window stays. |
| Q2b | Who may request halls and the auditorium? | **Halls: Faculty, Secretary, Student Rep. Auditorium: Faculty, Secretary.** |
| Q2d | Who gets the "today's periods" page? | **Faculty and Student Rep** can book and free there; **Student** sees it read-only. |
| Q3 | What may "Free" release, and who may do it? | **Only bookings the user made themselves.** Timetabled classes can't be freed from the booking pages; **only Admin** can free those (existing admin "free slot" tools). |
| Q5 | Data visibility | **Own data only.** Non-admins see only their own requests, uploaded PDFs and booking history. Admin sees everything. Emails are visible to Admin only. Shared availability (which slots are taken and by whom) stays visible to everyone who can book. |
| – | Does Admin book? | **No.** Admin manages and overrides (approve/reject, free slots, users, facilities, academic setup) but doesn't make bookings or requests. |

## Resulting permission matrix (enforced on the server)

✔ = allowed, ✔own = only the user's own records, – = denied (403).

| Capability | Admin | Secretary | Faculty | Student Rep | Student |
|---|---|---|---|---|---|
| Log in, view own timetable / week periods | ✔ | ✔ | ✔ | ✔ | ✔ |
| View facility availability and usage | ✔ | ✔ | ✔ | ✔ | – |
| Book room / lab / projector (date-based page) | – | ✔ | ✔ | ✔ (next 7 days) | – |
| Book on the "today's periods" page | – | – | ✔ | ✔ | read-only |
| Free a booking | ✔ (any, via admin tools) | ✔own | ✔own | ✔own | – |
| Submit hall request | – | ✔ | ✔ | ✔ (next 7 days) | – |
| Submit auditorium request | – | ✔ | ✔ | – | – |
| View hall/auditorium requests, incl. PDFs | ✔ all | ✔own | ✔own | ✔own | – |
| Approve / reject / withdraw requests | ✔ | – | – | – | – |
| View booking history | ✔ all | ✔own | ✔own | ✔own | – |
| View another user's email | ✔ | – | – | – | – |
| Users, facilities, timetables, enrollment, holidays, special days, weektable generation | ✔ | – | – | – | – |

In every request the acting user is taken from the login token. A `userId` sent in a request body or query string is ignored for non-admin users.

## Notes on implementation

- **Q3 ownership (implemented in Phase 2):** weektables don't record who made a booking, so ownership is read from booking history. A user may free a room, lab or projector only when the latest history entry for that facility, period and week is a booking *they* made. Timetabled classes have no such entry, so they can't be freed from the booking pages. Bookings that spread to a course group stay owned by the person who made them. Phase 3's reservation model will store the booker directly.
- **Hall date window for Faculty and Secretary** (UI 60 days, server unlimited) is still open: Q4.

## Still open

Q4 (booking windows), Q6 (requesters withdrawing their own requests), Q7 (course code shared between sections), Q8 (`followsDay` Saturdays), Q9 (timetable clash detection), Q10 (history kept on user deletion), Q11 (home page), Q12 (production data / other API clients), Q13 (auditoriums as managed facilities), Q14 (password change), Q15 (time zone). These are needed before Phase 3 (Q4, Q6–Q10, Q12, Q15) and Phase 5 (Q11, Q13, Q14).
