// Company-facing allow-list. Never spread a private profile or raw student document.
export function companyStudent(profile) {
  if (!profile) return null;
  return { id: profile.id, fullName: profile.fullName, skills: Array.isArray(profile.skills) ? profile.skills : [],
    projects: (profile.projects || []).map(p => ({ id: p.id, title: p.title, description: p.description, projectUrl: p.projectUrl })) };
}
export const PRIVATE_FIELDS = Object.freeze(['email', 'phone', 'college', 'degree', 'graduationYear', 'location', 'resumeReference', 'linkedinUrl']);
export function allowedPrivateFields(fields) {
  if (!Array.isArray(fields) || !fields.length || fields.length > PRIVATE_FIELDS.length || fields.some(x => !PRIVATE_FIELDS.includes(x)) || new Set(fields).size !== fields.length) throw new Error('Invalid private fields');
  return fields;
}
