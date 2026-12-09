// One severity system for the whole admin portal. Every state shows colour + icon + text.
export const LEVELS = {
  success: { name: 'Success', icon: 'check' },
  info: { name: 'OK', icon: 'info' },
  partial: { name: 'Partial', icon: 'alert' },
  warning: { name: 'Warning', icon: 'triangle' },
  high: { name: 'High', icon: 'octagon' },
  critical: { name: 'Critical', icon: 'shield' },
};

export const STATES = {
  company: {
    PENDING_APPROVAL: ['warning', 'Pending'],
    UNDER_REVIEW: ['info', 'Under review'],
    MORE_INFORMATION_REQUIRED: ['partial', 'More information'],
    APPROVED: ['success', 'Approved'],
    REJECTED: ['high', 'Rejected'],
    SUSPENDED: ['critical', 'Suspended'],
  },
  challenge: {
    PUBLISHED: ['success', 'Published'],
    DRAFT: ['info', 'Not published'],
    PAUSED: ['partial', 'Paused'],
    CLOSED: ['warning', 'Closed'],
    EXPIRED: ['warning', 'Expired'],
    ARCHIVED: ['info', 'Archived'],
    SUSPENDED: ['critical', 'Suspended'],
  },
  student: { ACTIVE: ['success', 'Active'], SUSPENDED: ['critical', 'Suspended'] },
  application: {
    PENDING: ['info', 'Pending'],
    ACCEPTED: ['partial', 'Accepted'],
    IN_PROGRESS: ['info', 'In progress'],
    SUBMITTED: ['success', 'Submitted'],
    WITHDRAWN: ['warning', 'Withdrawn'],
    REJECTED: ['high', 'Rejected'],
    EXPIRED: ['warning', 'Expired'],
    UNDER_REVIEW: ['info', 'Under review'],
    CROSS_QUESTIONING: ['warning', 'Questions to answer'],
    SHORTLISTED: ['success', 'Selected for company evaluation'],
    NOT_SHORTLISTED: ['partial', 'Not shortlisted'],
    PENDING_COMPANY_EVALUATION: ['info', 'With the company'],
    UNDER_COMPANY_REVIEW: ['info', 'Company reviewing'],
    FURTHER_DISCUSSION_REQUIRED: ['warning', 'Discussion needed'],
    SELECTED: ['success', 'Selected'],
    NOT_SELECTED: ['partial', 'Not selected'],
  },
  request: {
    PENDING_ADMIN: ['warning', 'Pending admin'],
    AWAITING_STUDENT: ['partial', 'Awaiting student'],
    CONSENTED: ['info', 'Consented'],
    APPROVED: ['success', 'Released'],
    DENIED: ['high', 'Denied'],
    DECLINED: ['high', 'Declined'],
    WITHDRAWN: ['warning', 'Withdrawn'],
  },
};

const title = (value) =>
  String(value || '')
    .replaceAll('_', ' ')
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());

export function stateOf(kind, value) {
  const [level, text] = STATES[kind]?.[value] || ['info', title(value) || 'Not set'];
  return { level, text };
}

// Shared state labels for the administrative interface.
export function auditLevel(entry) {
  const { action, new_status: to, status, major } = entry;
  if (action === 'company.approval')
    return (
      {
        SUSPENDED: 'critical',
        REJECTED: 'high',
        APPROVED: 'success',
        PENDING_APPROVAL: 'partial',
        MORE_INFORMATION_REQUIRED: 'partial',
      }[to] || 'info'
    );
  if (action === 'student.status') return status === 'SUSPENDED' ? 'critical' : 'success';
  if (action === 'company.registration.update') return major ? 'partial' : 'info';
  return (
    {
      'privacy.deny': 'high',
      'privacy.declined': 'high',
      'privacy.withdraw': 'warning',
      'privacy.approved': 'success',
      'privacy.consented': 'success',
      'challenge.resume': 'success',
      'challenge.admin_close': 'warning',
      'admin.password.reset': 'high',
    }[action] || 'info'
  );
}
