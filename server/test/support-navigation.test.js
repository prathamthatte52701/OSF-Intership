import test from 'node:test';
import assert from 'node:assert/strict';
import { activeSection } from '../../support/src/navigation.js';

test('the menu highlights the section a page belongs to, and Overview only on the overview', () => {
  const at = path => activeSection(path)?.title;
  assert.equal(at('/support'), 'Overview');
  assert.equal(at('/support/requests'), 'Contact requests');
  assert.equal(at('/support/requests/abc'), 'Contact requests');
  assert.equal(at('/support/investigations/abc'), 'Contact requests');
  assert.equal(at('/support/search?q=meera'), 'Search');
  for (const record of ['students', 'companies', 'challenges', 'submissions']) assert.equal(at(`/support/${record}/abc`), undefined, record);
});
