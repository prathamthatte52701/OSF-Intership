import { InputError } from './validation.js';

export const INDUSTRIES = Object.freeze(['Agriculture', 'Automotive', 'Aerospace & Defence', 'Banking & Financial Services', 'Biotechnology', 'Chemicals', 'Construction', 'Consulting', 'Consumer Goods', 'Design', 'Education & Training', 'Energy & Utilities', 'Entertainment & Media', 'Environmental Services', 'Food & Beverages', 'Government & Public Sector', 'Healthcare', 'Hospitality & Tourism', 'Human Resources', 'Information Technology', 'Insurance', 'Legal Services', 'Logistics & Transportation', 'Manufacturing', 'Marketing & Advertising', 'Mining & Metals', 'Nonprofit & Social Enterprise', 'Pharmaceuticals', 'Real Estate', 'Retail & E-commerce', 'Scientific Research', 'Sports & Fitness', 'Telecommunications', 'Textiles & Apparel', 'Other']);
export const COMPANY_SIZES = Object.freeze(['1–10', '11–50', '51–200', '201–500', '501–1,000', '1,001–5,000', '5,001–10,000', '10,001+']);
export const POLICIES = Object.freeze({ terms: 'draft-2026-12-05', privacy: 'draft-2026-12-05' });
export function field(value, label, min, max) {
  if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max) throw new InputError(`${label} must contain ${min}–${max} characters.`);
  return value.trim();
}
export function webUrl(value, label, linkedin = false) {
  if (value == null || value === '') return null;
  try {
    const u = new URL(field(value, label, 1, 2048));
    if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || !u.hostname) throw new Error();
    if (linkedin && (!['linkedin.com', 'www.linkedin.com'].includes(u.hostname.toLowerCase()) || !/^\/company\/[^/]+\/?$/.test(u.pathname))) throw new Error();
    return u.href;
  } catch { throw new InputError(`${label} must be a valid ${linkedin ? 'LinkedIn company' : 'HTTP/HTTPS'} URL.`); }
}
export function registrationV2(input, timestamp = new Date().toISOString()) {
  if (input.country !== 'India' || input.countryCode !== 'IN') throw new InputError('Select the company headquarters country. India is currently supported.');
  if (!INDUSTRIES.includes(input.industry)) throw new InputError('Select a valid industry.');
  if (!COMPANY_SIZES.includes(input.companySize)) throw new InputError('Select a valid company size.');
  if (!input.phone || typeof input.phone !== 'string') throw new InputError('Company contact number is required.');
  field(input.address1, 'Headquarters address', 1, 200);
  if (input.address2) field(input.address2, 'Address line 2', 1, 200);
  if (input.termsAccepted !== true || input.privacyAccepted !== true || input.termsVersion !== POLICIES.terms || input.privacyVersion !== POLICIES.privacy) throw new InputError('Actively accept the current Terms and Privacy Policy.');
  return {
    industry: input.industry, industryOther: input.industry === 'Other' ? field(input.industryOther, 'Custom industry', 2, 100) : null,
    companySize: input.companySize, description: field(input.description, 'Company description', 20, 2000),
    website: webUrl(input.website, 'Company website'), linkedin: webUrl(input.linkedin, 'LinkedIn profile', true),
    designation: field(input.designation, 'Representative designation', 2, 100),
    logoReference: input.logoReference == null ? null : field(input.logoReference,'Logo reference',40,100),
    policyAcceptance: { termsVersion: POLICIES.terms, privacyVersion: POLICIES.privacy, acceptedAt: timestamp },
  };
}
