// Same six severity levels as the admin and student portals. Colour is never the only signal.
export const LEVELS = {
  success: { name: 'Success', icon: 'check' },
  info: { name: 'OK', icon: 'info' },
  partial: { name: 'Partial', icon: 'alert' },
  warning: { name: 'Warning', icon: 'triangle' },
  high: { name: 'High', icon: 'octagon' },
  critical: { name: 'Critical', icon: 'shield' },
};

const STATES = {
  challenge: {
    DRAFT: ['info', 'Not published'],
    PUBLISHED: ['success', 'Published'],
    PAUSED: ['partial', 'Paused'],
    CLOSED: ['warning', 'Closed'],
    EXPIRED: ['warning', 'Expired'],
    ARCHIVED: ['info', 'Archived'],
    SUSPENDED: ['critical', 'Suspended'],
  },
  approval: {
    PENDING_APPROVAL: ['warning', 'Pending review'],
    UNDER_REVIEW: ['info', 'Under review'],
    MORE_INFORMATION_REQUIRED: ['partial', 'More information needed'],
    APPROVED: ['success', 'Approved'],
    REJECTED: ['high', 'Rejected'],
    SUSPENDED: ['critical', 'Suspended'],
  },
};

const title = (v) =>
  String(v || '')
    .replaceAll('_', ' ')
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());

export function stateOf(kind, value) {
  const [level, text] = STATES[kind]?.[value] || ['info', title(value) || 'Not set'];
  return { level, text };
}

// Lifecycle rules mirror server/workflowRules.js CHALLENGE_TRANSITIONS. The server stays the authority.
export const TRANSITIONS = {
  DRAFT: ['PUBLISHED', 'ARCHIVED'],
  PUBLISHED: ['PAUSED', 'CLOSED', 'ARCHIVED'],
  PAUSED: ['PUBLISHED', 'CLOSED', 'ARCHIVED'],
  CLOSED: ['ARCHIVED'],
  SUSPENDED: [],
  ARCHIVED: [],
};

const WHY = {
  SUSPENDED: 'This challenge is suspended with your company. An administrator must resume it.',
  ARCHIVED: 'Archived challenges are read-only.',
};

// Every lifecycle action with whether the backend allows it now, and why not.
export function lifecycle(status) {
  const allowed = TRANSITIONS[status] || [];
  const need = (to, from) => `Only a ${from} challenge can be ${to}.`;
  return [
    {
      key: 'edit',
      label: 'Edit / extend deadline',
      ok: ['DRAFT', 'PUBLISHED', 'PAUSED'].includes(status),
      why: WHY[status] || 'Only draft, published or paused challenges can be edited.',
    },
    {
      key: 'publish',
      label: 'Publish',
      ok: status === 'DRAFT',
      why: WHY[status] || need('published', 'not-yet-published'),
    },
    {
      key: 'pause',
      label: 'Pause',
      ok: status === 'PUBLISHED',
      why: WHY[status] || need('paused', 'published'),
    },
    {
      key: 'resume',
      label: 'Resume',
      ok: status === 'PAUSED',
      why: WHY[status] || need('resumed', 'paused'),
    },
    {
      key: 'close',
      label: 'Close',
      ok: allowed.includes('CLOSED'),
      why:
        WHY[status] ||
        (status === 'CLOSED'
          ? 'Already closed.'
          : 'Only a published or paused challenge can be closed.'),
    },
    {
      key: 'archive',
      label: 'Archive',
      ok: allowed.includes('ARCHIVED'),
      why: WHY[status] || 'Already archived.',
    },
  ];
}

export const effects = {
  close:
    'New applications stop permanently. Participants who were already accepted can finish their work. Applicants are notified.',
  pause: 'New applications stop for now. Existing participants can continue. You can resume later.',
  resume: 'The challenge accepts applications again.',
  publish: 'The challenge becomes visible to students and starts accepting applications.',
  archive:
    'The challenge ends new participation and becomes read-only. Existing work is preserved.',
};
