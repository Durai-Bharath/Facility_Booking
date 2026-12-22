const BookingHistory = require('../models/BookingHistory');
const time = require('../lib/campusTime');

/** Logs that `user` ({ id, userId }) booked (free: false) or released (free: true) a facility for one period. */
function recordHistory(user, { date, periodNo, name, type, free }) {
  return BookingHistory.create({
    userId: user.id,
    userIdText: user.userId,
    periodId: `${periodNo}-${time.dayOfWeek(date)}`,
    usageDate: time.toStoredDate(date),
    facility: { name, type, free },
  });
}

module.exports = { recordHistory };
