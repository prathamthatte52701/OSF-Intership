// Decision D2 made company scoring read-only; older records still exist and are still read (student view,
// rankings, evaluated-work lock). Tests that need such a record write it directly.
export const companyEvaluationRecord = (db, { application, challenge, company, total = 80, publish = true, internalNotes = '' }) =>
  db.collection('evaluations').updateOne({ application_id: application }, { $set: { challenge_id: challenge, company_id: company, scores: [{ criterionId: '1', marks: total / 10 }], weighted_total: total, feedback: 'Recorded before decision D2.', internal_notes: internalNotes, publication_status: publish ? 'PUBLISHED' : 'DRAFT', evaluated_at: new Date().toISOString() }, $setOnInsert: { _id: `ev-${application}` } }, { upsert: true });
