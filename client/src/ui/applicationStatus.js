// Mirror of server/applicationStatus.js (equality checked by server/test/application-status.test.js).
export const APPLICATION_STATUSES = Object.freeze([
  'PENDING', 'ACCEPTED', 'REJECTED', 'IN_PROGRESS', 'SUBMITTED', 'WITHDRAWN', 'EXPIRED',
  'UNDER_REVIEW', 'CROSS_QUESTIONING', 'SHORTLISTED', 'NOT_SHORTLISTED',
  'PENDING_COMPANY_EVALUATION', 'UNDER_COMPANY_REVIEW', 'FURTHER_DISCUSSION_REQUIRED', 'SELECTED', 'NOT_SELECTED',
]);
