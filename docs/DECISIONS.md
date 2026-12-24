# Business Decisions

> **The current rules are in [Names, facility types and admin bookings](#names-facility-types-and-admin-bookings-2026-12-23), [Class timetables and the CSEA role](#class-timetables-and-the-csea-role-2026-12-22) and the [permission matrix](#resulting-permission-matrix-enforced-on-the-server).** Where an older section below says otherwise (secretaries, students, auditoriums, enrollment, Q2b, Q2d, Q3, Q7, Q9, Q13, K5), the newer one applies.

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

## Decided for Phase 3 (2026-12-21)

| # | Question | Decision |
|---|---|---|
| Q4 | Booking window for Faculty and Secretary | **60 days ahead** for rooms, labs, projectors, halls and the auditorium, enforced on the server. Student Reps stay at 7 days. |
| Q4b | Booking periods that have started | **Future periods only.** A period can be booked until its start time; periods that have started or finished can't be booked. |
| Q6 | Withdrawing requests | Requesters may **withdraw their own hall and auditorium requests while pending, or after acceptance up to the event's start** (which frees the hall). Messages shows **pending, accepted and rejected** requests. |
| Q7 | Same course code taught by two faculty | **Allowed.** A booking for a course spreads only to the booker's own faculty and that faculty's students and reps for the course, never to other sections with the same code. |
| Q8 | Special Saturday with "follows day" | **That weekday's timetable applies**: its classes appear on the Saturday and occupy their rooms. |
| Q9 | Timetable room clashes | **No check** (not selected): the timetable editor keeps allowing the same room or lab for two faculty in the same period. |
| Q10 | Deleting a user | **History is kept** for auditing, marked as a deleted user. Their future bookings are released and pending/accepted future requests are withdrawn. |
| Q12 | Production data | **Only test data** in production Atlas, and this frontend is the only API client. The migration can be simple, but still runs as a dry run first and refuses production without an explicit flag. |
| Q15 | Time zone | **IST only.** All dates and "today"/week calculations use Asia/Kolkata, whatever the server's zone. |
| – | Double-booking fix | **Option A** (audit §6.3): a `reservations` collection with a unique index on facility + date + period, so the database rejects a second booking of the same slot. Weektables stay as each user's view. |

## Resulting permission matrix (enforced on the server)

✔ = allowed, ✔own = only the user's own records, – = denied (403).

| Capability | Admin | CSEA | Faculty | Student Rep |
|---|---|---|---|---|
| See who uses classrooms, labs, projectors and halls | ✔ | ✔ | ✔ | ✔ |
| Book a classroom, lab, projector or added type | ✔ (any date ahead) | ✔ | ✔ | ✔ (today and the next 6 days) |
| Free a booking | ✔ any | ✔own | ✔own | ✔own |
| Free or restore one date of a timetabled class | ✔ any | – | classes they teach | their own class |
| Daily Timetable, any date | – | – | ✔own | ✔own |
| Build a class timetable | ✔ any class | – | – | their own class |
| Halls | **book directly** | request | **book directly** | request (same window) |
| Accept, reject or withdraw anyone's hall booking | ✔ | – | – | – |
| See hall requests, PDFs and booking history | ✔ all | ✔own | ✔own | ✔own |
| Users, facilities, facility types, programs, courses, semesters, calendar | ✔ | – | – | – |

In every request the acting user is taken from the login token. A `userId` sent in a request body or query string is ignored for non-admin users.

## Notes on implementation

- **Q3 ownership (implemented in Phase 2):** weektables don't record who made a booking, so ownership is read from booking history. A user may free a room, lab or projector only when the latest history entry for that facility, period and week is a booking *they* made. Timetabled classes have no such entry, so they can't be freed from the booking pages. Bookings that spread to a course group stay owned by the person who made them. Phase 3's reservation model will store the booker directly.
- **Q4 window (Phase 3):** 60 days applies to every booking and request by Faculty and Secretary; the hall page's existing 60-day limit now matches the server.

## Raised during Phase 3 (implemented as described; say if you want them changed)

- **Timetable saved over existing bookings:** the bookings are kept and the save response lists them as `conflicts`; nothing is cancelled automatically.
- **Holiday added on a date with bookings:** bookings are kept (new bookings on that date are refused). Unchanged behaviour.
- **Special Saturday removed:** its classes are removed; bookings already made for it are kept and counted in the response.
- **Freeing a booking after its period started:** still allowed for your own bookings (only *making* bookings is future-only, Q4b).
- **Today's-periods page on a special Saturday** shows "weekend". Date-based pages handle special Saturdays. *Phase 4: the page now says it is a working Saturday and links to Facility Booking.*

## Raised during Phase 4 (my choices; say if you want them changed)

- **Home page (interim):** a welcome and a shortcut to each page the role can open, replacing the made-up counts. The real home page waits for Q11.
- **"Forgot Password?" removed** from the login page: it did nothing. Password reset/change is Q14.
- **`PeriodwiseBooking` page removed:** no route led to it. Facility Booking covers date-and-period booking.
- **Confirmation dialogs** added before freeing your own booking, accepting/rejecting requests and deleting holidays, enrollments, facilities and users.
- **Menu labels unchanged** ("My Bookings" opens today's periods); renaming is left to the Phase 5 redesign.

## Decided for Phase 5 (2026-12-21)

| # | Question | Answer | What Phase 5 does |
|---|---|---|---|
| Q11 | Home page | **Per-role summary + shortcuts** | Real data from existing endpoints only: today's periods (Faculty, Student Rep, Student), your pending requests (Faculty, Secretary, Student Rep), pending-request count (Admin), plus the role's shortcuts. No invented figures. |
| Q13 | Auditoriums | **Managed by Admin** | New facility type `auditorium` with location, capacity and features, edited on the Facilities page. The request page lists bookable auditoriums from the server, and the server accepts only those venues. A migration (dry run first) creates Vivekananda Auditorium and Tag Auditorium with today's details, so existing requests keep matching. |
| Q14 | Passwords | **Both** | Every user can change their own password (current password required, same rules as registration). Admin can set a new password for any user. |

Details I'll apply unless you say otherwise:
- After any password change or reset, that user's other signed-in sessions stop working (the server already reloads the user on every request, so this is cheap). The user who changed their own password stays signed in.
- An admin reset doesn't force a change at next login, and no email is sent (mail may be disabled).
- Admin can't reset their own password through the reset action; they use the normal change form.
- Hall requests stay as they are; only auditoriums move to managed facilities.

## Raised during Phase 5 (my choices; say if you want them changed)

- **Menu labels** now equal the page titles: My Bookings → Today's Periods, Halls → Hall Booking, Auditorium → Auditorium Request, Messages → My Requests, History → History & Reports, Dashboard → Facility Usage, Enrollment → Course Enrollment, Timetable → Timetable & Calendar, Register → Users; new Account page for every role. Full table in IMPLEMENTATION_LOG.md.
- **Hall time selection:** instead of picking periods, the requester picks a start and end from lists that contain only free times, with a bar showing the day's bookings. The server rules (no overlap with accepted requests, booking window) are unchanged.
- **Facility Booking calendar** opens on the next open date once today's last period has started, since nothing can be booked today by then.
- **Row actions** (Delete, Remove, Free, Withdraw) are quiet red text buttons; the confirm dialog that follows uses the strong red button.
- **Marking a holiday** uses the normal primary button; it isn't destructive.
- The two auditoriums created by the migration use the details from the old request page: Vivekananda (Block A, 500 seats, AC, projector, sound system) and Tag (Block B, 300 seats, projector, sound system). Edit them on the Facilities page if these are wrong.

## Clarified during Phase 6

- **Student Rep window** "within 7 days" is today plus the next 6 days (as implemented since before Phase 3, on both server and page). From a Monday, the last weekday a rep can book is Friday. Say if you meant today plus 7.

## Decided after Phase 8 (2026-12-21)

| # | Question | Decision |
|---|---|---|
| K5 | Auditorium requests on holidays? (Hall requests are refused on holidays.) | **Allowed**, as before. Events such as Annual Day may be held on a holiday. |
| K6 | Deleting a facility that is still in use? | **Refused.** The server counts, from today on: bookings, timetabled classes that aren't cancelled, and pending or accepted requests. If any exist it answers 409 and says what blocks it. The admin stops bookings instead, or frees them first. Past use doesn't block, and history keeps the name. |

Implementation detail I chose: timetabled classes count as use, so a room that a timetable still assigns can't be deleted until the timetables change.

## Class timetables and the CSEA role (2026-12-22)

Requested changes, and the answers to the questions they raised:

| Topic | Decision |
|---|---|
| Roles | **Admin, CSEA** (formerly secretary), **Faculty, Student Rep.** The plain student role is removed. |
| Class | **Program + year + batch**, for example "BE CSE · Year 2 · Batch P". Programs without batches have one class per year. A class can have **several student reps**. |
| Programs and batches | **Managed by the admin**, starting with ME CSE, ME CSE (DSCS), and BE CSE with batches P, Q, N. |
| Auditoriums, course enrollment | **Removed**, with their data. |
| Capacity | Rooms, labs and halls. Projectors have none. |
| Editing facilities | Every type, including the name. |
| Halls | **Faculty book directly.** CSEA and student reps still send a request to the admin. A faculty booking **wins over pending requests**: overlapping ones are rejected. |
| Class timetable | Filled in by the class's reps or the admin, from dropdowns only. Courses come from **one list the admin manages**. |
| How long a class holds its room | Every week of the **semester**, whose dates the admin sets. There is no "generate weeks" step any more. |
| Room and faculty clashes | **Blocked** (replaces Q9). The message names the class that has the room or faculty member. |
| Several courses in one period | **Allowed** for one class (electives, lab batches). Each is freed separately. |
| Freeing a class | By any rep of the class, its faculty member or the admin, for **that date only**. Removing it from the timetable ends it for the semester. |
| Daily Timetable (was Today's Periods) | For **faculty and student reps only**. Opens on today; any other date can be chosen. |
| Booking pages | Classrooms, labs, projectors and halls are separate pages. Free appears on what the user may release. |

### Details I chose (say if you want them changed)

- **A class added over an existing booking:** the booking stays, the class doesn't use the room on that date, and the rep is told. When the booking is freed, the class gets the room back.
- **Restoring a freed date** is possible until the class starts, unless someone has booked the room since.
- **A rep's extra booking** is shown to the class's other reps, but only the rep who made it, or the admin, can free it.
- **Faculty have a display name** (required), because timetables list them by it.
- **A faculty member who still teaches in a class timetable can't be deleted.** Change or remove those classes first.
- **Faculty hall bookings need no PDF**, since nobody reviews them.
- **Capacity is required** when adding or editing a room, lab or hall.
- **Forgotten password:** the user asks for a link with their User ID; it is emailed to the address on the account, works once and expires after 30 minutes. The admin reset stays.
- **Emails** go to the people listed in [NOTIFICATIONS.md](NOTIFICATIONS.md). Adding weekly classes, ordinary bookings and own withdrawals send none.
- **Renaming a facility** also changes it in bookings, timetables and hall requests. History keeps the name used at the time.
- **The admin doesn't book**, as before. *(Changed on 23 Dec 2026, see below.)*

## Names, facility types and admin bookings (2026-12-23)

| Topic | Decision |
|---|---|
| Names | **Every user has a name**: admin, CSEA, faculty and student reps. It is shown instead of the user ID in bookings, requests, history and receipts. |
| Courses | Can be added **in bulk** from CSV. |
| When booking closes | **5 minutes before the period starts**, on the same day too (the 15:00 period can be booked until 14:55). A period that has started can't be booked **or freed**, by anyone. Replaces Q4b. |
| Admin bookings | The admin **books everything directly**, halls included, several rooms in one period and any date ahead. Only real clashes stop them: a taken slot must be freed first. Holidays and stopped facilities stay closed. |
| Facility types | The admin can **add types**. Each is one of three kinds, fixed once added: **place** (by period, seats, usable in timetables), **equipment** (by period, no seats) or **hall** (time range, approval for CSEA and reps). Each type gets its own menu page. |

### Details I chose (say if you want them changed)

- **5 minutes, not 10:** it matches the 5-minute gap between periods, so the next period can still be booked as one ends. It is one constant on each side: `BOOKING_CUTOFF_MINUTES`.
- **Freeing** stays possible until the start itself. Halls follow the same 5 minutes.
- **The four built-in types** can't be renamed or deleted. An added type can be deleted once no facility has it.
- **"Facilities" is now "Manage Facilities".** The admin's list of hall bookings is now **Hall Bookings**, because **Halls** is where the admin books one.
- **Accounts from before names were required** keep working and are shown by user ID until the admin adds a name.
- A person can hold one place plus one of **each type** of equipment per period.

## Academic and event bookings (2026-12-23)

| Topic | Decision |
|---|---|
| Two purposes | Every facility can be booked for a **class** (by period) or an **event** (start and end time). An event blocks every period it overlaps and can't be put over a class. |
| Faculty | Book both directly. An event **needs a supporting PDF**. The menu has **Academic Booking** and **Event Booking** *(expandable at first; plain pages since 23 Dec, see below)*. |
| Student reps | **Classes only**, all from **Class Timetable**: choose a period, then "Every week" or "One date only" (today and the next 6 days). Any facility, and a projector can be added. No separate facility pages. |
| Halls for a class | A student rep **sends a request with the class details, without a PDF**; the hall is reserved once the admin accepts. Faculty reserve a hall for a class directly. |
| CSEA | **Events only.** Every booking, of any facility, is a request to the admin **with a PDF**. |
| Direct booking against a pending request | **The direct booking wins**, whoever makes it. The overlapping requests are rejected and their senders emailed. |
| Pending counts | Shown for every facility wherever something can be booked. |
| Admin menu | Doesn't grow with facility types: one **Facility Bookings** page and one **Event Booking** page with the types at the top, and Manage Facilities, Academic Setup and Users under **Setup**. |

These replace the hall rules above, "Booking pages" (one page per type) and "each type gets its own menu page".

### Permission matrix (current)

| | Admin | CSEA | Faculty | Student Rep |
|---|---|---|---|---|
| Book a period for a class | any facility, no limits | – | any facility, 60 days | any except halls, 6 days, with course and faculty member |
| Weekly class timetable | every class | – | – | own class |
| Hall for a class | directly | – | directly | request |
| Event | directly, PDF optional | request with PDF, 60 days | directly with PDF, 60 days | – |
| Decide requests | ✔ | – | – | – |
| Free a booking | any | – | own; extra classes naming them | own |
| Free one date of a class | any | – | classes they teach | own class |
| Withdraw a request or event | any | own | own | own |

### Details I chose (say if you want them changed)

- **The admin's PDF for an event is optional.**
- **No limit on events per person** at the same time, since they aren't tied to the person's own timetable.
- **The faculty member of a rep's extra class** must be free in that period, sees it in their Daily Timetable and can free it.
- **An accepted class request** is part of the timetable: it is freed or removed there, not withdrawn.
- **Pending counts don't say who asked.**
- **One facility per event booking.** A hall and a projector are two bookings.
- **A request for a hall can't include a projector.** Add it to the class after the hall is accepted.
- **Period bookings CSEA made earlier** stay; only the admin can free them.

## Clearer booking pages and menu (2026-12-23)

| Topic | Decision |
|---|---|
| Event Booking, all roles | Choosing a facility opens a window for the time, event name and PDF, so a long list never hides the form. The list can be searched. |
| Halls in class timetables | The admin can pick a hall when adding **or editing** a class, without approval. Student reps still send a request. |
| Daily Timetable | Now **My Schedule**: what you have on one day, to look up and free. It no longer links to the booking pages; **Add a projector** books one in a window on the same page. |
| Faculty menu | Academic Booking and Event Booking are plain pages with the facility types at the top, as for the admin. |
| Admin menu | "Facility Bookings" is now **Academic Booking**. **Setup** looks like a section: an arrow in front, the number of pages while closed, a shaded panel while open. |

Detail I chose: **My Schedule stays for both faculty and student reps.** It is the only page where faculty see their whole day, and where a rep sees freed dates and extra classes together.

## Course and class of an academic booking (2026-12-23)

Faculty and the admin can choose the **course** and the **class** (program, year, batch) when they book in Academic Booking. Neither is required. Details I chose:

- **Year is included**, because program and batch alone don't say which class. If a program is chosen, year and batch are needed too.
- **The class's reps see the booking** in My Schedule and Class Timetable and count as busy in that period, but only the booker and the admin can free it.
- **No clash check** against the class's own timetable: a class may have two things in one period, as with electives.

## Free search, reasons and maintenance (2026-12-23)

Three features chosen from a list of suggestions. Details I chose:

| Topic | Decision |
|---|---|
| Find a Free Facility | A page for the admin, faculty and CSEA: date, period or time, seats and type; what is free is booked or requested in a window on the same page. Student reps have no such page: the facility list in their Class Timetable already shows every facility with its seats and what is taken. |
| Reason | **Optional.** Asked when the admin rejects a request, cancels an event, or frees someone else's booking or class. Requesters read it in My Requests and in the email; for bookings and classes it is only in the email. Automatic rejections give their own reason. |
| Maintenance | Whole days, first to last, with a required reason. The facility opens again by itself. |
| What is already planned during maintenance | **Kept, not cancelled**, as with holidays. The admin sees the list and the people are emailed. Pending requests can't be accepted for those dates. |
| Weekly classes during maintenance | They go without the room on those dates, and the class can book another one. |

## Holidays, request label and moving to a hall (2026-12-24)

| Topic | Decision |
|---|---|
| Events on holidays | **Allowed for every facility**, for faculty, CSEA and the admin. This replaces the earlier rule that refused them. Classes and bookings for classes stay impossible on holidays. |
| Name of the pending indicator | **"2 student requests"** instead of "2 pending", because only CSEA and student reps send requests. The status of a request is still called Pending. |
| Student rep moves a class to a hall | Possible in **Edit**, as a request. The class keeps its room until the admin accepts; then it moves with its equipment and the room is released. Removing the class withdraws the request. |

## Events on weekends (2026-12-25)

| Topic | Decision |
|---|---|
| Events on weekends | **Allowed for every facility** on Saturdays and Sundays, as on holidays, for faculty, CSEA and the admin. Classes and bookings for classes still need a working day. |

## Developed by (2026-12-25)

| Topic | Decision |
|---|---|
| Credits for the students who developed the website | A public page, `/developed-by`, with an ID card per student. Linked from the signed-out pages and the foot of the menu, never from the booking pages. |
| Who is listed | `frontend/src/features/team/team.js`. The page is public, so add someone only with their consent. |

## Still open

Nothing.
