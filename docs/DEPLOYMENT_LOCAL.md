# Deploying on your own server (Nginx + MongoDB)

Runs everything on one Ubuntu machine, for example a server on the college network:

```
Browser ──http(s)──▶ Nginx :80/:443 ─┬─ /            built frontend in /var/www/facility-booking
                                     └─ /api, /health ──▶ Node backend 127.0.0.1:8080 ──▶ MongoDB 127.0.0.1:27017
```

Only Nginx is reachable from other machines. The backend and the database listen on the machine itself.

Written for **Ubuntu 24.04** and a user who can use `sudo`. For Render, Vercel and Atlas, see [DEPLOYMENT.md](DEPLOYMENT.md).

**Before you start, decide:**

| What | Example in this guide | Yours |
|---|---|---|
| The address people will type | `booking.example.lan`, or an IP such as `192.168.1.50` | |
| Admin's first password | – | |
| Gmail address and App Password for emails (optional) | see [NOTIFICATIONS.md](NOTIFICATIONS.md#setting-it-up) | |

## Step 1. Install Node.js, Nginx and MongoDB

**First check the clock.** Bookings open and close by the server's time, so `timedatectl` must show the right time and "System clock synchronized: yes". If not, see [The server's clock](TROUBLESHOOTING.md#the-servers-clock).

**Node.js 24** (the app needs 20.19 or later) and Nginx:

```bash
sudo apt update
sudo apt install -y curl gnupg git nginx rsync
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt install -y nodejs
node -v
```

**MongoDB 8.0**, from MongoDB's own repository (Ubuntu doesn't include it):

```bash
curl -fsSL https://www.mongodb.org/static/pgp/server-8.0.asc | sudo gpg --dearmor -o /usr/share/keyrings/mongodb-server-8.0.gpg
echo "deb [ arch=amd64,arm64 signed-by=/usr/share/keyrings/mongodb-server-8.0.gpg ] https://repo.mongodb.org/apt/ubuntu noble/mongodb-org/8.0 multiverse" | sudo tee /etc/apt/sources.list.d/mongodb-org-8.0.list
sudo apt update
sudo apt install -y mongodb-org
sudo systemctl enable --now mongod
systemctl status mongod --no-pager
```

It should say `active (running)`. On Ubuntu 22.04, write `jammy` instead of `noble`. MongoDB needs a processor with AVX; if `mongod` stops with `Illegal instruction`, the machine (often a virtual one with an old CPU type) doesn't have it.

## Step 2. Secure MongoDB

MongoDB starts without passwords. Create two users: an administrator for you, and one for the app that can reach only its own database.

Make two passwords and note them down. These contain only letters and digits, so they need no escaping in the connection string:

```bash
openssl rand -hex 24
openssl rand -hex 24
```

Open the MongoDB shell with `mongosh`, and paste this with your passwords:

```js
use admin
db.createUser({ user: "dbadmin", pwd: "FIRST_PASSWORD", roles: ["root"] })

use facility_booking
db.createUser({ user: "facility", pwd: "SECOND_PASSWORD", roles: [{ role: "readWrite", db: "facility_booking" }] })
exit
```

Turn on password checking: open `sudo nano /etc/mongod.conf` and set these two sections (leave the rest):

```yaml
net:
  port: 27017
  bindIp: 127.0.0.1

security:
  authorization: enabled
```

Restart, and check that the app's user can sign in:

```bash
sudo systemctl restart mongod
mongosh "mongodb://facility@127.0.0.1:27017/facility_booking?authSource=facility_booking" --eval "db.runCommand({ ping: 1 })"
```

It asks for the second password and prints `{ ok: 1 }`.

## Step 3. Get the code

The code lives in `/opt/facility-booking` and runs as its own user, `facility`, which can't sign in.

```bash
sudo git clone <your repository address> /opt/facility-booking
sudo adduser --system --group --no-create-home --home /opt/facility-booking facility
sudo chown -R facility:facility /opt/facility-booking
```

If the version you want isn't on the main branch, switch to it: `sudo -u facility git -C /opt/facility-booking switch <branch>`.

No repository the server can reach? On your own computer, in the project folder, run `git archive --format=tar.gz -o facility-booking.tar.gz HEAD`, copy the file over with `scp`, and unpack it into `/opt/facility-booking`. It contains only committed files, so no passwords travel with it.

## Step 4. Set up the backend

```bash
cd /opt/facility-booking/backend
sudo -u facility npm ci --omit=dev
sudo -u facility cp .env.example .env
sudo chmod 600 .env
openssl rand -hex 48
sudo nano .env
```

Fill in `.env`. The `openssl` line above printed a value for `JWT_SECRET`.

```ini
NODE_ENV=production
PORT=8080
HOST=127.0.0.1
MONGODB_URI=mongodb://facility:SECOND_PASSWORD@127.0.0.1:27017/facility_booking?authSource=facility_booking
JWT_SECRET=THE_VALUE_FROM_OPENSSL
CORS_ORIGINS=http://booking.example.lan
ADMIN_USERID=admin
ADMIN_PASSWORD=A_STRONG_FIRST_PASSWORD
ADMIN_EMAIL=you@your-college.edu
MAIL_USER=
MAIL_PASS=
```

- **`CORS_ORIGINS`** is the address people type, starting with `http://` or `https://`, without a slash at the end. Links in emails, such as password resets, use it too.
- **`HOST=127.0.0.1`** keeps the backend reachable only through Nginx.
- **`ADMIN_*`** creates the first administrator when there is none.
- **`MAIL_*`**: leave empty for no emails, or use a Gmail address and App Password. The server then needs internet access to Gmail (port 465).

## Step 5. Run the backend as a service

A service starts with the machine and restarts if it crashes.

```bash
sudo cp /opt/facility-booking/deploy/systemd/facility-booking.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now facility-booking
sudo journalctl -u facility-booking -n 20 --no-pager
curl http://127.0.0.1:8080/health
```

The log should show `Starting in production mode`, `MongoDB connected (127.0.0.1/facility_booking)` and `Server running on 127.0.0.1:8080`. The last command prints `{"status":"ok","database":"connected"}`. A wrong setting is listed in the log after `Invalid configuration:`.

## Step 6. Build the frontend

Leaving `VITE_BACKEND_URL` empty makes the site call `/api` on its own address, which Nginx passes on.

```bash
cd /opt/facility-booking/frontend
sudo -u facility npm ci
sudo -u facility env VITE_BACKEND_URL= npm run build
sudo mkdir -p /var/www/facility-booking
sudo rsync -a --delete dist/ /var/www/facility-booking/
```

## Step 7. Set up Nginx

```bash
sudo cp /opt/facility-booking/deploy/nginx/facility-booking.conf /etc/nginx/sites-available/facility-booking
sudo nano /etc/nginx/sites-available/facility-booking
```

Change `server_name booking.example.lan;` to your address: the name, or the IP, the same as in `CORS_ORIGINS` without `http://`. Then switch the site on:

```bash
sudo ln -s /etc/nginx/sites-available/facility-booking /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

`nginx -t` must say `test is successful`. Other sites on the same Nginx keep working, because each answers to its own `server_name`. If you see "Welcome to nginx" instead of the app and nothing else uses this server, remove the default site: `sudo rm /etc/nginx/sites-enabled/default`, then reload.

**A name without a DNS server:** ask your network administrator to add it, or add the line `192.168.1.50 booking.example.lan` to the hosts file of each computer (`/etc/hosts`; on Windows `C:\Windows\System32\drivers\etc\hosts`). Using the IP address as the address needs neither.

## Step 8. Firewall

Allow only SSH and the website:

```bash
sudo ufw allow OpenSSH
sudo ufw allow "Nginx Full"
sudo ufw enable
sudo ufw status
```

Allow OpenSSH **before** enabling, or you lock yourself out. Ports 8080 and 27017 must not be in the list.

## Step 9. HTTPS

Over plain `http`, passwords cross the network readable. Do this before real users sign in.

**The server has a public domain name** and is reachable from the internet: Certbot gets a free certificate, edits the Nginx site and renews by itself.

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d booking.your-college.edu
```

**Only on the college network:** ask the IT department for a certificate for the server's name. Put the files on the server and change the site in `/etc/nginx/sites-available/facility-booking`: replace the two `listen` lines with

```nginx
    listen 443 ssl;
    listen [::]:443 ssl;
    ssl_certificate     /etc/ssl/certs/facility-booking.crt;
    ssl_certificate_key /etc/ssl/private/facility-booking.key;
```

and add this second block at the end of the file, so `http` leads to `https`:

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name booking.example.lan;
    return 301 https://$host$request_uri;
}
```

A self-signed certificate also encrypts, but every browser shows a warning first.

Either way, then change `CORS_ORIGINS` in `backend/.env` to `https://…` and run:

```bash
sudo nginx -t && sudo systemctl reload nginx
sudo systemctl restart facility-booking
```

## Step 10. First sign-in and check

1. Open the address **from another computer** and sign in as the admin from `.env`.
2. Open any page, such as Manage Facilities, and reload it. It should load again, not show a 404.
3. Change the admin's password under **Account**. Then empty the three `ADMIN_*` settings in `.env`.
4. Under **Academic Setup**, add the programs, courses and semester; under **Manage Facilities**, the rooms; under **Users**, the faculty and student reps. The [admin manual](../manuals/admin_manual.pdf) has the order.
5. If email is on, use **Forgot password?** for a user with a real address, and check that the link in the email opens the site.

## Moving existing data here

From Atlas or another MongoDB. `<old database>` is the name after the last `/` in the old connection string:

```bash
mongodump --uri "<old connection string>" --gzip --archive=old-data.gz
mongorestore --uri "mongodb://facility@127.0.0.1:27017/facility_booking?authSource=facility_booking" --gzip --archive=old-data.gz --nsInclude "<old database>.*" --nsFrom "<old database>.*" --nsTo "facility_booking.*"
```

If the data comes from an earlier version of the app, also run the two migrations. The first deletes old data on purpose, so read [MIGRATION.md](MIGRATION.md) first. The first command only reports:

```bash
cd /opt/facility-booking/backend
sudo -u facility node scripts/migrate-class-timetables.js --allow-production
sudo -u facility node scripts/migrate-class-timetables.js --confirm --allow-production
sudo -u facility node scripts/migrate-event-bookings.js --confirm --allow-production
sudo systemctl restart facility-booking
```

## Daily backups

Put the connection string in a file only root can read, so the password isn't visible in the process list:

```bash
sudo mkdir -p /var/backups/facility-booking
sudo chmod 700 /var/backups/facility-booking
echo 'uri: mongodb://facility:SECOND_PASSWORD@127.0.0.1:27017/facility_booking?authSource=facility_booking' | sudo tee /etc/facility-booking-backup.yml > /dev/null
sudo chmod 600 /etc/facility-booking-backup.yml
sudo nano /etc/cron.d/facility-booking-backup
```

Paste these two lines: a backup at 02:00 every night, and removal of backups older than 30 days.

```
0 2 * * * root mongodump --quiet --config /etc/facility-booking-backup.yml --gzip --archive=/var/backups/facility-booking/$(date +\%F).gz
30 2 * * * root find /var/backups/facility-booking -name '*.gz' -mtime +30 -delete
```

Copy the backups to another machine as well: a broken disk takes both the data and its backups.

**Restoring one** replaces the current data:

```bash
sudo systemctl stop facility-booking
sudo mongorestore --config /etc/facility-booking-backup.yml --drop --gzip --archive=/var/backups/facility-booking/2027-01-31.gz
sudo systemctl start facility-booking
```

## Updating to a new version

Take a backup first. Then:

```bash
cd /opt/facility-booking
sudo -u facility git pull
cd backend && sudo -u facility npm ci --omit=dev
cd ../frontend && sudo -u facility npm ci && sudo -u facility env VITE_BACKEND_URL= npm run build
sudo rsync -a --delete dist/ /var/www/facility-booking/
sudo systemctl restart facility-booking
```

People get the new version when they next load a page.

## Everyday commands

| To | Run |
|---|---|
| See whether it runs | `systemctl status facility-booking mongod nginx` |
| Follow the backend's log | `sudo journalctl -u facility-booking -f` |
| Restart after changing `.env` | `sudo systemctl restart facility-booking` |
| See Nginx errors | `sudo tail -f /var/log/nginx/error.log` |

## When something doesn't work

| You see | Check |
|---|---|
| **502 Bad Gateway** | The backend isn't running: `sudo journalctl -u facility-booking -n 50`. |
| **"Welcome to nginx"** or another site | `server_name` isn't the address you typed, or the site isn't enabled (step 7). |
| **404 when reloading a page** | The site file is missing the `try_files $uri /index.html;` line. |
| **403 Forbidden** | `/var/www/facility-booking` is empty or unreadable: repeat step 6. |
| "Could not reach the server" on the sign-in page | The frontend was built with `VITE_BACKEND_URL` set. Build again as in step 6. |
| `Authentication failed` in the backend log | The password in `MONGODB_URI`, or `authSource=facility_booking` is missing. |
| `EADDRINUSE` in the backend log | Another program uses port 8080. Change `PORT` in `.env` and both `proxy_pass` lines in the Nginx site. |
| Links in emails open the wrong address | `CORS_ORIGINS` isn't the public address, or the backend wasn't restarted. |
| Works on the server, not from other computers | The firewall (step 8), or the name isn't known there (step 7). |

More messages are explained in [TROUBLESHOOTING.md](TROUBLESHOOTING.md).
