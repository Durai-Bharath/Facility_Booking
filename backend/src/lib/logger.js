/**
 * Minimal levelled logger. Never pass secrets (passwords, tokens, connection strings) to it.
 * The level is set once at startup from config (LOG_LEVEL).
 */
const LEVELS = { silent: 0, error: 1, warn: 2, info: 3, debug: 4 };

let threshold = LEVELS.info;

function setLevel(level) {
  threshold = LEVELS[level] ?? LEVELS.info;
}

function write(level, consoleMethod, message, meta) {
  if (LEVELS[level] > threshold) return;
  const line = `${new Date().toISOString()} ${level.toUpperCase()} ${message}`;
  if (meta === undefined) consoleMethod(line);
  else consoleMethod(line, meta);
}

const logger = {
  setLevel,
  error: (message, meta) => write('error', console.error, message, meta),
  warn: (message, meta) => write('warn', console.warn, message, meta),
  info: (message, meta) => write('info', console.log, message, meta),
  debug: (message, meta) => write('debug', console.log, message, meta),
};

module.exports = logger;
