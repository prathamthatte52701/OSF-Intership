import { adminHarness } from './adminHarness.js';
import { newId, newSecret, sha256 } from '../security.js';

// The app on a throwaway database, plus a signed-in Support Investigator.
export async function supportHarness() {
  const harness = await adminHarness();
  async function support() {
    const id = newId(), token = newSecret();
    await harness.db.collection('admin_users').insertOne({ _id: id, email: `${id}@example.test`, full_name: 'Support Reader', role: 'SUPPORT_INVESTIGATOR', account_status: 'ACTIVE' });
    await harness.db.collection('support_sessions').insertOne({ _id: newId(), admin_id: id, token_hash: sha256(token), expires_at: Date.now() + 3600000 });
    return { id, cookie: `osf_support_session=${token}` };
  }
  return { ...harness, support };
}
