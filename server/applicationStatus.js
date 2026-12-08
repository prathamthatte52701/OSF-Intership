// Single application status vocabulary. client/src/ui/applicationStatus.js mirrors this list (checked by test).
export const APPLICATION_STATUSES = Object.freeze(['PENDING', 'ACCEPTED', 'REJECTED', 'IN_PROGRESS', 'SUBMITTED', 'WITHDRAWN', 'EXPIRED']);
// Retired spellings and the status each one now means. Only the migration script reads this.
export const LEGACY_APPLICATION_STATUSES = Object.freeze({ APPLIED: 'PENDING' });
