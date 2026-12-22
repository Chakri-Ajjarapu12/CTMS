/**
 * Minimal structured logger for backend lifecycle and request diagnostics.
 * Automatically redacts sensitive secrets, tokens, passwords, and connection URIs.
 */
const SENSITIVE_KEY_PATTERN =
  /password|passwd|secret|token|authorization|cookie|private_key|api_key|fcm_server_key|smtp_pass|database_url/i;

function sanitizeString(str) {
  return String(str)
    .replace(/(Bearer\s+)[A-Za-z0-9\-_=]+\.[A-Za-z0-9\-_=]+\.?[A-Za-z0-9\-_=]*/gi, '$1[REDACTED]')
    .replace(/(postgres(?:ql)?:\/\/[^:\s]+:)[^@\s]+(@)/gi, '$1[REDACTED]$2')
    .replace(/([?&]token=)[^&\s]+/gi, '$1[REDACTED]');
}

function redactValue(value, depth = 0) {
  if (depth > 6) return '[MAX_DEPTH]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return sanitizeString(value);
  if (Array.isArray(value)) return value.map((item) => redactValue(item, depth + 1));
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactValue(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}

function formatMessage(level, message, meta) {
  const timestamp = new Date().toISOString();
  const base = `[${timestamp}] [${level}] ${sanitizeString(message)}`;
  if (meta !== undefined) {
    const safeMeta = redactValue(meta);
    return `${base} ${typeof safeMeta === 'string' ? safeMeta : JSON.stringify(safeMeta)}`;
  }
  return base;
}

const logger = {
  info(message, meta) {
    console.log(formatMessage('INFO', message, meta));
  },
  warn(message, meta) {
    console.warn(formatMessage('WARN', message, meta));
  },
  error(message, meta) {
    console.error(formatMessage('ERROR', message, meta));
  },
  redactValue,
};

module.exports = logger;
