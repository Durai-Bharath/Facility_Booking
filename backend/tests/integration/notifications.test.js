/** Who is emailed about what (docs/NOTIFICATIONS.md). The mail server is replaced; nothing is sent. */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { startTestDatabase, clearDatabase, buildTestApp, makeTestConfig, createCampus, createUser, cjsRequire, freezeTime, unfreezeTime } from '../helpers/testApp.js';

const { createMailer, isDeliverable } = cjsRequire('../../src/lib/mailer');
const { createNotifier } = cjsRequire('../../src/notifications');
const { templates, render } = cjsRequire('../../src/notifications/templates');
const logger = cjsRequire('../../src/lib/logger');
const User = cjsRequire('../../src/models/User');

const WED = '2026-12-23';
const MAIL = { MAIL_USER: 'sender@campus.edu', MAIL_PASS: 'app-password' };
const PDF = Buffer.from('%PDF-1.4\n%EOF\n');

let stopDatabase;
let app;
let campus;
let sendMail;
let mailer;

beforeAll(async () => { stopDatabase = await startTestDatabase(); });
afterAll(async () => { unfreezeTime(); await stopDatabase?.(); });
beforeEach(async () => {
  freezeTime('2026-12-21T08:00:00+05:30');
  await clearDatabase();
  app = buildTestApp();
  campus = await createCampus(app, request);
  for (const { userId } of await User.find()) await User.updateOne({ userId }, { email: `${userId}@campus.edu` });
  const config = makeTestConfig(MAIL);
  sendMail = vi.fn().mockResolvedValue({});
  mailer = createMailer(config.mail, { transport: { sendMail }, retryDelayMs: 0 });
  app.locals.notify = createNotifier(config, { mailer });
});

const call = (userId, method, path, body) => {
  const req = request(app)[method](`/api${path}`).set(campus.as(userId));
  return body ? req.send(body) : req;
};
/** Everything sent since the last call, as "recipient: subject". */
async function sent() {
  await mailer.idle();
  const list = sendMail.mock.calls.map(([m]) => m);
  sendMail.mockClear();
  return Object.assign(list.map((m) => `${m.to.split('@')[0]}: ${m.subject.split(':')[0]}`).sort(), { messages: list });
}
const hall = (userId, fields = {}, auth = campus.as(userId)) => {
  const req = request(app).post('/api/event-bookings').set(auth)
    .field({ facilityName: 'H1', date: WED, startTime: '10:00', endTime: '11:00', eventName: 'Talk', ...fields });
  return req.attach('pdf', PDF, { filename: 'a.pdf', contentType: 'application/pdf' }).expect(201);
};
const pendingId = async (eventName) => (await call('admin1', 'get', '/requests')).body.find((r) => r.eventName === eventName)._id;
const decide = async (eventName, status) => call('admin1', 'post', `/requests/${await pendingId(eventName)}/status`, { status }).expect(200);
const addClass = async () => (await call('repP1', 'post', '/timetable/entries', {
  semesterId: campus.semester._id, day: 3, periodNo: 4, courseCode: 'CS101', facultyId: 'fac1', facilityName: 'R1',
}).expect(201)).body.entry._id;

describe('events', () => {
  it('a request goes to the admins; the decision goes to the requester', async () => {
    await hall('csea1');
    const asked = await sent();
    expect(asked).toEqual(expect.arrayContaining(['admin1: Request waiting']));
    expect(asked).toHaveLength(1);
    expect(asked.messages[0].text).toMatch(/Requested by: csea1/);
    await decide('Talk', 'accepted');
    const accepted = await sent();
    expect([...accepted]).toEqual(['csea1: Booking confirmed']);
    expect(accepted.messages[0].attachments[0].content.subarray(0, 4).toString()).toBe('%PDF');

    await hall('csea1', { startTime: '12:00', endTime: '13:00', eventName: 'Quiz' });
    await sent();
    await decide('Quiz', 'rejected');
    expect([...(await sent())]).toEqual(['csea1: Request rejected']);
  });

  it('a faculty booking confirms to them and tells everyone it displaced', async () => {
    await hall('csea1');
    await createUser({ userId: 'csea2', role: 'csea', email: 'csea2@campus.edu' });
    const { token } = (await request(app).post('/api/login').send({ userId: 'csea2', password: 'Passw0rd!' })).body;
    await hall('csea2', { startTime: '10:30', endTime: '11:30', eventName: 'Quiz' }, { Authorization: `Bearer ${token}` });
    await sent();
    await hall('fac1', { eventName: 'Lecture' });
    const result = await sent();
    expect([...result]).toEqual(['csea1: Request rejected', 'csea2: Request rejected', 'fac1: Booking confirmed']);
    expect(result.messages.find((m) => m.to.startsWith('csea1')).text).toMatch(/booked by someone else/);

    await decide('Lecture', 'withdrawn');
    expect([...(await sent())]).toEqual(['fac1: Booking cancelled']);
  });
});

describe('class requests', () => {
  it('go to the admins with the class; accepting tells the rep, and a direct booking overrides a pending one', async () => {
    const ask = (periodNo) => call('repP1', 'post', '/class-requests', { date: WED, periodNo, courseCode: 'CS101', facultyId: 'fac1', facilityName: 'H1' }).expect(201);
    const { id } = (await ask(1)).body;
    const asked = await sent();
    expect([...asked]).toEqual(['admin1: Request waiting']);
    expect(asked.messages[0].text).toMatch(/Course: CS101 DBMS\nClass: BE CSE · Year 2 · Batch P\nFaculty: Dr. John Doe\nFacility: H1/);
    await call('admin1', 'post', `/requests/${id}/status`, { status: 'accepted' }).expect(200);
    expect([...(await sent())]).toEqual(['repP1: Request accepted']);
    await ask(2);
    await sent();
    await call('fac2', 'post', '/bookings', { date: WED, periodNo: 2, facilityName: 'H1' }).expect(201);
    expect([...(await sent())]).toEqual(['repP1: Request rejected']);
  });
});

describe('classes and bookings', () => {
  it('freeing or restoring a class tells its faculty member and reps, not the person who did it', async () => {
    const id = await addClass();
    expect([...(await sent())]).toEqual([]);
    await call('fac1', 'post', `/timetable/entries/${id}/free`, { date: WED }).expect(200);
    const freed = await sent();
    expect([...freed]).toEqual(['repP1: Class freed', 'repP2: Class freed']);
    expect(freed.messages[0].text).toContain('Dr. John Doe freed this class');
    expect(freed.messages[0].text).toContain('Course: CS101 DBMS');
    expect(freed.messages[0].text).toContain('Period: 4 (11:25–12:15)');
    await call('repP1', 'post', `/timetable/entries/${id}/restore`, { date: WED }).expect(200);
    expect([...(await sent())]).toEqual(['fac1: Class is back on', 'repP2: Class is back on']);
  });

  it('a booking freed by the admin tells the booker; one freed by the booker tells nobody', async () => {
    const book = async () => (await call('fac2', 'post', '/bookings', { date: WED, periodNo: 1, facilityName: 'R1' }).expect(201)).body.id;
    await call('fac2', 'delete', `/bookings/${await book()}`).expect(200);
    expect([...(await sent())]).toEqual([]);
    await call('admin1', 'delete', `/bookings/${await book()}`).expect(200);
    expect([...(await sent())]).toEqual(['fac2: Booking cancelled']);
  });

  it('a holiday tells the people with bookings that day, one message each', async () => {
    for (const periodNo of [1, 2]) await call('fac2', 'post', '/bookings', { date: WED, periodNo, facilityName: 'R1' }).expect(201);
    await hall('fac1');
    await sent();
    await call('admin1', 'post', '/admin/holidays', { dates: [WED, '2026-12-24'], label: 'Founders Day' }).expect(200);
    const result = await sent();
    expect(result).toHaveLength(2);
    const csea = result.messages.find((m) => m.to.startsWith('fac2'));
    expect(csea.subject).toMatch(/^Holiday on Wed, 23 Dec/);
    expect(csea.text).toMatch(/Founders Day[\s\S]*Period 1[\s\S]*Period 2[\s\S]*not been cancelled/);
  });
});

describe('reasons', () => {
  it('are in the email about a rejected request, a cancelled event, a freed booking and a freed class', async () => {
    const texts = async () => (await sent()).messages.map((m) => m.text);
    await hall('csea1');
    await sent();
    await call('admin1', 'post', `/requests/${await pendingId('Talk')}/status`, { status: 'rejected', reason: 'Exam week' }).expect(200);
    expect(await texts()).toEqual([expect.stringMatching(/rejected[\s\S]*Reason: Exam week/)]);

    await hall('fac1', { eventName: 'Lecture' });
    await sent();
    await call('admin1', 'post', `/requests/${await pendingId('Lecture')}/status`, { status: 'withdrawn', reason: 'Power cut' }).expect(200);
    expect(await texts()).toEqual([expect.stringMatching(/withdrew[\s\S]*Reason: Power cut/)]);

    const { id } = (await call('fac2', 'post', '/bookings', { date: WED, periodNo: 1, facilityName: 'R1' }).expect(201)).body;
    await call('admin1', 'delete', `/bookings/${id}`, { reason: 'Needed for exams' }).expect(200);
    expect(await texts()).toEqual([expect.stringContaining('Reason: Needed for exams')]);

    await call('admin1', 'post', `/timetable/entries/${await addClass()}/free`, { date: WED, reason: 'Sports day' }).expect(200);
    expect(await texts()).toEqual(Array(3).fill(expect.stringContaining('Reason: Sports day')));
  });
});

describe('maintenance', () => {
  it('tells everyone with something planned there, one message each', async () => {
    await addClass(); // R1, Wednesdays, period 4: fac1, repP1 and repP2
    for (const periodNo of [1, 2]) await call('fac2', 'post', '/bookings', { date: WED, periodNo, facilityName: 'R1' }).expect(201);
    await hall('csea1', { facilityName: 'R1', startTime: '13:00', endTime: '14:00' });
    await sent();
    const { _id } = (await call('admin1', 'get', '/facilities')).body.find((f) => f.name === 'R1');
    const res = await call('admin1', 'post', `/facilities/${_id}/maintenance`, { from: WED, to: '2026-12-30', reason: 'AC repair' }).expect(201);
    expect(res.body.emailed).toBe(true);
    const result = await sent();
    expect([...result]).toEqual(['csea1', 'fac1', 'fac2', 'repP1', 'repP2'].map((u) => `${u}: R1 is closed for maintenance`));
    const textTo = (u) => result.messages.find((m) => m.to.startsWith(u)).text;
    expect(textTo('fac2')).toMatch(/AC repair[\s\S]*Period 1[\s\S]*Period 2/);
    expect(textTo('repP1')).toMatch(/CS101, period 4.*Wed, 23 Dec.*Wed, 30 Dec/);
  });
});

describe('accounts', () => {
  it('tells new users and warns about password changes, never with a password', async () => {
    const user = { userId: 'new1', password: 'Secret-9', role: 'csea', name: 'New One', email: 'new1@campus.edu' };
    await call('admin1', 'post', '/register', user).expect(201);
    await call('admin1', 'post', '/register/bulk', { users: [{ ...user, userId: 'new2', email: 'new2@campus.edu' }, { ...user, userId: 'new3', email: 'bad' }] }).expect(200);
    await call('admin1', 'post', '/users/new1/password', { newPassword: 'Secret-10' }).expect(200);
    await call('fac1', 'post', '/account/password', { currentPassword: 'Passw0rd!', newPassword: 'Secret-11' }).expect(200);
    const result = await sent();
    expect([...result]).toEqual(['fac1: Your password was changed', 'new1: Your Facility Booking account', 'new1: Your password was reset', 'new2: Your Facility Booking account']);
    expect(JSON.stringify(result.messages)).not.toMatch(/Secret-|Passw0rd/);
  });
});

describe('forgot password', () => {
  const ask = (userId) => request(app).post('/api/password-reset').send({ userId });
  const confirm = (token, newPassword = 'Brand-new-1') => request(app).post('/api/password-reset/confirm').send({ token, newPassword });
  const login = (password) => request(app).post('/api/login').send({ userId: 'repP1', password });
  /** Asks for a link and returns its token. The answer comes before the email, so wait for that. */
  async function linkFor(userId) {
    await ask(userId).expect(200);
    await vi.waitFor(() => expect(sendMail).toHaveBeenCalled());
    const { messages } = await sent();
    return messages[0].text.match(/http:\/\/localhost:5173\/reset-password#token=([a-f0-9]{64})/)[1];
  }

  it('emails a link that sets a new password once and signs the user out everywhere', async () => {
    const token = await linkFor('repP1');
    expect(JSON.stringify(await User.findOne({ userId: 'repP1' }).lean())).not.toContain(token); // only its hash
    freezeTime('2026-12-21T08:05:00+05:30');
    expect((await confirm(token).expect(200)).body).not.toHaveProperty('token');
    expect([...(await sent())]).toEqual(['repP1: Your password was changed']);
    await login('Passw0rd!').expect(401);
    await login('Brand-new-1').expect(200);
    expect((await call('repP1', 'get', '/courses')).body.code).toBe('PASSWORD_CHANGED');
    expect((await confirm(token, 'Another-1').expect(400)).body.code).toBe('RESET_LINK_INVALID');
  });

  it('answers the same for an unknown user ID, and sends nothing', async () => {
    const known = await ask('repP1').expect(200);
    await vi.waitFor(() => expect(sendMail).toHaveBeenCalledTimes(1));
    const unknown = await ask('nobody').expect(200);
    expect(unknown.body).toEqual(known.body);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(sendMail).toHaveBeenCalledTimes(1);
  });

  it('expires after 30 minutes; only the first of two simultaneous uses works', async () => {
    const token = await linkFor('repP1');
    freezeTime('2026-12-21T08:29:00+05:30');
    const results = await Promise.all([confirm(token, 'One-1111'), confirm(token, 'Two-2222')]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
    await sent();
    const late = await linkFor('repP1');
    freezeTime('2026-12-21T09:00:00+05:30');
    expect((await confirm(late)).status).toBe(400);
  });

  it('a new link replaces the old one, but not within two minutes', async () => {
    const first = await linkFor('repP1');
    await ask('repP1').expect(200);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(sendMail).not.toHaveBeenCalled();
    freezeTime('2026-12-21T08:03:00+05:30');
    const second = await linkFor('repP1');
    expect((await confirm(first)).status).toBe(400);
    await confirm(second).expect(200);
  });

  it('an admin reset or a new email address cancels an outstanding link', async () => {
    const one = await linkFor('repP1');
    await call('admin1', 'post', '/users/repP1/password', { newPassword: 'Admin-set-1' }).expect(200);
    expect((await confirm(one)).status).toBe(400);
    await sent();
    const two = await linkFor('repP2');
    await call('admin1', 'put', '/users/repP2', { email: 'other@campus.edu' }).expect(200);
    expect((await confirm(two)).status).toBe(400);
  });

  it('checks its input, limits requests, and says so when email is off', async () => {
    await ask({ $ne: null }).expect(400);
    await confirm('abc').expect(400);
    await confirm('a'.repeat(64), '').expect(400);
    for (let i = 0; i < 5; i += 1) await ask('csea1').expect(200);
    await ask('csea1').expect(429);
    const off = await request(buildTestApp()).post('/api/password-reset').send({ userId: 'repP1' }).expect(503);
    expect(off.body).toMatchObject({ code: 'EMAIL_OFF', error: expect.stringMatching(/administrator/) });
  });
});

describe('sending', () => {
  it('a refused sign-in is reported once, never retried, and never fails the action', async () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    sendMail.mockRejectedValue(Object.assign(new Error('535'), { code: 'EAUTH', responseCode: 535 }));
    await hall('csea1');
    await mailer.idle();
    await hall('csea1', { eventName: 'Two', startTime: '14:00', endTime: '15:00' });
    await mailer.idle();
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(mailer.enabled).toBe(false);
    expect(warn.mock.calls[0][0]).toMatch(/App Password/);
    expect(warn.mock.calls[0][0]).not.toContain(MAIL.MAIL_PASS);
    warn.mockRestore();
  });

  it('tries again after a dropped connection', async () => {
    sendMail.mockRejectedValueOnce(Object.assign(new Error('reset'), { code: 'ECONNECTION' }));
    await hall('csea1');
    await mailer.idle();
    expect(sendMail).toHaveBeenCalledTimes(2);
  });

  it('sends one message per person, so addresses are never shared', async () => {
    await createUser({ userId: 'admin2', role: 'admin', email: 'admin2@campus.edu' });
    await hall('csea1');
    const { messages } = await sent();
    expect(messages.map((m) => m.to).sort()).toEqual(['admin1@campus.edu', 'admin2@campus.edu']);
    expect(messages.every((m) => !m.cc && !m.bcc)).toBe(true);
  });

  it('skips addresses reserved for examples, and everything while mail is off', async () => {
    expect(['a@example.com', 'a@x.example.org', 'a@example.test', 'a@campus.test', ''].map(isDeliverable)).toEqual([false, false, false, false, false]);
    expect(['a@ceg.ac.in', 'a@gmail.com', 'a@latest.com', 'a@myexample.com'].map(isDeliverable)).toEqual([true, true, true, true]);
    const off = createMailer({ enabled: false });
    expect(off.send({ to: 'a@campus.edu', subject: 's' })).toBe(false);
  });

  it('escapes what people typed in the HTML body', () => {
    const { html, text } = render(templates.requestRejected({ purpose: 'event', eventName: '<img src=x onerror=1>', facilityName: 'H1', date: WED, startTime: '10:00', endTime: '11:00' }), 'https://app.example');
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
    expect(text).toContain('<img src=x onerror=1>');
  });
});
