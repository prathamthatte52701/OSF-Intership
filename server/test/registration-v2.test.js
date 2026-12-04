import test from 'node:test';
import assert from 'node:assert/strict';
import { registrationV2, POLICIES, COMPANY_SIZES, INDUSTRIES, webUrl } from '../registration.js';
const valid = () => ({ country:'India',countryCode:'IN',industry: 'Information Technology', companySize: COMPANY_SIZES[0], description: 'A company building useful software.', designation: 'Founder', phone: '+919876543210', address1: 'Office 1', termsAccepted: true, privacyAccepted: true, termsVersion: POLICIES.terms, privacyVersion: POLICIES.privacy });
test('registration V2 accepts standardized options and timestamps consent on server', () => {
  const d = registrationV2({ ...valid(), acceptedAt: 'forged', approvalStatus: 'APPROVED' }, 'server-time');
  assert.equal(d.policyAcceptance.acceptedAt, 'server-time'); assert.equal(d.approvalStatus, undefined);
  assert.ok(INDUSTRIES.length > 30); assert.equal(COMPANY_SIZES.length, 8);
});
test('registration V2 rejects missing/invalid fields, stale or implicit consent', () => {
  for (const change of [{ industry: 'fake' }, { companySize: 'fake' }, { description: 'short' }, { description: 'x'.repeat(2001) }, { designation: 'x' }, { phone: '' }, { address1: 'x'.repeat(201) }, { termsAccepted: 'true' }, { privacyAccepted: false }, { termsVersion: 'old' }, { industry: 'Other' }]) assert.throws(() => registrationV2({ ...valid(), ...change }), { status: 400 });
  assert.equal(registrationV2({ ...valid(), industry: 'Other', industryOther: 'Space technology' }).industryOther, 'Space technology');
});
test('optional URLs reject credential and scheme tricks and validate company LinkedIn', () => {
  for (const v of ['javascript:alert(1)', 'https://user:password@example.org', 'bad']) assert.throws(() => webUrl(v, 'Site'));
  for (const v of ['https://linkedin.com.evil.test/company/osf', 'https://linkedin.com/in/person']) assert.throws(() => webUrl(v, 'LinkedIn', true));
  assert.equal(webUrl('https://www.linkedin.com/company/osf/', 'LinkedIn', true), 'https://www.linkedin.com/company/osf/');
});
