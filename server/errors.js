import { randomUUID } from 'node:crypto';

const defaults = {
  400: ['VALIDATION_FAILED', 'Fix the highlighted fields and submit again.'],
  401: ['UNAUTHENTICATED', 'Log in to continue.'],
  403: ['PERMISSION_DENIED', 'Use an account with access, or ask the owner or an administrator.'],
  404: ['NOT_FOUND', 'Go back to the list.'],
  409: ['CONFLICT', 'Refresh the page to see the current state.'],
  413: ['TOO_LARGE', 'Use a smaller file or request.'],
  429: ['RATE_LIMITED', 'Wait and try again.'],
  500: ['SERVER_ERROR', 'Try again. If it continues, share the request id.'],
};
export function sessionErrorOptions(req, role) {
  const name = { company: 'osf_session', student: 'osf_student_session', admin: 'osf_admin_session', support: 'osf_support_session' }[role];
  const present = (req.headers.cookie || '').split(';').some(part => part.trim().startsWith(`${name}=`));
  return present
    ? { code: 'SESSION_EXPIRED', next: 'Log in again. Your unsaved work can be restored.' }
    : { code: 'UNAUTHENTICATED', next: 'Log in to continue.' };
}

// Cover legacy direct JSON responses as well as errors forwarded to the final handler.
export function errorResponses(req, res, next) {
  const json = res.json;
  res.json = function (body) {
    if (this.statusCode >= 400 && body && typeof body.error === 'string') {
      const status = this.statusCode;
      const [code, guidance] = defaults[status] || (status >= 500 ? defaults[500] : ['REQUEST_FAILED', 'Review the request and try again.']);
      body = { ...body, code: body.code || code, next: body.next || guidance };
      if (status === 400) body.fields ||= { _form: body.error };
      else delete body.fields;
      if (status === 429) {
        const supplied = Number(this.getHeader('Retry-After'));
        const reset = req.rateLimit?.resetTime;
        const seconds = Math.max(1, Math.ceil(supplied || (reset ? (reset - Date.now()) / 1000 : 60)));
        this.setHeader('Retry-After', String(seconds));
        body.retryAfterSeconds = seconds;
      } else delete body.retryAfterSeconds;
      if (status >= 500) {
        body.requestId = randomUUID();
        console.error(`OSF API request failed requestId=${body.requestId} (${req.osfErrorKind || 'Error'}).`);
      } else delete body.requestId;
    }
    return json.call(this, body);
  };
  next();
}
