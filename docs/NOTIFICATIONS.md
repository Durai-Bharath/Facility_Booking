# Email notifications

The app emails people when something happens that they need to know about and didn't do themselves. Bookings that people make themselves are confirmed on screen, not by email, except events, which come with a receipt.

## Who is told about what

| Event | Who gets an email |
|---|---|
| CSEA requests a facility for an event, or a student rep requests a hall for a class | Every admin |
| The admin accepts a request | The requester, with the PDF receipt for an event |
| Faculty book a facility for an event | The faculty member, with the PDF receipt |
| The admin rejects a request | The requester, with the reason if one was given |
| A request is rejected automatically, because its time was booked | The requester |
| The admin cancels an event | The person who made it, with the reason if one was given |
| Someone else frees a booking: the admin, or the faculty member of a rep's extra class | The person who booked it |
| A class is freed for one date, or restored | Its faculty member and all reps of the class, except the person who did it |
| A date is marked as a holiday | Everyone with a booking, event or open request on that date |
| A facility is closed for maintenance | Everyone with a booking, event, open request or class there on those dates, one message each |
| Someone chooses **Forgot password?** for an account | The account's owner, with a one-time reset link |
| An account is created (single or bulk) | The new user, with their user ID |
| A password is changed by its owner, or reset by the admin | The account's owner |

**No email on purpose:** each weekly class added to a timetable (a rep adds dozens at the start of a semester), ordinary room bookings, and requests people withdraw themselves. Passwords are never emailed.

## Setting it up

1. Sign in to the Google account that should send the emails.
2. Turn on **2-Step Verification**: Google Account → Security.
3. Open <https://myaccount.google.com/apppasswords>, create an App Password named "Facility Booking", and copy its 16 letters.
4. In `backend/.env`, set `MAIL_USER` to the full Gmail address and `MAIL_PASS` to the App Password (without spaces).
5. Restart the backend. The log says `Email is on`, or why it isn't.

The account's normal password doesn't work: Gmail refuses it. If App Passwords isn't offered, 2-Step Verification is off, or the organisation that manages the account has disabled it.

With either setting empty, email is off and everything else works.

## How it works

- `src/notifications/index.js` decides who is told, with one method per event. Routes call it after the action succeeded.
- `src/notifications/templates.js` holds the wording, as plain text and HTML. Text that people typed is escaped.
- `src/lib/mailer.js` queues the messages and sends them one at a time in the background. A mail problem is logged and never fails or delays the action. Dropped connections are retried twice.
- After Gmail refuses the sign-in, nothing more is tried until the server restarts, so a wrong password can't get the mailbox locked.
- Each person gets a separate message, so addresses are never shared.
- **Links in emails use the first address in `CORS_ORIGINS`**, so list the public frontend address first. Reset links don't work otherwise.

## Limits

- **Gmail's daily limit** is about 500 recipients for a normal account and 2,000 for Google Workspace. A bulk registration of more users than that would lose the rest of its welcome emails.
- The queue is in memory: messages still waiting when the server stops are lost.
- Addresses reserved for examples (`@example.com`, `.test`, …) are skipped, so the seeded test users never get mail. To see an email, give a test user a real address under Users → Edit.
