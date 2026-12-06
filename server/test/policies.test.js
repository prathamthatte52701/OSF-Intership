import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { skip, useThrowawayDb } from '../testSupport/mongo.js';
import { POLICIES, COMPANY_SIZES } from '../registration.js';
import { newId } from '../security.js';
process.env.NODE_ENV = 'test';
process.env.OTP_HMAC_SECRET = 'policy-release-test-only-secret-at-least-32';
const mongo = await useThrowawayDb(), db = mongo?.db;
const { app, closeDatabase } = mongo ? await import('../index.js') : {};
const { setMailSenderForTests } = await import('../mail.js');
setMailSenderForTests(async () => ({ messageId: 'policy-release-only' }));
const server = app && createServer(app);
if (server) { app.set('trust proxy', 'loopback'); await new Promise(r => server.listen(0, '127.0.0.1', r)); }
const base = server && `http://127.0.0.1:${server.address().port}/api`; let ip = 0;
async function api(path, body) {
  const res = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': `192.0.2.${++ip}` }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
}
test.after(async () => { if (server) { server.closeAllConnections(); await new Promise(r => server.close(r)); } await closeDatabase?.(); await mongo?.drop(); });
const prohibited = new RegExp(`\\b(?:${['de' + 'mo', 'dr' + 'aft', 'sam' + 'ple', 'place' + 'holder', 'lo' + 'rem'].join('|')})\\b|for illus` + 'tration', 'i');

test('policies have dated release versions and complete numbered documents without prohibited labels', async () => {
  assert.deepEqual(POLICIES, { terms: '2026-12-06', privacy: '2026-12-06' });
  const content = await readFile(new URL('../../docs/POLICIES.md', import.meta.url), 'utf8');
  assert.equal(prohibited.test(content), false);
  for (const [name, sections] of [['Terms of Use', 14], ['Privacy Policy', 13]]) {
    const text = content.split(`## ${name}\n`)[1]?.split('\n## ')[0];
    assert.ok(text, name);
    const words = text.match(/\S+/g).length;
    assert.ok(words >= 1800 && words <= 2500, `${name}: ${words} words`);
    assert.equal([...text.matchAll(/^### \d+\. /gm)].length, sections);
    assert.ok(text.includes('contact@ourstartupfreelancer.com'));
  }
});
test('GET policies returns both current versions and release content without old policy flags', { skip }, async () => {
  const result = await api('/policies');
  assert.equal(result.status, 200);
  assert.deepEqual(result.body.versions, { terms: '2026-12-06', privacy: '2026-12-06' });
  assert.equal(prohibited.test(result.body.content), false);
  assert.equal(Object.keys(result.body).some(key => prohibited.test(key)), false);
});
test('real registration stores both release acceptances with server time and rejects obsolete versions or unchecked consent', { skip }, async () => {
  const input = { companyName: 'Policy Release Company', contactName: 'Policy Owner', email: `${newId()}@example.test`, phone: '+919876543210', country: 'India', countryCode: 'IN', state: 'Maharashtra', city: 'Pune', postal: '411001', address1: 'Policy Road', industry: 'Information Technology', companySize: COMPANY_SIZES[0], description: 'A company creating useful and accessible software.', designation: 'Founder', termsAccepted: true, privacyAccepted: true, termsVersion: '2026-12-06', privacyVersion: '2026-12-06', acceptedAt: '1900-01-01' };
  const obsolete = ['dr', 'aft', '-2026-12-05'].join('');
  for (const change of [{ termsVersion: obsolete }, { privacyVersion: obsolete }, { termsAccepted: false }, { privacyAccepted: false }, { termsAccepted: 'true' }]) assert.equal((await api('/registrations', { ...input, ...change })).status, 400);
  const before = Date.now(), result = await api('/registrations', input), after = Date.now();
  assert.equal(result.status, 201, JSON.stringify(result.body));
  const company = await db.collection('companies').findOne({ _id: result.body.registrationId });
  assert.equal(company.policy_acceptance.termsVersion, POLICIES.terms);
  assert.equal(company.policy_acceptance.privacyVersion, POLICIES.privacy);
  assert.ok(Date.parse(company.policy_acceptance.acceptedAt) >= before && Date.parse(company.policy_acceptance.acceptedAt) <= after);
});
