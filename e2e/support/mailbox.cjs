/**
 * The E2E mailbox: the backend's messages are appended to a file, one JSON object per line, instead of
 * being sent. Test users have @example.test addresses, which the app skips; give a user another
 * address to receive mail.
 */
const fs = require('fs')
const os = require('os')
const path = require('path')

const file = () => path.join(os.tmpdir(), `facility-booking-e2e-mail-${process.env.E2E_BACKEND_PORT || '8199'}.jsonl`)

/** Replaces nodemailer's transport in the backend process, and starts with an empty mailbox. */
function captureMail(nodemailer) {
  fs.writeFileSync(file(), '')
  nodemailer.createTransport = () => ({
    verify: async () => true,
    sendMail: async ({ to, subject, text }) => fs.appendFileSync(file(), `${JSON.stringify({ to, subject, text })}\n`),
  })
}

/** Messages sent to an address so far, oldest first. */
function mailTo(address) {
  return fs.readFileSync(file(), 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)).filter(m => m.to === address)
}

module.exports = { captureMail, mailTo }
