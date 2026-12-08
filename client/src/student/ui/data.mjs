export const DAY = 86400000;
export const severity = {
  success: {
    ink: '#14663A',
    background: '#E3F5EA',
    border: '#A4D8B8',
    icon: 'check-circle',
    label: 'Success',
  },
  info: { ink: '#17507F', background: '#E4F0FA', border: '#A8CBE6', icon: 'info', label: 'Info' },
  partial: {
    ink: '#7A5F00',
    background: '#FFF8DB',
    border: '#E8D384',
    icon: 'alert-circle',
    label: 'Attention',
  },
  warning: {
    ink: '#8A4B00',
    background: '#FFEFD9',
    border: '#ECC08B',
    icon: 'alert-triangle',
    label: 'Warning',
  },
  high: {
    ink: '#8F3410',
    background: '#FDE6DA',
    border: '#E8AC8E',
    icon: 'alert-octagon',
    label: 'Important',
  },
  critical: {
    ink: '#8E1D1D',
    background: '#FBE3E3',
    border: '#E6A4A4',
    icon: 'shield-x',
    label: 'Action needed',
  },
};
export const statusMap = {
  PENDING: ['warning', 'Pending'],
  ACCEPTED: ['success', 'Accepted'],
  IN_PROGRESS: ['info', 'In progress'],
  SUBMITTED: ['info', 'Submitted'],
  REJECTED: ['high', 'Rejected'],
  CLOSED: ['partial', 'Closed'],
  WITHDRAWN: ['partial', 'Withdrawn'],
  EXPIRED: ['high', 'Expired'],
  UNDER_REVIEW: ['info', 'Under review'],
  CROSS_QUESTIONING: ['warning', 'Questions to answer'],
  SHORTLISTED: ['success', 'Selected for company evaluation'],
  NOT_SHORTLISTED: ['partial', 'Not shortlisted'],
  PENDING_COMPANY_EVALUATION: ['info', 'With the company'],
  UNDER_COMPANY_REVIEW: ['info', 'Company reviewing'],
  FURTHER_DISCUSSION_REQUIRED: ['warning', 'Discussion needed'],
  SELECTED: ['success', 'Selected'],
  NOT_SELECTED: ['partial', 'Not selected'],
  REVIEWED: ['success', 'Reviewed'],
  IN_PROGRESS_ASSESSMENT: ['info', 'In progress'],
  DRAFT: ['partial', 'Not published'],
  PUBLISHED: ['success', 'Published'],
  PAUSED: ['warning', 'Paused'],
  SUSPENDED: ['high', 'Suspended'],
  ARCHIVED: ['info', 'Archived'],
  PENDING_ADMIN: ['info', 'OSF review pending'],
  AWAITING_STUDENT: ['warning', 'Your choice needed'],
  CONSENTED: ['partial', 'Awaiting OSF approval'],
  APPROVED: ['success', 'Approved'],
  DENIED: ['high', 'Denied'],
  DECLINED: ['partial', 'Declined'],
  REVOKED: ['info', 'Access withdrawn'],
};
export const readable = (value) =>
  String(value || 'Unknown')
    .replaceAll('_', ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
export function stateOf(value) {
  const [level, label] = statusMap[value] || ['info', readable(value)];
  return { ...severity[level], level, label };
}
const present = (value) => (typeof value === 'string' ? Boolean(value.trim()) : Boolean(value));

// Exact brief formula: 10/10/10/5/5 + About80:15 + skills3:15/skills5:5
// + project1:15/project2:5 + any link:10. Raw105 is capped100; never persisted.
// Equal-weight missing increments use this stable order: About, skills3, project1, core fields, bonuses.
export function profileStrength(profile = {}) {
  const p = profile || {},
    skills = p.skills?.length || 0,
    projects = p.projects?.length || 0;
  const checks = [
    [
      15,
      (p.about || '').trim().length >= 80,
      'Add an introduction of at least 80 characters',
      'sp-about',
    ],
    [
      15,
      skills >= 3,
      `Add ${Math.max(0, 3 - skills)} more skill${3 - skills === 1 ? '' : 's'}`,
      'student-skill-input',
    ],
    [15, projects >= 1, 'Add your first project', 'sp-project-title'],
    [10, present(p.fullName), 'Add your full name', 'sp-full-name'],
    [10, present(p.college), 'Add your college or university', 'sp-college-or-university'],
    [10, present(p.degree), 'Add your degree or course', 'sp-degree-or-course'],
    [
      10,
      [p.githubUrl, p.linkedinUrl, p.portfolioUrl, p.resumeReference].some(present),
      'Add a professional link',
      'sp-github-url',
    ],
    [5, present(p.graduationYear), 'Add your graduation year', 'sp-graduation-year'],
    [5, present(p.location), 'Add your location', 'sp-location'],
    [5, skills >= 5, `Build your skills list to five`, 'student-skill-input'],
    [5, projects >= 2, 'Add a second project', 'sp-project-title'],
  ];
  const score = Math.min(
    100,
    checks.reduce((sum, [weight, done]) => sum + (done ? weight : 0), 0),
  );
  return {
    score,
    tips:
      score === 100
        ? []
        : checks
            .filter(([, done]) => !done)
            .sort((a, b) => b[0] - a[0])
            .slice(0, 2)
            .map(([weight, , text, field]) => ({ weight, text, field })),
  };
}
export function recommendChallenges(challenges, skills, applications) {
  const known = new Set((skills || []).map((x) => x.trim().toLowerCase())),
    applied = new Set((applications || []).map((a) => a.challengeId));
  if (!known.size) return [];
  return (challenges || [])
    .filter((c) => c.status === 'PUBLISHED' && !applied.has(c.id))
    .map((c) => ({
      c,
      overlap: [...new Set((c.requiredSkills || []).map((x) => x.trim().toLowerCase()))].filter(
        (x) => known.has(x),
      ).length,
    }))
    .sort(
      (a, b) =>
        b.overlap - a.overlap ||
        (Date.parse(a.c.applicationClosesAt) || Infinity) -
          (Date.parse(b.c.applicationClosesAt) || Infinity) ||
        a.c.id.localeCompare(b.c.id),
    )
    .slice(0, 2)
    .map((x) => x.c);
}
export function previousPeriod(from, to) {
  const a = Date.parse(from),
    b = Date.parse(to);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return null;
  const days = Math.floor((b - a) / DAY) + 1;
  return {
    from: new Date(a - days * DAY).toISOString().slice(0, 10),
    to: new Date(a - DAY).toISOString().slice(0, 10),
    days,
  };
}
export function defaultRange(now = Date.now()) {
  return {
    from: new Date(now - 29 * DAY).toISOString().slice(0, 10),
    to: new Date(now).toISOString().slice(0, 10),
  };
}
export function deadlineState(deadline, now = Date.now()) {
  const left = Date.parse(deadline) - now;
  if (!Number.isFinite(left)) return { level: 'info', label: 'Not started' };
  if (left <= 0) return { level: 'high', label: 'Deadline passed' };
  if (left < DAY)
    return { level: 'high', label: `${Math.max(1, Math.ceil(left / 3600000))}h left` };
  const days = Math.ceil(left / DAY);
  return {
    level: left < 3 * DAY ? 'warning' : left < 5 * DAY ? 'partial' : 'info',
    label: `${days} days left`,
  };
}
export function focusProfileField(go, field) {
  go('/student/profile');
  requestAnimationFrame(() => {
    const input = document.getElementById(field);
    input?.scrollIntoView({ block: 'center' });
    input?.focus({ preventScroll: true });
  });
}
