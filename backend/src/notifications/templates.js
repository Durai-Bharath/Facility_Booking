/**
 * The wording of every notification. Each template returns { subject, intro, details, outro }:
 * details are label/value pairs. render() turns that into a plain-text and an HTML body.
 */
const { PERIOD_TIMES } = require('../constants/periods');

const dateFormatter = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
const formatDate = (date) => dateFormatter.format(new Date(`${date}T00:00:00Z`));
const formatPeriod = (periodNo) => `${periodNo} (${PERIOD_TIMES[periodNo - 1].startTime}–${PERIOD_TIMES[periodNo - 1].endTime})`;

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const whenOf = (r) => (r.weekly ? `every ${WEEKDAYS[r.day]}` : formatDate(r.date));
const requestDetails = (r) => [
  ...(r.purpose === 'class' ? [['Course', [r.courseCode, r.courseName].filter(Boolean).join(' ')], ['Class', r.classLabel], ['Faculty', r.facultyName]] : [['Event', r.eventName]]),
  ['Facility', r.movesFrom ? `${r.facilityName} (instead of ${r.movesFrom})` : r.facilityName],
  ['Date', whenOf(r)],
  ...(r.purpose === 'class' ? [['Period', formatPeriod(r.periodNo)]] : [['Time', `${r.startTime}–${r.endTime}`]]),
];
const slotDetails = ({ facilityName, date, periodNo }) => [
  ['Facility', facilityName],
  ['Date', formatDate(date)],
  ['Period', formatPeriod(periodNo)],
];
const classDetails = (cls) => [['Course', [cls.courseCode, cls.courseName].filter(Boolean).join(' ')], ['Class', cls.classLabel], ...slotDetails(cls)];
const because = (reason) => (reason ? [['Reason', reason]] : []);
const onDate = (r) => `${r.facilityName}, ${whenOf(r)}`;

const templates = {
  requestSent: (request, requester) => ({
    subject: `Request waiting: ${onDate(request)}`,
    intro: 'A new facility request is waiting for your decision.',
    details: [['Requested by', requester], ...requestDetails(request)],
    outro: request.purpose === 'event' ? 'Open Requests to view the supporting PDF and accept or reject it.' : 'Open Requests to accept or reject it.',
  }),
  eventConfirmed: (request) => ({
    subject: `Booking confirmed: ${onDate(request)}`,
    intro: 'Your event booking is confirmed. The receipt is attached.',
    details: requestDetails(request),
  }),
  classRequestAccepted: (request) => ({
    subject: `Request accepted: ${onDate(request)}`,
    intro: `The administrator accepted your request. ${request.facilityName} is reserved for your class.`,
    details: requestDetails(request),
    outro: 'You see it in your class timetable, where you can also free it.',
  }),
  requestRejected: (request) => ({
    subject: `Request rejected: ${onDate(request)}`,
    intro: 'The administrator rejected your request.',
    details: [...requestDetails(request), ...because(request.decisionReason)],
    outro: 'You can send a request for another time or facility.',
  }),
  requestOverridden: (request) => ({
    subject: `Request rejected: ${onDate(request)}`,
    intro: 'Your request was rejected automatically, because the facility has been booked by someone else for an overlapping time.',
    details: requestDetails(request),
    outro: 'You can send a request for another time or facility.',
  }),
  requestWithdrawn: (request) => ({
    subject: `Booking cancelled: ${onDate(request)}`,
    intro: 'The administrator withdrew your booking or request.',
    details: [...requestDetails(request), ...because(request.decisionReason)],
  }),
  bookingFreed: (booking, by, reason) => ({
    subject: `Booking cancelled: ${booking.facilityName}, ${formatDate(booking.date)}`,
    intro: `${by} cancelled your booking.`,
    details: [...slotDetails(booking), ...because(reason)],
  }),
  classFreed: (cls, by, reason) => ({
    subject: `Class freed: ${cls.courseCode}, ${formatDate(cls.date)}`,
    intro: `${by} freed this class for one date. Its room can now be booked by others.`,
    details: [...classDetails(cls), ...because(reason)],
    outro: 'All other weeks are unchanged. You can restore the class while its room is still free.',
  }),
  classRestored: (cls, by) => ({
    subject: `Class is back on: ${cls.courseCode}, ${formatDate(cls.date)}`,
    intro: `${by} restored this class. It takes place as in the timetable.`,
    details: classDetails(cls),
  }),
  holidayOnBooking: (date, label, items) => ({
    subject: `Holiday on ${formatDate(date)}: check your booking`,
    intro: `${formatDate(date)} was marked as a holiday${label ? ` (${label})` : ''}. You have a booking on that day:`,
    details: items,
    outro: 'The booking has not been cancelled. Free it if you no longer need it.',
  }),
  maintenance: (facilityName, { from, to, reason }, items) => ({
    subject: `${facilityName} is closed for maintenance`,
    intro: `${facilityName} can't be used ${from === to ? `on ${formatDate(from)}` : `from ${formatDate(from)} to ${formatDate(to)}`}: ${reason}. This is planned there for you:`,
    details: items,
    outro: 'Nothing was cancelled automatically. Please book another facility for these dates.',
  }),
  accountCreated: (user, roleLabel) => ({
    subject: 'Your Facility Booking account',
    intro: 'An account was created for you.',
    details: [['User ID', user.userId], ['Role', roleLabel]],
    outro: 'Your administrator will give you your password. Change it under Account after you sign in.',
  }),
  passwordChanged: (user) => ({
    subject: 'Your password was changed',
    intro: `The password of your account ${user.userId} was just changed. Your other sessions were signed out.`,
    details: [],
    outro: 'If this wasn\'t you, tell your administrator at once.',
  }),
  resetLink: (user, minutes) => ({
    subject: 'Reset your password',
    intro: `A new password was requested for your account ${user.userId}. Use the link below to choose one.`,
    details: [],
    outro: `The link works once, for ${minutes} minutes. If you didn't ask for it, ignore this email: your password stays the same.`,
    action: 'Choose a new password',
  }),
  passwordReset: (user) => ({
    subject: 'Your password was reset',
    intro: `The administrator set a new password for your account ${user.userId}. You were signed out everywhere.`,
    details: [],
    outro: 'Ask your administrator for the new password, and change it under Account after you sign in.',
  }),
};

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Subject, plain text and HTML of a template's result. url is the link, labelled by the template's `action`. */
function render({ subject, intro, details, outro, action = 'Open Facility Booking' }, url) {
  const footer = 'This message was sent automatically by Facility Booking.';
  const text = [
    intro,
    details.map(([label, value]) => `${label}: ${value}`).join('\n'),
    outro,
    url && `${action}: ${url}`,
    footer,
  ].filter(Boolean).join('\n\n');
  const rows = details.map(([label, value]) => `<tr><td style="padding:4px 16px 4px 0;color:#475569">${escapeHtml(label)}</td><td style="padding:4px 0;font-weight:600">${escapeHtml(value)}</td></tr>`).join('');
  const html = `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5;color:#0f172a;max-width:560px">
<p>${escapeHtml(intro)}</p>
${rows && `<table style="border-collapse:collapse;font-size:14px">${rows}</table>`}
${outro ? `<p>${escapeHtml(outro)}</p>` : ''}
${url ? `<p><a href="${escapeHtml(url)}" style="color:#7a5c1a">${escapeHtml(action)}</a></p>` : ''}
<p style="font-size:12px;color:#64748b">${footer}</p>
</div>`;
  return { subject, text, html };
}

module.exports = { templates, render, formatDate, formatPeriod };
