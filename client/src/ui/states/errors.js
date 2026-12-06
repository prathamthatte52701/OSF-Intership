// One mapper: API error (or network failure) to a UI state. Codes come from server/errors.js; status is the fallback.
const COPY = {
  validation: [
    'Check the highlighted fields',
    'Some details need fixing before this can be saved.',
  ],
  session: [
    'Sign in to continue',
    'Your session ended. Sign in again and this page picks up where it left off.',
  ],
  permission: [
    'We could not open this',
    'It may not exist, or your account may not have access to it.',
  ],
  notapproved: [
    'Your company is not approved yet',
    'Challenges and applicants open after approval.',
  ],
  origin: [
    'This page needs a refresh',
    'The page was opened in a way we could not verify. This is not your fault.',
  ],
  suspended: [
    'This account is suspended',
    'Existing work is preserved. Contact an administrator to ask about reinstatement.',
  ],
  notfound: [
    'We could not open this',
    'It may not exist, or your account may not have access to it.',
  ],
  conflict: [
    'This changed while you were working',
    'Refresh to see the current version, then try again.',
  ],
  toolarge: ['That is too large', 'Use a smaller file or shorter text.'],
  ratelimited: ['Too many requests', 'Please wait a moment before trying again.'],
  offline: ['You are offline', 'Changes are paused until the connection returns.'],
  network: ['We could not reach the server', 'Check your connection. Nothing you entered is lost.'],
  timeout: ['This is taking too long', 'The server did not answer in time.'],
  server: [
    'We could not load this',
    'Something went wrong on our side. Nothing you entered is lost.',
  ],
  unusable: [
    'This section returned something we cannot show',
    'The response was not in the expected form.',
  ],
};
const BY_CODE = {
  VALIDATION_FAILED: 'validation',
  UNAUTHENTICATED: 'session',
  SESSION_EXPIRED: 'session',
  PERMISSION_DENIED: 'permission',
  COMPANY_NOT_APPROVED: 'notapproved',
  ORIGIN_NOT_ALLOWED: 'origin',
  NOT_FOUND: 'notfound',
  CONFLICT: 'conflict',
  TOO_LARGE: 'toolarge',
  RATE_LIMITED: 'ratelimited',
  SERVER_ERROR: 'server',
  OFFLINE: 'offline',
  NETWORK: 'network',
  TIMEOUT: 'timeout',
};
const BY_STATUS = {
  400: 'validation',
  401: 'session',
  403: 'permission',
  404: 'notfound',
  409: 'conflict',
  413: 'toolarge',
  429: 'ratelimited',
};

export function toStateError(error) {
  const status = error?.status || 0;
  let kind = BY_CODE[error?.code] || BY_STATUS[status] || (status >= 500 ? 'server' : 'unusable');
  if (kind === 'permission' && /suspend/i.test(error?.message || '')) kind = 'suspended';
  const [title, body] = COPY[kind];
  return {
    kind,
    title,
    body,
    // The server's own sentence is kept when it is plain language; never a status code or "undefined".
    detail:
      error?.message && !/undefined|\bstack\b|^\d{3}$/.test(error.message) ? error.message : '',
    next: error?.next || '',
    requestId: error?.requestId || '',
    retryAfter: error?.retryAfterSeconds || error?.retryAfter || 0,
    fields: kind === 'validation' || kind === 'toolarge' ? error?.fields || null : null,
    level: ['suspended'].includes(kind)
      ? 'critical'
      : ['notapproved', 'origin', 'conflict', 'offline', 'ratelimited', 'timeout'].includes(kind)
        ? 'warning'
        : kind === 'server' || kind === 'network'
          ? 'high'
          : 'info',
  };
}
export const isAuthState = (kind) => kind === 'session';
export const isAccessState = (kind) =>
  ['permission', 'notfound', 'notapproved', 'origin', 'suspended'].includes(kind);
