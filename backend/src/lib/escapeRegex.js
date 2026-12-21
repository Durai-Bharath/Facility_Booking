/** Escape a user-supplied string so it matches literally inside a RegExp / MongoDB $regex. */
function escapeRegex(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports = { escapeRegex };
