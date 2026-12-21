# Administrator manual

The administrator manages users, facilities, courses, timetables and the calendar, decides hall and auditorium requests, and can free any booking. Administrators don't book facilities themselves.

| Page | What it is for |
|---|---|
| Home | Requests waiting for a decision, with shortcuts |
| Requests | Accept or reject hall and auditorium requests |
| History & Reports | Every booking made or freed, every hall request, with CSV download |
| Facility Usage | Who uses what on a date; free a booking or withdraw a hall booking |
| Facilities | Add facilities, stop or allow bookings, delete |
| Course Enrollment | Each faculty member's courses, students and student reps |
| Timetable & Calendar | Faculty timetables, week generation, special Saturdays, holidays |
| Users | Register users (one or from CSV), set passwords, delete users |
| Account | Change your own password |

![Home for the administrator](images/home-admin.jpg)

@include _start.md

## Requests

**Requests** lists the hall and auditorium requests waiting for a decision. Filter hall requests by role with the chips.

![Requests](images/admin-requests.jpg)

- **View PDF** opens the supporting document in a new tab.
- **Accept** books the hall or auditorium for that time. Any other pending request for an overlapping time at the same place is **rejected automatically**. When mail is set up, the requester of a hall gets an email receipt.
- **Reject** declines the request.

Both ask for confirmation first. A request that someone else has decided in the meantime can't be decided again.

![Confirming a decision](images/admin-accept-dialog.jpg)

## History & Reports

Two tabs: **Bookings** (every booking made or freed, newest first) and **Hall requests** (every hall request with its status). Filter by facility type, facility or date. **Show more** loads the next 100 rows, and **Download CSV** saves every row that matches the filters, not just the ones on screen. History is kept when a user is deleted, shown as "<id> (deleted)".

![History & Reports](images/admin-history.jpg)

## Facility Usage

Pick a date to see every room, lab and projector by period (who booked it, or whose class it is), and below it the accepted hall and auditorium bookings.

![Facility Usage](images/admin-usage.jpg)

- **Free** (on a booked period) releases it. A booking is removed; a timetabled class is cancelled **for that date only**. The people affected are emailed when mail is set up.
- **Withdraw** (on a hall booking) cancels that accepted booking and emails the requester.

## Facilities

Add a facility with its **Name** and **Type** (room, lab, projector, hall, auditorium). For halls and auditoriums, add **Location**, **Capacity** and **Features**, which are shown to people making requests.

![Facilities](images/admin-facilities.jpg)

- **Stop bookings** hides a facility from the booking and request pages; existing bookings stay. **Allow bookings** reverses it.
- **Delete** removes a facility that is no longer used. It is refused while the facility has bookings or timetabled classes from today on, or pending or accepted requests, and the message says what blocks it. Use **Stop bookings** instead, or free the bookings and change the timetables first. Past bookings and history keep the name.

## Course Enrollment

Pick a faculty member and enter their name as shown to students, then their courses: code, name, whether it's a lab, and the student reps and students (by user ID). Saving updates everyone's timetable.

![Course Enrollment](images/admin-enrollment.jpg)

A course group is one faculty member's course. Two faculty members can teach the same course code to different sections; their bookings stay separate.

## Timetable & Calendar

Four tabs:

- **Build timetable**: pick a faculty member. Their enrolled courses appear as buttons. Set a default room and lab, choose a course, then choose the periods it runs in. Edit a cell to change its room or lab, then **Save timetable**. If existing bookings now clash with a class, they are listed for you to free if needed.
- **Generate weeks**: timetables are prepared 60 days ahead automatically. Generate further ahead (up to 400 days) here.
- **Special working days**: make a Saturday a working day, optionally following a weekday's timetable (for example "follows Monday"). Removing one removes its classes but keeps bookings made for it.
- **Holidays**: add one or more dates with a label. Nothing can be booked on a holiday. Bookings already made for that day are kept, so free them on Facility Usage if needed.

![Timetable & Calendar](images/admin-timetable.jpg)

## Users

- **Register user**: user ID, password (up to 72 characters), email and role.
- **Bulk register**: paste or upload a CSV with the columns `userId,password,role,email` (a header line is optional). Rows are checked one by one and the result lists what was created and what failed, and why (for example "Already exists").
- **Manage users**: search and filter by role. **Set password** gives a user a new password and signs them out everywhere. **Delete** removes a user. Their booking history is kept, their future bookings are freed, and their open requests are withdrawn. You can't delete or reset your own account here; use **Account**.

![Users](images/admin-users.jpg)

## Good practice

- Generate weeks after big timetable or calendar changes, and before a new term.
- To retire a facility, choose **Stop bookings** first; delete it once nothing uses it any more.
- Download History CSVs regularly if you need records outside the system.
