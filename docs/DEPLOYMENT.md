# Deployment

> For your own server with Nginx and a local MongoDB, follow [DEPLOYMENT_LOCAL.md](DEPLOYMENT_LOCAL.md) instead.

The usual setup is the backend on **Render** (a Node web service), the frontend on **Vercel** (static files) and the database on **MongoDB Atlas**. Any Node host and any static host will do; the requirements are below.

## 1. Database (MongoDB Atlas)

1. Use **separate databases** (or clusters) for production and development. The server refuses to start in development or test when its URI equals `MONGODB_PROD_URI`.
2. Create a database user with read/write access to the production database only. Use a long generated password.
3. Network access: allow the backend's outbound addresses. Render lists them under the service's *Outgoing IPs*; `0.0.0.0/0` only if you accept that risk.
4. Turn on Atlas backups (or schedule `mongodump`).
5. **Upgrading an existing database** to this version:
   1. Take a backup: `mongodump --uri "<prod URI>" --out backup-$(date +%F)`.
   2. From `backend/`, with `MONGODB_URI` set to production and `NODE_ENV=production`, dry-run the migrations, then apply them in order:
      ```bash
      node scripts/migrate-class-timetables.js --allow-production
      node scripts/migrate-class-timetables.js --confirm --allow-production
      node scripts/migrate-event-bookings.js --allow-production
      node scripts/migrate-event-bookings.js --confirm --allow-production
      ```
   Read each dry-run report before applying ([MIGRATION.md](MIGRATION.md)). Both scripts are safe to run again.

   A new, empty database needs no migration. Indexes are created when the server starts, and the first admin comes from `ADMIN_*` (below).

## 2. Backend (Render or any Node host)

| Setting | Value |
|---|---|
| Root directory | `backend` |
| Runtime | Node **20.19 or later** (set `NODE_VERSION`, or rely on `engines` in `package.json`) |
| Build command | `npm ci` |
| Start command | `npm start` (runs `node src/server.js`; `node server.js` also works) |
| Health check path | `/health` (returns 200 when the database is connected, 503 otherwise) |

Environment variables (all are described in `backend/.env.example`):

| Variable | Production value |
|---|---|
| `NODE_ENV` | `production` (**required**) |
| `MONGODB_URI` | The production connection string |
| `JWT_SECRET` | 32 or more random characters: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`. Changing it signs everyone out. |
| `CORS_ORIGINS` | The frontend URL(s), comma-separated, for example `https://facility-booking.vercel.app` (**required**). Links in emails, including password reset links, use the first one |
| `TRUST_PROXY` | Leave unset (defaults to `1` in production, which is right behind Render's proxy) |
| `MAIL_USER`, `MAIL_PASS` | A Gmail address and an App Password, to send receipts and notices. Leave both unset to switch mail off. |
| `ADMIN_USERID`, `ADMIN_PASSWORD`, `ADMIN_EMAIL` | Only for a new database: they create the first admin when none exists. Remove them after first login, then change the password. `ADMIN_NAME` is optional (default "Administrator"). |
| `JWT_EXPIRES_IN`, `LOGIN_RATE_LIMIT_MAX`, `LOGIN_RATE_LIMIT_WINDOW_MINUTES`, `LOG_LEVEL` | Optional (defaults: `24h`, `10`, `15`, `info`) |

If a setting is wrong, the server logs `Invalid configuration:` followed by every problem, and exits. Render shows this in the deploy log.

On start the log should show `Starting in production mode`, `MongoDB connected (<host>)`, and `Server running on port …`. A warning about old data means the migration hasn't run.

## 3. Frontend (Vercel or any static host)

| Setting | Value |
|---|---|
| Root directory | `frontend` |
| Build command | `npm run build` |
| Output directory | `dist` |
| Environment | `VITE_BACKEND_URL=https://<your-backend>/api` (including `/api`). It's built into the bundle, so redeploy after changing it. |

The app uses browser routing, so the host must answer every path with `index.html`. `frontend/vercel.json` does this on Vercel. Other hosts need the equivalent ("SPA fallback", or Netlify's `/* /index.html 200`).

## 4. After deploying: smoke check

1. `GET https://<backend>/health` returns `{"status":"ok","database":"connected"}`.
2. Open the frontend and sign in as an admin. Home shows "… waiting for a decision", which means the API and database are reachable.
3. Open **any page except Home and reload it**: it should load, not show a 404 (this checks the SPA fallback).
4. Academic Booking → Classrooms (as faculty): book a free period, then free it from Daily Timetable.
5. Class Timetables lists the programs (if not, the migration hasn't run). Add the semester, courses, capacities and reps' classes as described in [MIGRATION.md](MIGRATION.md#procedure).
6. If mail is configured, accept a test event request and check that the receipt arrives.

## 5. Rolling back

- **Code:** redeploy the previous commit on Render and Vercel.
- **Data:** the migration deletes data that older versions need (enrollments, timetables, auditoriums, student accounts). To go back to an older version, run `mongorestore --drop` from the backup taken in step 1.5.

## 6. Before the first production deploy of this version

- Rotate every credential that existed in plain text ([KNOWN_ISSUES.md](KNOWN_ISSUES.md) K1).
