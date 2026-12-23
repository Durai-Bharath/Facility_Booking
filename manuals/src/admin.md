# Administrator manual

The administrator manages users, facilities, the academic setup and class timetables, decides hall requests, and can book any facility and free any period.

| Page | What it is for |
|---|---|
| Home | Hall requests waiting for a decision, with shortcuts |
| Class Timetables | Every class's weekly timetable |
| Classrooms, Labs, Projectors | Book a period; see who uses what; free any period |
| Halls | Book a hall directly |
| Hall Bookings | Hall bookings on a date; withdraw one |
| Requests | Accept or reject hall requests |
| History & Reports | Every booking made or freed, every hall request, with CSV download |
| Manage Facilities | Add, edit and delete facilities and facility types; stop or allow bookings |
| Academic Setup | Semesters, programs, courses, holidays, special working days |
| Users | Register, edit and delete users; set passwords |
| Account | Change your own password |

![Home for the administrator](images/home-admin.jpg)

@include _start.md

## Before a semester starts

1. **Academic Setup → Semesters:** add the semester's first and last day.
2. **Academic Setup → Programs and Courses:** check that every program, batch and course is there.
3. **Manage Facilities:** check the rooms and labs, with their capacity.
4. **Users:** register the faculty, and the student reps of each class. At the start of an academic year, use **Edit** to move reps to their new year.
5. The student reps, or you, fill in the **Class Timetables**.

## Academic Setup

![Academic Setup](images/admin-academic.jpg)

- **Semesters**: classes reserve their rooms from the first to the last day. Semesters can't overlap. Changing the dates applies at once.
- **Programs**: a name, the number of years, and the batches separated by commas (leave empty if there are none). One class is a program, a year and a batch.
- **Courses**: the list that timetables choose from. The code can't be changed later; the name can. **Add many courses** takes a CSV with one `code,name` per line: choose **Check and preview**, then **Add**. Courses that exist already are left as they are.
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

![Adding many courses](images/admin-courses.jpg)

## Booking and freeing

Pick a date to see who uses each facility in each period: the course, class and faculty member, or who booked it.

![Classrooms for the administrator](images/admin-classrooms.jpg)

**Book** takes a free period at once. You can book several rooms in one period and any date ahead, until 5 minutes before the period starts. To use a slot someone else has, free it first.

**Free** works on every period that hasn't started. A booking is removed; a class gives up its room **for that date only**. The people affected are emailed when mail is set up.

**Halls** books a hall for a time range at once, without a request. Pending requests for an overlapping time are rejected.

**Hall Bookings** lists the confirmed hall bookings of a date. **Withdraw** cancels one and emails the person who booked it.

![Hall Bookings](images/admin-halls.jpg)

## Requests

Hall requests from CSEA and student reps that wait for a decision. Administrators and faculty book halls directly, so theirs appear under Hall Bookings instead.

![Requests](images/admin-requests.jpg)

- **View PDF** opens the supporting document in a new tab.
- **Accept** books the hall. Any other pending request for an overlapping time is **rejected automatically**, and the requester gets an email receipt when mail is set up.
- **Reject** declines the request.

## History & Reports

Two tabs: **Bookings** (every booking made or freed, newest first) and **Hall requests** (every hall request with its status). Filter by facility type, facility or date. **Show more** loads the next 100 rows, and **Download CSV** saves every row that matches the filters, not just the ones on screen. History is kept when a user is deleted, shown as "<id> (deleted)".

![History & Reports](images/admin-history.jpg)

## Manage Facilities

Add a classroom, laboratory, projector, seminar hall or a facility of a type you added. Everything except equipment needs a **Capacity** (seats). **Location** and **Features** are optional.

![Manage Facilities](images/admin-facilities.jpg)

- **Edit** changes the name and details of any facility. A new name also changes in existing bookings and timetables.
- **Stop bookings** hides a facility from the booking pages and timetable lists; what is already booked stays. **Allow bookings** reverses it.
- **Delete** is refused while the facility has bookings, weekly classes or open requests, and the message says what blocks it. Past bookings and history keep the name.

### Facility types

The **Facility types** tab adds types beyond the four built-in ones, such as "Smart Board". Choose how the type is booked; that can't be changed later:

- **Place:** by period, has seats, can be used in class timetables, like classrooms.
- **Equipment:** by period, no seats, like projectors.
- **Hall:** for a time range. CSEA and student reps need your approval.

Each type gets its own page in everyone's menu. A type can be deleted once no facility has it.

![Facility types](images/admin-facility-types.jpg)

## Users

![Registering a user](images/admin-users.jpg)

- **Register user**: the role, name, user ID, password and email. For a **student rep**, choose the program, year and batch; register several reps for the same class the same way. The name is what others see in timetables, bookings and requests.
- **Bulk register**: paste or upload a CSV with the columns `userId,password,role,email,name,program,year,batch`. Roles are `admin`, `csea`, `faculty` and `student_rep`. Everyone needs a name; the last three columns are only for student reps. The result lists what was created, and what failed and why.
- **Manage users**: search and filter. **Edit** changes the name, the email or a rep's class. "No name yet" marks accounts from before names were required: add one. **Set password** gives a new password and signs the user out everywhere. **Delete** keeps their history, frees their future bookings and withdraws their open requests. A faculty member who is still in a class timetable can't be deleted.

![Managing users](images/admin-manage-users.jpg)

## Emails

When mail is set up, you get an email for every new hall request. People are emailed when you decide their request, cancel their booking, free one of their classes, mark a day with their booking as a holiday, or create their account or reset their password. New users get their user ID by email, but never a password: give it to them yourself.

## Good practice

- To retire a facility, choose **Stop bookings** first; delete it once nothing uses it any more.
- Download History CSVs regularly if you need records outside the system.
