# Administrator manual

The administrator manages users, facilities, the academic setup and class timetables, decides requests, and can book any facility and free any period.

| Page | What it is for |
|---|---|
| Home | Requests waiting for a decision, with shortcuts |
| Requests | Accept or reject requests |
| Class Timetables | Every class's weekly timetable |
| Find a Free Facility | Everything free at one time, with enough seats; book it there |
| Academic Booking | Who uses which facility on a date, for every type; book a period, free anything, cancel events |
| Event Booking | Book any facility for an event |
| History & Reports | Every booking, event and request, with CSV download |
| Setup → Manage Facilities | Add, edit and delete facilities and facility types; stop or allow bookings |
| Setup → Academic Setup | Semesters, programs, courses, holidays, special working days |
| Setup → Users | Register, edit and delete users; set passwords |
| Account | Change your own password |

![Home for the administrator](images/home-admin.jpg)

@include _start.md
The pages you need only now and then are under **Setup** in the menu: choose it to open or close the section. The menu stays the same however many facility types you add: **Academic Booking** and **Event Booking** list the types at the top of the page.

![Setup, opened](images/admin-setup-menu.jpg)

## Before a semester starts

1. **Setup → Academic Setup → Semesters:** add the semester's first and last day.
2. **Setup → Academic Setup → Programs and Courses:** check that every program, batch and course is there.
3. **Setup → Manage Facilities:** check the rooms and labs, with their capacity.
4. **Setup → Users:** register the faculty, and the student reps of each class. At the start of an academic year, use **Edit** to move reps to their new year.
5. The student reps, or you, fill in the **Class Timetables**.

## Academic Setup

![Academic Setup](images/admin-academic.jpg)

- **Semesters**: classes reserve their rooms from the first to the last day. Semesters can't overlap. Changing the dates applies at once.
- **Programs**: a name, the number of years, and the batches separated by commas (leave empty if there are none). One class is a program, a year and a batch.
- **Courses**: the list that timetables choose from. The code can't be changed later; the name can. **Add many courses** takes a CSV with one `code,name` per line: choose **Check and preview**, then **Add**. Courses that exist already are left as they are.
- **Holidays**: one or more dates with a label. No classes take place, and facilities can be booked only for events. Bookings already made for that day are kept, so free them if needed.
- **Special working days**: make a Saturday a working day, optionally following a weekday's timetable.

Programs, courses and semesters that are in use can't be deleted.

![Programs and their batches](images/admin-programs.jpg)

## Class Timetables

Choose the **Program**, **Year** and **Batch** to see that class's timetable. Its student reps see and edit the same one.

![Class Timetables](images/admin-timetable.jpg)

- **+ Add** puts a class into a period: pick the course, faculty member, room or hall, and equipment if needed. A seminar hall can be chosen like any room; only student reps need your approval for one. Its room is reserved every week of the semester. A room or faculty member another class already has at that time is greyed out, with the name of that class.
- Choose a class to **free one date**, **edit** it, or **remove** it for the whole semester.
- Bookings that already hold the room on some dates are kept, and the page lists them.

![Adding many courses](images/admin-courses.jpg)

## Find a Free Facility

Use this when you know the time and the size, but not which room. Enter the **Date**, choose **For a class** and a period, or **For an event** and a start and end time. **Seats needed** and **Type** are optional; with a number of seats, the closest fit comes first. Everything listed is free for the whole time. Choose **Book** to book it in a window on the same page.

![Find a Free Facility](images/find-free.jpg)

## Academic Booking

Choose the facility type at the top, then pick a date to see who uses each facility in each period: the course, class and faculty member, who booked it, or the event. "1 student request" under a free period counts the requests of CSEA and student reps for it. Weekends and holidays can be chosen as well, to see or cancel their events. **Events on this date**, below the table, lists events with their exact times.

![Academic Booking](images/admin-bookings.jpg)

**Book** opens a window where you can choose the course and the class (program, year and batch) it is for, both optional, and then books the period at once. If you choose a class, its student reps see the booking. You can book several rooms in one period and any date ahead, until 5 minutes before the period starts. To use a slot someone else has, free it first.

**Free** works on every period that hasn't started. A booking is removed; a class gives up its room **for that date only**. **Cancel event** withdraws an event. The people affected are emailed when mail is set up. You can add a **reason**, which goes into the email.

## Event Booking

Books any facility for a time range at once, without a request. Pick the date (weekends and holidays too), the facility, the times and the event name. The PDF is optional for you. Pending requests for an overlapping time are rejected.

## Requests

Requests that wait for a decision: CSEA's for events, with a PDF, and student reps' for a hall for a class, with the course and faculty member. "Instead of KP101" under the hall means the class is in that room now and moves to the hall if you accept. Faculty book directly, so theirs appear under Academic Booking instead.

![Requests](images/admin-requests.jpg)

- **View PDF** opens the supporting document in a new tab.
- **Accept** books the facility. A class request goes into the class timetable, for one date or every week. Any other pending request for an overlapping time is **rejected automatically**, and the requester gets an email receipt when mail is set up.
- **Reject** declines the request. You can add a **reason**; the requester reads it in My Requests and in the email.

![Rejecting with a reason](images/admin-reject.jpg)

## History & Reports

Two tabs: **Bookings by period** (every booking made or freed, newest first) and **Events and requests** (each with its status). Filter by facility type, facility or date. **Show more** loads the next 100 rows, and **Download CSV** saves every row that matches the filters, not just the ones on screen. History is kept when a user is deleted, shown as "<id> (deleted)".

![History & Reports](images/admin-history.jpg)

## Manage Facilities

Add a classroom, laboratory, projector, seminar hall or a facility of a type you added. Everything except equipment needs a **Capacity** (seats). **Location** and **Features** are optional.

![Manage Facilities](images/admin-facilities.jpg)

- **Edit** changes the name and details of any facility. A new name also changes in existing bookings and timetables.
- **Stop bookings** hides a facility from the booking pages and timetable lists; what is already booked stays. **Allow bookings** reverses it.
- **Maintenance** closes a facility from a first to a last day, with a reason such as "AC repair". Nobody can book it on those days, and it opens again by itself. What was already planned there **stays**: the window lists it and the people are emailed, so free what can't stay. Weekly classes go without the room on those days. **Remove** opens the facility again.
- **Delete** is refused while the facility has bookings, weekly classes or open requests, and the message says what blocks it. Past bookings and history keep the name.

![Closing a facility for maintenance](images/admin-maintenance.jpg)

### Facility types

The **Facility types** tab adds types beyond the four built-in ones, such as "Smart Board". Every type can be booked for classes and events. Choose its kind; that can't be changed later:

- **Place:** a room with seats, like classrooms.
- **Equipment:** no seats, can be added to a class, like projectors.
- **Hall:** a room with seats that student reps can only request.

A new type appears on the booking pages at once. A type can be deleted once no facility has it.

![Facility types](images/admin-facility-types.jpg)

## Users

![Registering a user](images/admin-users.jpg)

- **Register user**: the role, name, user ID, password and email. For a **student rep**, choose the program, year and batch; register several reps for the same class the same way. The name is what others see in timetables, bookings and requests.
- **Bulk register**: paste or upload a CSV with the columns `userId,password,role,email,name,program,year,batch`. Roles are `admin`, `csea`, `faculty` and `student_rep`. Everyone needs a name; the last three columns are only for student reps. The result lists what was created, and what failed and why.
- **Manage users**: search and filter. **Edit** changes the name, the email or a rep's class. "No name yet" marks accounts from before names were required: add one. **Set password** gives a new password and signs the user out everywhere. **Delete** keeps their history, frees their future bookings and withdraws their open requests. A faculty member who is still in a class timetable can't be deleted.

![Managing users](images/admin-manage-users.jpg)

## Emails

When mail is set up, you get an email for every new request. People are emailed when you decide their request, cancel their booking, free one of their classes, mark a day with their booking as a holiday, close a facility they planned to use, or create their account or reset their password. New users get their user ID by email, but never a password: give it to them yourself.

## Good practice

- To retire a facility, choose **Stop bookings** first; delete it once nothing uses it any more.
- Download History CSVs regularly if you need records outside the system.
