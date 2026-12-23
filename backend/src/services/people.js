/** The names people are shown by. */
const User = require('../models/User');

/** A user's name; their user ID for older accounts without one. */
const displayName = (user) => user?.name || user?.userId || '';

/** A function from user ID to display name for these users; an unknown (deleted) ID is shown as it is. */
async function namesOf(userIds) {
  const users = await User.find({ userId: { $in: [...new Set(userIds)] } }).select('userId name').lean();
  const names = new Map(users.map((u) => [u.userId, displayName(u)]));
  return (userId) => names.get(userId) || userId;
}

module.exports = { displayName, namesOf };
