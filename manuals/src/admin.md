# Administrator manual

The administrator manages users, facilities, the academic setup and class timetables, decides hall requests, and can free any period. Administrators don't book facilities themselves.

| Page | What it is for |
|---|---|
| Home | Hall requests waiting for a decision, with shortcuts |
| Today's Periods | Any class's timetable for today or another date |
| Class Timetables | Every class's weekly timetable |
| Classrooms, Labs, Projectors | Who uses what on a date; free any period |
| Halls | Hall bookings on a date; withdraw one |
| Requests | Accept or reject hall requests |
| History & Reports | Every booking made or freed, every hall request, with CSV download |
| Facilities | Add, edit and delete facilities; stop or allow bookings |
| Academic Setup | Semesters, programs, courses, holidays, special working days |
| Users | Register, edit and delete users; set passwords |
| Account | Change your own password |

![Home for the administrator](images/home-admin.jpg)

@include _start.md

## Before a semester starts

1. **Academic Setup → Semesters:** add the semester's first and last day.
2. **Academic Setup → Programs and Courses:** check that every program, batch and course is there.
3. **Facilities:** check the rooms and labs, with their capacity.
4. **Users:** register the faculty, and the student reps of each class. At the start of an academic year, use **Edit** to move reps to their new year.
5. The student reps, or you, fill in the **Class Timetables**.

## Academic Setup

![Academic Setup](images/admin-academic.jpg)

- **Semesters**: classes reserve their rooms from the first to the last day. Semesters can't overlap. Changing the dates applies at once.
- **Programs**: a name, the number of years, and the batches separated by commas (leave empty if there are none). One class is a program, a year and a batch.
- **Courses**: the list that timetables choose from. The code can't be changed later; the name can.
- **Holidays**: one or more dates with a label. No classes take place and nothing can be booked. Bookings already made for that day are kept, so free them if needed.
- **Special working days**: make a Saturday a working day, optionally following a weekday's timetable.

Programs, courses and semesters that are in use can't be deleted.

![Programs and their batches](images/admin-programs.jpg)

## Class Timetables

Choose the **Program**, **Year** and **Batch** to see that class's timetable. Its student reps see and edit the same one.

![Class Timetables](images/admin-timetable.jpg)

- **+ Add** puts a class into a period: pick the course, faculty member and room or lab. Its room is reserved every week of the semester. A room or faculty member another class already has at that time is greyed out, with the name of that class.
- Choose a class to **free one date**, **edit** it, or **remove** it for the whole semester.
- Bookings that already hold the room on some dates are kept, and the page lists them.

## Today's Periods

Choose the **Program**, **Year** and **Batch** to see that class's periods. The page opens on today; pick a **Date**, or use **Previous day** and **Next day**, to see another day. **Free** releases a class or booking on the date shown.

![Today's Periods for the administrator](images/admin-today.jpg)

## Classrooms, Labs, Projectors and Halls

Pick a date to see who uses each facility in each period: the course, class and faculty member, or who booked it.

![Classrooms for the administrator](images/admin-classrooms.jpg)

**Free** works on every period that hasn't started. A booking is removed; a class gives up its room **for that date only**. The people affected are emailed when mail is set up.

**Halls** lists the confirmed hall bookings of a date. **Withdraw** cancels one and emails the person who booked it.

![Halls for the administrator](images/admin-halls.jpg)

## Requests

Hall requests from CSEA and student reps that wait for a decision. Faculty book halls directly, so theirs appear under Halls instead.

![Requests](images/admin-requests.jpg)

- **View PDF** opens the supporting document in a new tab.
- **Accept** books the hall. Any other pending request for an overlapping time is **rejected automatically**, and the requester gets an email receipt when mail is set up.
- **Reject** declines the request.

## History & Reports

Two tabs: **Bookings** (every booking made or freed, newest first) and **Hall requests** (every hall request with its status). Filter by facility type, facility or date. **Show more** loads the next 100 rows, and **Download CSV** saves every row that matches the filters, not just the ones on screen. History is kept when a user is deleted, shown as "<id> (deleted)".

![History & Reports](images/admin-history.jpg)

## Facilities

Add a classroom, laboratory, projector or seminar hall. Rooms, labs and halls need a **Capacity** (seats). **Location** and **Features** are optional.

![Facilities](images/admin-facilities.jpg)

- **Edit** changes the name and details of any facility. A new name also changes in existing bookings and timetables.
- **Stop bookings** hides a facility from the booking pages and timetable lists; what is already booked stays. **Allow bookings** reverses it.
- **Delete** is refused while the facility has bookings, weekly classes or open requests, and the message says what blocks it. Past bookings and history keep the name.

## Users

![Registering a user](images/admin-users.jpg)

- **Register user**: the role, user ID, password and email. For a **student rep**, choose the program, year and batch; register several reps for the same class the same way. For **faculty**, enter the name shown in timetables.
- **Bulk register**: paste or upload a CSV with the columns `userId,password,role,email,name,program,year,batch`. Roles are `admin`, `csea`, `faculty` and `student_rep`. Leave columns a role doesn't need empty. The result lists what was created, and what failed and why.
- **Manage users**: search and filter. **Edit** changes the email, a faculty member's name or a rep's class. **Set password** gives a new password and signs the user out everywhere. **Delete** keeps their history, frees their future bookings and withdraws their open requests. A faculty member who is still in a class timetable can't be deleted.

![Managing users](images/admin-manage-users.jpg)

## Good practice

- To retire a facility, choose **Stop bookings** first; delete it once nothing uses it any more.
- Download History CSVs regularly if you need records outside the system.
