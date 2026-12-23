/**
 * Who is told about what (docs/NOTIFICATIONS.md). One method per event; routes call them after the
 * action succeeded, through app.locals.notify. Each resolves to whether anyone is being emailed. They
 * never throw: a notification problem is logged, and the action it is about still counts.
 *
 * Every recipient gets a separate message, so nobody sees another person's address. Nobody is told
 * about something they did themselves, except for confirmations and security notices.
 */
const FacilityRequest = require('../models/FacilityRequest');
const Reservation = require('../models/Reservation');
const User = require('../models/User');
const logger = require('../lib/logger');
const { createMailer } = require('../lib/mailer');
const { buildReceiptPdf } = require('../lib/receiptPdf');
const { todayStr } = require('../lib/campusTime');
const { ROLES } = require('../constants/roles');
const { displayName, namesOf } = require('../services/people');
const { describeEntries } = require('../services/timetable');
const { templates, render, formatDate, formatPeriod } = require('./templates');

const ROLE_LABELS = { [ROLES.ADMIN]: 'Admin', [ROLES.CSEA]: 'CSEA', [ROLES.FACULTY]: 'Faculty', [ROLES.STUDENT_REP]: 'Student Rep' };

function createNotifier(config, { mailer = createMailer(config.mail) } = {}) {
  const [appUrl] = config.corsOrigins;

  const usersMatching = (filter) => User.find(filter).select('userId name email role').lean();

  function sendTo(users, content, { url = appUrl, ...extra } = {}) {
    const message = render(content, url);
    return users.map((user) => mailer.send({ to: user.email, ...message, ...extra })).some(Boolean);
  }
  const sendToUser = async (userId, content, extra) => sendTo(await usersMatching({ userId }), content, extra);

  /** Wraps an event: does nothing while email is off, and turns any failure into a log line. */
  const event = (name, handler) => async (...args) => {
    if (!mailer.enabled) return false;
    try {
      return await handler(...args);
    } catch (err) {
      logger.error(`Notification ${name} failed`, err);
      return false;
    }
  };

  /** The class's faculty member and reps, without the person who acted. */
  const classMembers = (cls, actorId) => usersMatching({
    $or: [{ userId: cls.facultyId }, { classKey: cls.classKey }],
    userId: { $ne: actorId },
  });

  /** A request with the names of its course, faculty member and class. */
  const described = async (request) => (await describeEntries([request]))[0];

  const events = {
    // ── Events and requests ──
    /** A request waits for a decision → every admin. */
    async requestSent(request) {
      const [requester] = await usersMatching({ userId: request.userId });
      const label = [displayName(requester), requester?.name && `(${request.userId})`].filter(Boolean).join(' ') || request.userId;
      return sendTo(await usersMatching({ role: ROLES.ADMIN }), templates.requestSent(await described(request), label));
    },
    /** Booked directly by faculty or an admin, or accepted by an admin → the booker; events with the receipt. */
    async requestAccepted(request) {
      if (request.purpose === 'class') return sendToUser(request.userId, templates.classRequestAccepted(await described(request)));
      const bookedBy = (await namesOf([request.userId]))(request.userId);
      const attachments = [{ filename: 'BookingReceipt.pdf', content: await buildReceiptPdf(request, bookedBy), contentType: 'application/pdf' }];
      return sendToUser(request.userId, templates.eventConfirmed(request), { attachments });
    },
    requestRejected: async (request) => sendToUser(request.userId, templates.requestRejected(await described(request))),
    /** Pending requests rejected because their facility was booked → each requester. */
    async requestsOverridden(requests) {
      const sent = await Promise.all(requests.map(async (r) => sendToUser(r.userId, templates.requestOverridden(await described(r)))));
      return sent.some(Boolean);
    },
    requestWithdrawn: async (request) => sendToUser(request.userId, templates.requestWithdrawn(await described(request))),

    // ── Classes and bookings ──
    /** Someone else cancelled a booking → the person who made it. */
    async bookingFreed(booking, actor, reason) {
      const [by] = await usersMatching({ userId: actor.userId });
      return sendToUser(booking.bookedBy, templates.bookingFreed(booking, displayName(by), reason));
    },
    /** A class was freed for one date, or restored → its faculty member and reps. */
    async classFreed(cls, actor, reason) {
      const [by] = await usersMatching({ userId: actor.userId });
      return sendTo(await classMembers(cls, actor.userId), templates.classFreed(cls, displayName(by), reason));
    },
    async classRestored(cls, actor) {
      const [by] = await usersMatching({ userId: actor.userId });
      return sendTo(await classMembers(cls, actor.userId), templates.classRestored(cls, displayName(by)));
    },
    /** Dates became holidays → everyone with a booking, event or pending request on one of them. */
    async holidaysAdded(dates, label) {
      const upcoming = dates.filter((d) => d >= todayStr());
      const [bookings, requests] = await Promise.all([
        Reservation.find({ date: { $in: upcoming } }).sort({ periodNo: 1 }).lean(),
        // Accepted class requests are among the bookings.
        FacilityRequest.find({ date: { $in: upcoming }, $or: [{ status: 'pending' }, { status: 'accepted', purpose: 'event' }] }).select('-pdf').lean(),
      ]);
      const byPersonAndDate = new Map();
      const add = (userId, date, item) => {
        const key = JSON.stringify([userId, date]);
        byPersonAndDate.set(key, [...(byPersonAndDate.get(key) || []), item]);
      };
      bookings.forEach((b) => add(b.bookedBy, b.date, [b.facilityName, `Period ${formatPeriod(b.periodNo)}`]));
      requests.forEach((r) => add(r.userId, r.date, [r.facilityName, `${r.startTime}–${r.endTime}, ${r.eventName || r.courseCode}`]));
      const sent = await Promise.all([...byPersonAndDate].map(([key, items]) => {
        const [userId, date] = JSON.parse(key);
        return sendToUser(userId, templates.holidayOnBooking(date, label, items));
      }));
      return sent.some(Boolean);
    },

    /** A facility closes for maintenance → everyone with a booking, event, open request or class there, one message each. */
    async maintenanceAdded(facilityName, closure, { bookings, requests, classes }) {
      const itemsOf = new Map();
      const add = (userId, item) => itemsOf.set(userId, [...(itemsOf.get(userId) || []), item]);
      bookings.forEach((b) => add(b.bookedBy, [formatDate(b.date), `Period ${formatPeriod(b.periodNo)}`]));
      requests.forEach((r) => add(r.userId, [formatDate(r.date), `${r.startTime}–${r.endTime}, ${r.eventName || r.courseCode}`]));
      for (const c of classes) {
        const item = [`${c.courseCode}, period ${formatPeriod(c.periodNo)}`, c.dates.map(formatDate).join('; ')];
        for (const member of await classMembers(c, null)) add(member.userId, item);
      }
      const sent = await Promise.all([...itemsOf].map(([userId, items]) => sendToUser(userId, templates.maintenance(facilityName, closure, items))));
      return sent.some(Boolean);
    },

    // ── Accounts ── (never a password: email is not a safe place for one)
    async accountCreated(userId) {
      const users = await usersMatching({ userId });
      return users.length > 0 && sendTo(users, templates.accountCreated(users[0], ROLE_LABELS[users[0].role]));
    },
    /** The token goes after '#', which browsers never send to a server, so it stays out of access logs. */
    resetLink: (user, token, minutes) => sendTo([user], templates.resetLink(user, minutes), { url: `${appUrl}/reset-password#token=${token}` }),
    passwordChanged: (userId) => sendToUser(userId, templates.passwordChanged({ userId })),
    passwordReset: (userId) => sendToUser(userId, templates.passwordReset({ userId })),
  };

  return {
    ...Object.fromEntries(Object.entries(events).map(([name, handler]) => [name, event(name, handler)])),
    /** Whether emails can be sent at the moment. */
    get enabled() {
      return mailer.enabled;
    },
    /** Checks the mailbox sign-in at startup. */
    check: () => mailer.check(),
  };
}

module.exports = { createNotifier };
