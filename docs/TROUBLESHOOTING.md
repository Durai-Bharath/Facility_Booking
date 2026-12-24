# Troubleshooting

## Starting the backend

| Symptom | Cause and fix |
|---|---|
| `Invalid configuration:` and the server exits | Each following line names a variable and the problem. Fix them in `backend/.env` (or the host's environment). |
| `…required in development; the production database is never used outside production` | Set `MONGODB_URI` (or `MONGODB_DEV_URI`) to a development database. |
| `Refusing to use the production database (MONGODB_PROD_URI) while NODE_ENV=development` | Your development URI is the production one. Use a separate database. |
| `MongoServerSelectionError` / it hangs at connecting | The database isn't reachable. Check that `mongod` or Docker is running, or the Atlas network access list and user password. |
| `EADDRINUSE :8080` | Another process uses the port. Stop it, or set `PORT`. |
| An unexpected Node version error | The backend needs Node 20.19 or later (`node -v`). |

## Frontend and API

| Symptom | Cause and fix |
|---|---|
| Network or CORS errors in the browser | Is the backend running? `VITE_BACKEND_URL` must end in `/api`, or be empty to use the dev proxy. The frontend's origin must be in `CORS_ORIGINS`. |
| Reloading a page on the deployed site gives 404 | The host lacks the SPA fallback (`frontend/vercel.json` on Vercel; see [DEPLOYMENT.md](DEPLOYMENT.md) §3). |
| The deployed frontend still calls the old backend | `VITE_BACKEND_URL` is built into the bundle: change it and rebuild or redeploy. |
| A page shows "Could not load…" with *Try again* | The API call failed. The message gives the reason (network, permission, validation), and the server log has details for `500`s. |

## Signing in

| Symptom | Cause and fix |
|---|---|
| "Invalid userId or password" | Check both. User ids are case-sensitive. An admin can set a new password on the Users page. |
| `429 Too many failed login attempts` | 10 failures for that user from that address within 15 minutes. Wait, or restart the backend in development. |
| "Your session has expired" | Tokens last `JWT_EXPIRES_IN` (default 24 h). Sign in again. Changing `JWT_SECRET` also expires every session. |
| "Your password was changed. Please sign in again." | The password was changed or reset after this session signed in. |
| "Your account no longer exists" | An admin deleted the account. |
| No admin can sign in on a new database | Set `ADMIN_USERID`, `ADMIN_PASSWORD` and `ADMIN_EMAIL` and restart. The admin is created only when no admin exists. |

## Booking and requests

| Message or symptom | Meaning |
|---|---|
| "Bookings close 5 minutes before the start …" / "The … slot has already started" / "This date is in the past" | A period can be booked until 5 minutes before it starts, and freed until it starts, in India time (IST). The message gives the server's time: if that is wrong, see [The server's clock](#the-servers-clock). |
| "Bookings can be made at most 60 days ahead" / "Student reps can book only for today and the next 6 days" | The role's booking window. |
| "… is a holiday" / "… is not a working day" | Bookings for classes are refused on weekends and on holidays; events are possible on holidays. A special Saturday must be added under Academic Setup. |
| "KP101 is already booked for this period" | Someone else got it first, or a class holds the room. The page reloads with the current state. |
| "You already have a room or class in this period" | One room, lab or hall, plus one of each type of equipment, per period. Admins have no limit. |
| "You can only free bookings you made yourself" | Ask the person who booked it, or an admin. A timetabled class can be freed by its student reps, its faculty member or an admin. |
| "… is already booked for this time" | A class, booking or event overlaps. Pick another time. |
| "… needs the administrator's approval" | Student reps request halls from Class Timetable: choose the hall and send the request. |
| "Your account has no class yet" on Class Timetable | The admin sets the rep's program, year and batch under Users → Edit. |
| "No current semester" on Class Timetable | The admin adds the semester's dates under Academic Setup. |
| "… is already taken in this period by …" | Another class has that room or faculty member then. Choose another, or ask that class's reps. |
| A class doesn't appear on a date | Check that the date is inside the semester, isn't a holiday, and that the class wasn't freed (Class Timetable → the class → Free a date). |
| The server logs "This database still has data from before class timetables" | Run the migration in [MIGRATION.md](MIGRATION.md). |
| Earlier hall bookings are missing, and the server logs "Earlier hall bookings and requests are not shown yet" | Run `migrate-event-bookings.js` ([MIGRATION.md](MIGRATION.md#event-bookings)). |

## The server's clock

Periods open and close by the clock of the computer the **backend** runs on. If it is wrong, a period that hasn't started is refused as "already started", although the browser still offers it.

Check it. "System clock synchronized" should say `yes`, and the time should match your phone:

```bash
timedatectl
```

- **Not synchronized:** many campus networks block outside time servers. Ask for the campus time server's address and set it as `NTP=` in `/etc/systemd/timesyncd.conf`, then run `sudo systemctl restart systemd-timesyncd`.
- **Wrong by about 5½ hours on a computer that also has Windows:** Windows keeps the hardware clock in local time and Linux in UTC, so each start into the other shifts it. `sudo timedatectl set-local-rtc 1` makes Linux do as Windows does.
- **Set it once by hand**, from a web server's time:

```bash
sudo date -s "$(curl -sI https://www.google.com | grep -i '^date:' | cut -d' ' -f2-)" && sudo hwclock --systohc
```

Restart the backend afterwards. Entries made while the clock was wrong keep their wrong times.

## Email

| Symptom | Cause and fix |
|---|---|
| No email arrives | Look for `Email is on` or `Email will not be sent: …` in the server log at startup. Then check that the user has a real address: `@example.com` and similar are skipped. |
| "Reset links can't be emailed right now" | Email is off or the mailbox refused the sign-in. An admin can set the password under Users. |
| A reset link opens the wrong address | The first entry in `CORS_ORIGINS` isn't the public frontend address. |
| "the mailbox refused the sign-in" | `MAIL_PASS` isn't an App Password. Create one as described in [NOTIFICATIONS.md](NOTIFICATIONS.md#setting-it-up), then restart the backend. |

## Tests

| Symptom | Cause and fix |
|---|---|
| The first backend test run is slow, or fails downloading MongoDB | `mongodb-memory-server` downloads a MongoDB binary once (about 100 MB). Retry with network access. |
| E2E: `Executable doesn't exist` | Run `npx playwright install chromium`, or use an installed Chrome with `E2E_BROWSER_CHANNEL=chrome npm test`. |
| E2E: port 8199 or 4299 in use | A previous run is still going, or another app uses the port. Stop it, or set `E2E_BACKEND_PORT` / `E2E_FRONTEND_PORT`. |
| E2E: "configured VITE_BACKEND_URL found in the E2E bundle" | The build picked up `frontend/.env`. The E2E config sets `VITE_BACKEND_URL=` itself, so check that nothing else overrides it. |

## Where to look

- **Backend log:** every unexpected error is logged with its stack. Set `LOG_LEVEL=debug` for more.
- **Permissions:** `backend/src/constants/roles.js` (server), `frontend/src/app/routes.js` (menus) and [DECISIONS.md](DECISIONS.md) (what was agreed).
- **Data:** the `reservations` collection is the truth for who holds a slot ([DATABASE.md](DATABASE.md)).
