import React, { useEffect, useState } from 'react';
import { useResource, mutate, request, formatDate } from '@osf/client/workspace/api.js';
import { Field, Select, useAction } from '@osf/client/workspace/UI.jsx';
import { ErrorSummary, FormField, fieldErrors, useRequest } from '@osf/client/ui/states/index.js';
import {
  Card,
  ConfirmDialog,
  DataTable,
  EmptyState,
  PageHeader,
  Region,
  SeverityBadge,
  StatusPill,
  StateNoResults,
  Toast,
} from '../ui/kit.jsx';
import { stateOf } from '../ui/severity.js';
import { weightedScore } from '@osf/shared/weightedScore';

// FRD section 6 (decisions D2/D3): every submission reaches this dashboard automatically. Scores and notes
// are OSF-internal: no student or company response ever carries them.
const LISTED = [
  'SUBMITTED',
  'UNDER_REVIEW',
  'CROSS_QUESTIONING',
  'SHORTLISTED',
  'NOT_SHORTLISTED',
  'PENDING_COMPANY_EVALUATION',
  'UNDER_COMPANY_REVIEW',
  'FURTHER_DISCUSSION_REQUIRED',
  'SELECTED',
  'NOT_SELECTED',
];
export const OUTCOMES = {
  RECOMMEND_SHORTLIST: ['success', 'Recommend shortlist'],
  NEEDS_CLARIFICATION: ['warning', 'Needs clarification'],
  DO_NOT_SHORTLIST: ['partial', 'Do not shortlist'],
};
const Outcome = ({ value }) =>
  OUTCOMES[value] ? (
    <SeverityBadge level={OUTCOMES[value][0]} text={OUTCOMES[value][1]} />
  ) : (
    <small className="ap-muted">Not scored</small>
  );

const SORTS = [
  ['updatedAt-desc', 'Last updated — newest first'],
  ['updatedAt-asc', 'Last updated — oldest first'],
  ['submittedAt-desc', 'Submitted — newest first'],
  ['submittedAt-asc', 'Submitted — oldest first'],
];

export default function Evaluations({ go, role }) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState(() => new URLSearchParams(window.location.search).get('status') || '');
  const [evaluated, setEvaluated] = useState('');
  const [challengeId, setChallengeId] = useState('');
  const [evaluatorId, setEvaluatorId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sortKey, setSortKey] = useState('updatedAt-desc');
  const [selected, setSelected] = useState({});
  const [assigning, setAssigning] = useState(false);
  const [assignTo, setAssignTo] = useState('');
  const [page, setPage] = useState(1);
  const limit = 25;
  const [sort, dir] = sortKey.split('-');
  const action = useAction();
  const isSuperAdmin = role === 'SUPER_ADMIN';
  const canAssign = role === 'OSF_ADMIN' || role === 'SUPER_ADMIN';
  // §5 evaluator filter dropdown: only Super Admin may list admins; others get a plain ID input,
  // never an error on the whole page (point 6).
  const evaluators = useRequest('/admin/users', request, { enabled: isSuperAdmin });
  // Only these roles can hold an assignment; the user list also returns support accounts.
  const activeEvaluators = (evaluators.data?.users || []).filter((u) => u.accountStatus === 'ACTIVE' && ['EVALUATOR', 'OSF_ADMIN', 'SUPER_ADMIN'].includes(u.role));
  const query = new URLSearchParams({
    page: String(page),
    limit: String(limit),
    sort,
    dir,
    ...(search ? { search } : {}),
    ...(status ? { status } : {}),
    ...(evaluated ? { evaluated } : {}),
    ...(challengeId ? { challengeId } : {}),
    ...(evaluatorId ? { evaluatorId } : {}),
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
  });
  const state = useResource(`/admin/evaluations?${query}`);
  const total = state.data?.total || 0;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  useEffect(() => {
    if (!state.loading && !state.error && state.data && page > totalPages) setPage(totalPages);
  }, [state.data, state.loading, state.error, page, totalPages]);
  const rows = state.data?.evaluations || [];
  const selectedIds = Object.entries(selected).filter(([, v]) => v).map(([id]) => id);
  useEffect(() => {
    setSelected({});
  }, [state.data]);
  const filtered = Boolean(search || status || evaluated || challengeId || evaluatorId || from || to);
  const reset = (fn) => (e) => {
    fn(e.target.value);
    setPage(1);
  };
  const open = (r) => go(`/admin/evaluations/${encodeURIComponent(r.id)}`);
  const exportUrl = `/api/admin/evaluations/export.csv?${query}`;
  const assign = () =>
    action.run(async () => {
      await mutate('/admin/evaluations/assign', { applicationIds: selectedIds, assignedEvaluatorId: assignTo || null }, 'POST');
      setAssigning(false);
      setAssignTo('');
      setSelected({});
      state.refresh();
    }, `${selectedIds.length} submission${selectedIds.length === 1 ? '' : 's'} assigned.`);
  return (
    <>
      <PageHeader
        title="OSF evaluation"
        description="Every submitted challenge appears here automatically. Scores, notes and outcomes are internal to OSF."
        icon="check"
        accent="#1f6fb2"
        action={
          isSuperAdmin ? (
            <a className="ap-btn ap-btn-outline" href={exportUrl} download>
              Export CSV
            </a>
          ) : undefined
        }
      />
      <Card className="ap-card-subtle">
        <div className="ap-filter-grid">
          <Field label="Search by student name or Submission ID" value={search} onChange={reset(setSearch)} />
          <Select
            label="Status"
            value={status}
            onChange={reset(setStatus)}
            options={[['', 'All statuses'], ...LISTED.map((v) => [v, stateOf('application', v).text])]}
          />
          <Select
            label="OSF score"
            value={evaluated}
            onChange={reset(setEvaluated)}
            options={[
              ['', 'Scored and unscored'],
              ['false', 'Not scored yet'],
              ['true', 'Scored'],
            ]}
          />
          <Field label="Challenge ID" value={challengeId} onChange={reset(setChallengeId)} />
          {isSuperAdmin ? (
            <Select
              label="Evaluator"
              value={evaluatorId}
              onChange={reset(setEvaluatorId)}
              options={[
                ['', 'All'],
                ['unassigned', 'Unassigned'],
                ...activeEvaluators.map((u) => [u.id, u.name]),
              ]}
            />
          ) : (
            <Field label="Evaluator ID (or 'unassigned')" value={evaluatorId} onChange={reset(setEvaluatorId)} />
          )}
          <Field label="Submitted from" type="date" value={from} onChange={reset(setFrom)} />
          <Field label="Submitted to" type="date" value={to} onChange={reset(setTo)} />
          <Select
            label="Sort by"
            value={sortKey}
            onChange={(e) => setSortKey(e.target.value)}
            options={SORTS}
          />
        </div>
      </Card>
      {canAssign && selectedIds.length > 0 && (
        <div className="ap-bulk-bar">
          <strong aria-live="polite">{selectedIds.length} selected</strong>
          {isSuperAdmin ? (
            <Select
              label="Assign to"
              value={assignTo}
              onChange={(e) => setAssignTo(e.target.value)}
              options={[['', 'Unassign'], ...activeEvaluators.map((u) => [u.id, u.name])]}
            />
          ) : (
            <Field label="Evaluator ID (blank to unassign)" value={assignTo} onChange={(e) => setAssignTo(e.target.value)} />
          )}
          <button type="button" className="ap-btn ap-btn-primary" onClick={() => setAssigning(true)}>
            Assign evaluator
          </button>
        </div>
      )}
      <Toast error={!assigning && action.error} message={action.message} />
      <Region state={state}>
        {() =>
          rows.length ? (
            <>
              <Card className="ap-card-primary ap-fill">
                <DataTable
                  label="Submissions for OSF evaluation"
                  rowKey="id"
                  rows={rows}
                  columns={[
                    ...(canAssign
                      ? [{
                          title: '',
                          cell: (r) => (
                            <input
                              type="checkbox"
                              aria-label={`Select ${r.student.fullName || r.submissionCode}`}
                              checked={Boolean(selected[r.id])}
                              onChange={(e) => setSelected((s) => ({ ...s, [r.id]: e.target.checked }))}
                            />
                          ),
                        }]
                      : []),
                    {
                      title: 'Student',
                      cell: (r) => (
                        <span>
                          <strong>{r.student.fullName || '—'}</strong>
                          <br />
                          <small className="ap-muted tabular-nums">{r.submissionCode}</small>
                        </span>
                      ),
                    },
                    {
                      title: 'Challenge',
                      cell: (r) => (
                        <span>
                          {r.challenge.title || '—'}
                          <br />
                          <small className="ap-muted">{r.company.name || '—'}</small>
                        </span>
                      ),
                    },
                    { title: 'Status', cell: (r) => <StatusPill kind="application" value={r.status} /> },
                    { title: 'Submitted', cell: (r) => formatDate(r.submittedAt) },
                    { title: 'Evaluator', cell: (r) => r.assignedEvaluator?.name || <small className="ap-muted">Unassigned</small> },
                    {
                      title: 'OSF score',
                      cell: (r) =>
                        r.evaluation ? (
                          <span className="tabular-nums">
                            {r.evaluation.total} / {r.evaluation.maximum}{' '}
                            <Outcome value={r.evaluation.outcome} />
                          </span>
                        ) : (
                          <Outcome />
                        ),
                    },
                    {
                      title: 'Actions',
                      cell: (r) => (
                        <span className="ap-actions">
                          <button type="button" className="ap-btn ap-btn-outline" onClick={() => open(r)}>
                            Evaluate
                          </button>
                          <button
                            type="button"
                            className="ap-btn"
                            onClick={() => go(`/admin/shortlist/${encodeURIComponent(r.challenge.id)}`)}
                          >
                            Challenge shortlist
                          </button>
                        </span>
                      ),
                    },
                  ]}
                />
              </Card>
              <div className="ap-pager">
                <span>
                  Page {page} of {totalPages} ({total} total)
                </span>
                <div className="ap-actions">
                  <button type="button" className="ap-btn" disabled={state.loading || page <= 1} onClick={() => setPage((p) => p - 1)}>
                    Previous
                  </button>
                  <button type="button" className="ap-btn" disabled={state.loading || page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                    Next
                  </button>
                </div>
              </div>
            </>
          ) : (
            <Card>
              {filtered ? (
                <StateNoResults
                  what="submissions"
                  search={search}
                  filters={[
                    { label: 'Status', value: status && stateOf('application', status).text },
                    { label: 'OSF score', value: evaluated && (evaluated === 'true' ? 'Scored' : 'Not scored yet') },
                  ]}
                  onClearSearch={() => setSearch('')}
                  onClearFilters={() => {
                    setSearch('');
                    setStatus('');
                    setEvaluated('');
                    setChallengeId('');
                    setEvaluatorId('');
                    setFrom('');
                    setTo('');
                    setPage(1);
                  }}
                />
              ) : (
                <EmptyState title="No submissions to evaluate yet">
                  Student submissions appear here as soon as they are submitted.
                </EmptyState>
              )}
            </Card>
          )
        }
      </Region>
      {assigning && (
        <ConfirmDialog
          title={`Assign ${selectedIds.length} submission${selectedIds.length === 1 ? '' : 's'}?`}
          busy={action.busy}
          error={action.error?.message}
          onCancel={() => setAssigning(false)}
          onConfirm={assign}
        >
          <p>
            {assignTo
              ? 'The selected submissions are assigned to this evaluator.'
              : 'The selected submissions are unassigned, visible to every evaluator again.'}
          </p>
        </ConfirmDialog>
      )}
    </>
  );
}

const WORK = [
  ['solutionDescription', 'Solution description'],
  ['approach', 'Approach or methodology'],
  ['finalResults', 'Final results'],
  ['individualContribution', 'Individual contribution'],
  ['supportingInformation', 'Supporting information'],
];

// §5 "Left: full submission (all fields, links, files, video, individual contribution, student
// profile)." The OSF-internal profile, never the company-restricted view.
function StudentProfileCard({ id }) {
  const state = useResource(`/admin/evaluations/${encodeURIComponent(id)}/student`);
  return (
    <Card title="Student profile">
      <Region state={state} rows={3}>
        {() => {
          const p = state.data.profile;
          if (!p) return <EmptyState title="No profile on record">This student has not filled in a profile yet.</EmptyState>;
          return (
            <>
              <dl className="ap-dl">
                <div>
                  <dt>Name</dt>
                  <dd>{p.fullName}</dd>
                </div>
                {p.college && (
                  <div>
                    <dt>College</dt>
                    <dd>{p.college}</dd>
                  </div>
                )}
                {p.degree && (
                  <div>
                    <dt>Degree</dt>
                    <dd>
                      {p.degree} {p.graduationYear ? `· ${p.graduationYear}` : ''}
                    </dd>
                  </div>
                )}
                {p.location && (
                  <div>
                    <dt>Location</dt>
                    <dd>{p.location}</dd>
                  </div>
                )}
              </dl>
              {p.about && <p style={{ whiteSpace: 'pre-wrap' }}>{p.about}</p>}
              {p.skills?.length > 0 && (
                <p>
                  <strong>Skills: </strong>
                  {p.skills.join(', ')}
                </p>
              )}
              {p.projects?.length > 0 && (
                <ul>
                  {p.projects.map((proj) => (
                    <li key={proj.id}>
                      {proj.projectUrl ? (
                        <a href={proj.projectUrl} target="_blank" rel="noopener noreferrer">
                          {proj.title}
                        </a>
                      ) : (
                        proj.title
                      )}
                      {proj.description && <small> — {proj.description}</small>}
                    </li>
                  ))}
                </ul>
              )}
              <ul>
                {[
                  ['githubUrl', 'GitHub'],
                  ['linkedinUrl', 'LinkedIn'],
                  ['portfolioUrl', 'Portfolio'],
                ]
                  .filter(([k]) => p[k])
                  .map(([k, label]) => (
                    <li key={k}>
                      <a href={p[k]} target="_blank" rel="noopener noreferrer">
                        {label}
                      </a>
                    </li>
                  ))}
              </ul>
            </>
          );
        }}
      </Region>
    </Card>
  );
}

// §5 "Right: tabs for Score, Internal notes, Student feedback, Cross-questions, History."
const REVIEW_TABS = [
  ['score', 'Score'],
  ['notes', 'Internal notes'],
  ['feedback', 'Student feedback'],
  ['questions', 'Cross-questions'],
  ['history', 'History'],
];

export function EvaluationDetail({ id, go }) {
  const state = useResource(`/admin/evaluations/${encodeURIComponent(id)}`);
  const action = useAction();
  const feedbackAction = useAction();
  const [form, setForm] = useState(null);
  const [moving, setMoving] = useState(null);
  const [openError, setOpenError] = useState(null);
  const [tab, setTab] = useState('score');
  const d = state.data;
  useEffect(() => {
    setOpenError(null);
    if (d?.application?.id !== id) return;
    let active = true;
    mutate(`/admin/evaluations/${encodeURIComponent(id)}/open`, {}).then(result => {
      if (active && (result.application.status !== d.application.status || result.application.statusRevision !== d.application.statusRevision)) state.refresh();
    }).catch(error => { if (active) setOpenError(error); });
    return () => { active = false; };
  }, [id, d?.application?.id]);
  useEffect(() => {
    if (!d) return;
    const e = d.evaluation;
    setForm({
      rubricRevision: d.rubric.revision,
      scores: Object.fromEntries(d.criteria.map(c => {
        const saved = e?.rubricRevision === d.rubric.revision ? e.scores.find(s => s.criterionId === c.id) : null;
        return [c.id, { marks: saved?.marks ?? '', rationale: saved?.rationale ?? '' }];
      })),
      internalNotes: e?.internalNotes ?? '',
      outcome: e?.outcome ?? '',
      studentFeedback: e?.studentFeedback ?? '',
    });
  }, [d?.evaluation?.revision, d?.application?.id, d?.rubric?.revision]);
  const { mine } = fieldErrors(action.error, ['scores', 'rubricRevision', ...(d?.criteria || []).flatMap(c => [`scores.${c.id}.marks`, `scores.${c.id}.rationale`]), 'outcome', 'internalNotes']);
  let total = '—';
  if (form && d?.criteria.every(c => form.scores[c.id]?.marks !== '')) {
    try { total = weightedScore(d.criteria, d.criteria.map(c => ({ criterionId: c.id, marks: Number(form.scores[c.id].marks) })), true); } catch { /* Show no total until inputs are valid. */ }
  }
  const save = (event) => {
    event.preventDefault();
    const body = {
      ...form,
      scores: d.criteria.map(c => ({ criterionId: c.id, marks: (form.scores[c.id]?.marks ?? '') === '' ? null : Number(form.scores[c.id].marks), rationale: form.scores[c.id]?.rationale ?? '' })),
    };
    action.run(async () => {
      await mutate(`/admin/evaluations/${encodeURIComponent(id)}`, body, 'PUT');
      state.refresh();
    }, 'OSF evaluation saved. It stays internal to OSF.');
  };
  const move = () =>
    action.run(async () => {
      await mutate(`/admin/applications/${encodeURIComponent(id)}/status`, { status: moving });
      setMoving(null);
      state.refresh();
    }, `Status changed to ${stateOf('application', moving).text}. The student is notified.`);
  // §5 "Feedback needs an explicit Publish action" — saving a draft and publishing it are two
  // different actions. Save the typed draft first, then publish it in a second request.
  const publishFeedback = () =>
    feedbackAction.run(async () => {
      await mutate(`/admin/evaluations/${encodeURIComponent(id)}`, { ...form, scores: d.criteria.map(c => ({ criterionId: c.id, marks: (form.scores[c.id]?.marks ?? '') === '' ? null : Number(form.scores[c.id].marks), rationale: form.scores[c.id]?.rationale ?? '' })) }, 'PUT');
      await mutate(`/admin/evaluations/${encodeURIComponent(id)}/feedback/publish`, {}, 'POST');
      state.refresh();
    }, 'Feedback published. The student can now see it.');
  return (
    <>
      <PageHeader
        title="Evaluate submission"
        description="Score the challenge's OSF rubric, keep internal notes, and record the outcome. Students never see this page or its data."
        icon="check"
        action={
          <button type="button" className="ap-btn" onClick={() => go('/admin/evaluations')}>
            Back to evaluation list
          </button>
        }
      />
      <Toast error={openError || (!moving && action.error && !Object.keys(mine).length && action.error)} message={action.message} />
      <Region state={state} shape="form" rows={8}>
        {() => (
          <div className="ap-grid-2">
            <div>
              <Card title={d.submission.projectTitle || 'Submission'}>
                <dl className="ap-dl">
                  <div>
                    <dt>Submission ID</dt>
                    <dd className="tabular-nums">{d.submission.submissionCode || '—'}</dd>
                  </div>
                  <div>
                    <dt>Student</dt>
                    <dd>{d.student.fullName || '—'}</dd>
                  </div>
                  <div>
                    <dt>Challenge</dt>
                    <dd>
                      {d.challenge?.title} <small className="ap-muted">· {d.company.name}</small>
                    </dd>
                  </div>
                  <div>
                    <dt>Status</dt>
                    <dd>
                      <StatusPill kind="application" value={d.application.status} />
                    </dd>
                  </div>
                  <div>
                    <dt>Submitted</dt>
                    <dd>
                      {formatDate(d.submission.submittedAt, true)} · {d.submission.versionCount} version
                      {d.submission.versionCount === 1 ? '' : 's'} kept
                    </dd>
                  </div>
                </dl>
                {WORK.filter(([k]) => d.submission[k]).map(([k, label]) => (
                  <section key={k}>
                    <h3>{label}</h3>
                    <p style={{ whiteSpace: 'pre-wrap' }}>{d.submission[k]}</p>
                  </section>
                ))}
                <ul>
                  {[
                    ['githubUrl', 'GitHub or project URL'],
                    ['deployedUrl', 'Live demo'],
                    ['videoUrl', 'Video demonstration'],
                  ]
                    .filter(([k]) => d.submission[k])
                    .map(([k, label]) => (
                      <li key={k}>
                        <a href={d.submission[k]} target="_blank" rel="noopener noreferrer">
                          {label}
                        </a>
                      </li>
                    ))}
                  {d.submission.file && (
                    <li>
                      <a href={`/api/admin/evaluations/${encodeURIComponent(id)}/file`} download>
                        Supporting document: {d.submission.file.name}
                      </a>
                    </li>
                  )}
                </ul>
              </Card>
              <StudentProfileCard id={id} />
              <Card title="Challenge">
                <p style={{ whiteSpace: 'pre-wrap' }}>{d.challenge?.taskDescription}</p>
                {d.challenge?.objective && <p>Objective: {d.challenge.objective}</p>}
                <p>Deliverables: {d.challenge?.expectedDeliverables}</p>
              </Card>
              <CompanyStageCard id={id} d={d} refresh={state.refresh} />
            </div>
            <div>
              <div className="ap-tabs" role="tablist" aria-label="Review sections">
                {REVIEW_TABS.map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={tab === key}
                    aria-pressed={tab === key}
                    onClick={() => setTab(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {form && (
                <form onSubmit={save} noValidate>
                  <div role="tabpanel" hidden={tab !== 'score'}>
                    <Card title="OSF scoring">
                      {!d.evaluable && (
                        <p className="ap-muted" role="status">
                          Scoring is open from submission until the shortlist decision. The record
                          below is read-only now.
                        </p>
                      )}
                      <ErrorSummary errors={mine} />
                      {d.criteria.map((c) => (
                        <React.Fragment key={c.id}>
                          <FormField
                            name={`scores.${c.id}.marks`}
                            label={`${c.name} (0 to ${c.maximumMarks})`}
                            type="number"
                            inputMode="decimal"
                            min={0}
                            step="any"
                            required
                            disabled={!d.evaluable}
                            value={form.scores[c.id]?.marks ?? ''}
                            error={mine[`scores.${c.id}.marks`]}
                            validate={(v) =>
                              String(v).trim() !== '' && Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= c.maximumMarks ? '' : `${c.name} must be a number from 0 to ${c.maximumMarks}.`
                            }
                            onChange={(e) => setForm((f) => ({ ...f, scores: { ...f.scores, [c.id]: { ...f.scores[c.id], marks: e.target.value } } }))}
                          >
                            <input min={0} max={c.maximumMarks} />
                          </FormField>
                          <FormField
                            name={`scores.${c.id}.rationale`}
                            label={`${c.name} rationale`}
                            required
                            max={1000}
                            disabled={!d.evaluable}
                            value={form.scores[c.id]?.rationale ?? ''}
                            error={mine[`scores.${c.id}.rationale`]}
                            onChange={(e) => setForm((f) => ({ ...f, scores: { ...f.scores, [c.id]: { ...f.scores[c.id], rationale: e.target.value } } }))}
                          />
                        </React.Fragment>
                      ))}
                      <p className="tabular-nums">
                        Total: {total} / {d.maximum}
                      </p>
                      <Select
                        label="Outcome"
                        value={form.outcome}
                        disabled={!d.evaluable}
                        onChange={(e) => setForm((f) => ({ ...f, outcome: e.target.value }))}
                        options={[['', 'Choose an outcome'], ...d.outcomes.map((o) => [o, OUTCOMES[o]?.[1] || o])]}
                      />
                      {mine.outcome && (
                        <p role="alert" className="osf-inline-error">
                          {mine.outcome}
                        </p>
                      )}
                      {d.evaluable && (
                        <button type="submit" className="ap-btn ap-btn-primary" disabled={action.busy}>
                          {action.busy ? 'Saving…' : 'Save evaluation'}
                        </button>
                      )}
                      {d.evaluation && (
                        <p className="ap-muted">Last saved {formatDate(d.evaluation.evaluatedAt, true)}</p>
                      )}
                    </Card>
                  </div>
                  <div role="tabpanel" hidden={tab !== 'notes'}>
                    <Card title="Internal notes" className="ap-note-box">
                      <p className="ap-muted">Internal — never shown to the student or the company.</p>
                      <FormField
                        name="internalNotes"
                        label="Internal OSF notes"
                        as="textarea"
                        rows={8}
                        max={5000}
                        disabled={!d.evaluable}
                        value={form.internalNotes}
                        error={mine.internalNotes}
                        onChange={(e) => setForm((f) => ({ ...f, internalNotes: e.target.value }))}
                      />
                      {d.evaluable && (
                        <button type="submit" className="ap-btn ap-btn-primary" disabled={action.busy}>
                          {action.busy ? 'Saving…' : 'Save evaluation'}
                        </button>
                      )}
                    </Card>
                  </div>
                </form>
              )}
              {form && (
                <div role="tabpanel" hidden={tab !== 'feedback'}>
                  <Card title="Student feedback" className="ap-feedback-box">
                    <p className="ap-muted">Visible to the student only once published.</p>
                    <FormField
                      name="studentFeedback"
                      label="Student-visible feedback"
                      as="textarea"
                      rows={8}
                      max={5000}
                      value={form.studentFeedback}
                      onChange={(e) => setForm((f) => ({ ...f, studentFeedback: e.target.value }))}
                    />
                    <div className="ap-actions">
                      <button
                        type="button"
                        className="ap-btn ap-btn-outline"
                        disabled={action.busy}
                        onClick={(e) => save(e)}
                      >
                        {action.busy ? 'Saving…' : 'Save draft'}
                      </button>
                      <button
                        type="button"
                        className="ap-btn ap-btn-primary"
                        disabled={feedbackAction.busy}
                        onClick={publishFeedback}
                      >
                        {feedbackAction.busy ? 'Publishing…' : 'Publish'}
                      </button>
                    </div>
                    {d.evaluation?.studentFeedbackPublished && (
                      <p className="ap-muted">
                        Published {formatDate(d.evaluation.studentFeedbackPublishedAt, true)}
                      </p>
                    )}
                    {feedbackAction.error && <p role="alert">{feedbackAction.error.message}</p>}
                  </Card>
                </div>
              )}
              <div role="tabpanel" hidden={tab !== 'questions'}>
                <CrossQuestionsCard id={id} d={d} refresh={state.refresh} />
              </div>
              <div role="tabpanel" hidden={tab !== 'history'}>
                <Card title="Score history">
                  {d.scoreHistory?.length ? (
                    <ul>
                      {d.scoreHistory.map((h) => (
                        <li key={h.id}>
                          Revision {h.revision} · {h.total} / {h.maximum} · {OUTCOMES[h.outcome]?.[1] || h.outcome || '—'} ·
                          saved by {h.savedBy || '—'} · {formatDate(h.savedAt, true)}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <EmptyState title="No score history yet">A saved evaluation appears here.</EmptyState>
                  )}
                </Card>
              </div>
              <Card title="Status">
                <p>
                  Current: <StatusPill kind="application" value={d.application.status} />
                </p>
                {d.allowedStatuses.length ? (
                  <div className="ap-actions">
                    {d.allowedStatuses.map((s) => (
                      <button key={s} type="button" className="ap-btn ap-btn-outline" onClick={() => setMoving(s)}>
                        Move to {stateOf('application', s).text}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="ap-muted">No further OSF status change is available.</p>
                )}
              </Card>
            </div>
          </div>
        )}
      </Region>
      {moving && (
        <ConfirmDialog
          title={`Move to ${stateOf('application', moving).text}?`}
          busy={action.busy}
          error={action.error?.message}
          onCancel={() => setMoving(null)}
          onConfirm={move}
        >
          <p>The student is notified of this status change immediately.</p>
        </ConfirmDialog>
      )}
    </>
  );
}

// FRD section 7: only OSF evaluators ask; sending moves the submission to Questions to answer and
// notifies the student. Answers and every earlier round stay visible here.
// §5 Cross-questions screen key actions: "Add or edit questions, extend deadline, mark reviewed."
// §5 "overdue flag" — shown as a plain visual indicator, not another colour system.
function CrossQuestionRound({ id, round: r, refresh }) {
  const action = useAction();
  const [editing, setEditing] = useState(false);
  const [extending, setExtending] = useState(false);
  const [text, setText] = useState(r.questions.map((q) => q.text).join('\n'));
  const [deadline, setDeadline] = useState('');
  const { mine } = fieldErrors(action.error, ['questions', 'responseDeadline']);
  const canEdit = r.editable && !r.submittedAt;
  const saveEdit = (event) => {
    event.preventDefault();
    const questions = text.split(/\r?\n/).map((q) => q.trim()).filter(Boolean);
    action.run(async () => {
      await mutate(`/admin/evaluations/${encodeURIComponent(id)}/questions/${encodeURIComponent(r.id)}`, { questions, responseDeadline: r.responseDeadline }, 'PUT');
      setEditing(false);
      refresh();
    }, 'Questions updated.');
  };
  const saveDeadline = (event) => {
    event.preventDefault();
    action.run(async () => {
      await mutate(`/admin/evaluations/${encodeURIComponent(id)}/questions/${encodeURIComponent(r.id)}/deadline`, { responseDeadline: deadline ? new Date(deadline).toISOString() : '' }, 'PUT');
      setExtending(false);
      setDeadline('');
      refresh();
    }, 'Deadline extended. The student is notified it has changed.');
  };
  const markReviewed = () =>
    action.run(async () => {
      await mutate(`/admin/evaluations/${encodeURIComponent(id)}/questions/${encodeURIComponent(r.id)}/reviewed`, {}, 'POST');
      refresh();
    }, 'Marked reviewed.');
  return (
    <section>
      <h3>
        Round {r.round} · respond by {formatDate(r.responseDeadline, true)}
        {r.overdue && <SeverityBadge level="warning" text="Overdue" />}
        {r.reviewedAt && <SeverityBadge level="success" text="Reviewed" />}
      </h3>
      {editing ? (
        <form onSubmit={saveEdit} noValidate>
          <ErrorSummary errors={mine} />
          <FormField
            name="questions"
            label="Questions (one per line, up to 10)"
            as="textarea"
            rows={4}
            required
            value={text}
            error={mine.questions}
            onChange={(e) => setText(e.target.value)}
          />
          <div className="ap-actions">
            <button type="submit" className="ap-btn ap-btn-primary" disabled={action.busy}>
              {action.busy ? 'Saving…' : 'Save questions'}
            </button>
            <button type="button" className="ap-btn" onClick={() => setEditing(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <dl className="ap-dl">
          {r.questions.map((q, i) => (
            <div key={q.id}>
              <dt>
                {i + 1}. {q.text}
              </dt>
              <dd style={{ whiteSpace: 'pre-wrap' }}>
                {r.answers[q.id] || <small className="ap-muted">No answer yet</small>}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {extending && (
        <form onSubmit={saveDeadline} noValidate>
          <ErrorSummary errors={mine} />
          <FormField
            name="responseDeadline"
            label="New response deadline"
            type="datetime-local"
            required
            value={deadline}
            error={mine.responseDeadline}
            onChange={(e) => setDeadline(e.target.value)}
          />
          <div className="ap-actions">
            <button type="submit" className="ap-btn ap-btn-primary" disabled={action.busy}>
              {action.busy ? 'Extending…' : 'Extend deadline'}
            </button>
            <button type="button" className="ap-btn" onClick={() => setExtending(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      {!editing && (
        <div className="ap-actions">
          {canEdit && !extending && (
            <button type="button" className="ap-btn ap-btn-outline" onClick={() => setEditing(true)}>
              Edit questions
            </button>
          )}
          {!extending && (
            <button type="button" className="ap-btn ap-btn-outline" onClick={() => setExtending(true)}>
              Extend deadline
            </button>
          )}
          {!r.reviewedAt && (
            <button type="button" className="ap-btn ap-btn-outline" onClick={markReviewed} disabled={action.busy}>
              Mark reviewed
            </button>
          )}
        </div>
      )}
      {action.error && !Object.keys(mine).length && <p role="alert">{action.error.message}</p>}
    </section>
  );
}

function CrossQuestionsCard({ id, d, refresh }) {
  const action = useAction();
  const [text, setText] = useState('');
  const [deadline, setDeadline] = useState('');
  const { mine } = fieldErrors(action.error, ['questions', 'responseDeadline']);
  const rounds = d.crossQuestions || [];
  const send = (event) => {
    event.preventDefault();
    const questions = text
      .split(/\r?\n/)
      .map((q) => q.trim())
      .filter(Boolean);
    action.run(async () => {
      await mutate(`/admin/evaluations/${encodeURIComponent(id)}/questions`, {
        questions,
        responseDeadline: deadline ? new Date(deadline).toISOString() : '',
      });
      setText('');
      setDeadline('');
      refresh();
    }, 'Questions sent. The student is notified.');
  };
  return (
    <Card title="Cross-questioning">
      {rounds.length ? (
        rounds.map((r) => <CrossQuestionRound key={r.id} id={id} round={r} refresh={refresh} />)
      ) : (
        <p className="ap-muted">No questions have been sent for this submission.</p>
      )}
      {d.application.status === 'UNDER_REVIEW' ? (
        <form onSubmit={send} noValidate>
          <ErrorSummary errors={mine} />
          <FormField
            name="questions"
            label="Questions (one per line, up to 10)"
            as="textarea"
            rows={4}
            required
            value={text}
            error={mine.questions}
            onChange={(e) => setText(e.target.value)}
          />
          <FormField
            name="responseDeadline"
            label="Response deadline"
            type="datetime-local"
            required
            value={deadline}
            error={mine.responseDeadline}
            onChange={(e) => setDeadline(e.target.value)}
          />
          <button type="submit" className="ap-btn ap-btn-primary" disabled={action.busy}>
            {action.busy ? 'Sending…' : 'Send questions'}
          </button>
          {action.error && !Object.keys(mine).length && <p role="alert">{action.error.message}</p>}
        </form>
      ) : (
        <p className="ap-muted">Questions can be sent while the submission is under review.</p>
      )}
    </Card>
  );
}

// FRD section 8: OSF picks the shortlist explicitly, up to the challenge's shortlist size. Nothing is
// pre-selected; the evaluator ticks each student and confirms one decision.
export function ShortlistPage({ challengeId, go }) {
  const state = useResource(`/admin/challenges/${encodeURIComponent(challengeId)}/shortlist`);
  const action = useAction();
  const overrideAction = useAction();
  const [selected, setSelected] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [overriding, setOverriding] = useState(null);
  const [overrideForm, setOverrideForm] = useState({ rank: '', reason: '' });
  const d = state.data;
  const open = (d?.candidates || []).filter((c) => ['UNDER_REVIEW', 'CROSS_QUESTIONING'].includes(c.status));
  // §5 "selected column limited to 10": the top shortlistSize open candidates by rank are
  // pre-selected once, swappable afterwards without exceeding the limit.
  useEffect(() => {
    if (!d || selected) return;
    const room = Math.max(0, d.challenge.shortlistSize - d.shortlistedCount);
    const byRank = [...open].sort((x, y) => (x.rank ?? Infinity) - (y.rank ?? Infinity));
    setSelected(new Set(byRank.slice(0, room).map((c) => c.id)));
  }, [d, selected]);
  const limit = d ? Math.max(0, d.challenge.shortlistSize - d.shortlistedCount) : 0;
  const picked = [...(selected || [])];
  const declined = open.filter((c) => !selected?.has(c.id)).map((c) => c.id);
  const toggle = (id) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else if (next.size < limit) next.add(id);
      return next;
    });
  const decide = () =>
    action.run(async () => {
      await mutate(`/admin/challenges/${encodeURIComponent(challengeId)}/shortlist`, {
        shortlisted: picked,
        notShortlisted: declined,
      });
      setConfirming(false);
      setSelected(null);
      state.refresh();
    }, 'Shortlist decision saved. Every student affected is notified.');
  const { mine } = fieldErrors(overrideAction.error, ['rank', 'reason']);
  const saveOverride = () => {
    overrideAction.run(async () => {
      await mutate(`/admin/evaluations/${encodeURIComponent(overriding)}/rank-override`, { rank: Number(overrideForm.rank), reason: overrideForm.reason }, 'PUT');
      setOverriding(null);
      state.refresh();
    }, 'Rank override saved.');
  };
  return (
    <>
      <PageHeader
        title={d ? `Shortlist · ${d.challenge.title}` : 'Shortlist'}
        description="Choose who goes forward to company evaluation. Scores inform the decision; they never decide it."
        icon="flag"
        action={
          <button type="button" className="ap-btn" onClick={() => go('/admin/evaluations')}>
            Back to evaluation list
          </button>
        }
      />
      <Toast error={!confirming && action.error} message={action.message} />
      <Region state={state}>
        {() => (
          <>
            <Card>
              <p className="tabular-nums" aria-live="polite">
                Shortlist limit {d.challenge.shortlistSize} · already selected {d.shortlistedCount} ·
                {picked.length} of {limit} selected
              </p>
            </Card>
            {d.candidates.length ? (
              <Card className="ap-card-primary ap-fill">
                <DataTable
                  label="Shortlist candidates"
                  rowKey="id"
                  rows={d.candidates}
                  columns={[
                    {
                      title: 'Rank',
                      cell: (c) => (
                        <span className="tabular-nums">
                          {c.rank ?? '—'}
                          {c.rankOverride && <small className="ap-muted"> (override)</small>}
                        </span>
                      ),
                    },
                    { title: 'Student', cell: (c) => <strong>{c.student.fullName || '—'}</strong> },
                    { title: 'Status', cell: (c) => <StatusPill kind="application" value={c.status} /> },
                    {
                      title: 'OSF score',
                      cell: (c) =>
                        c.evaluation ? (
                          <span className="tabular-nums">{c.evaluation.total} / {c.evaluation.maximum}</span>
                        ) : (
                          <small className="ap-muted">Not scored</small>
                        ),
                    },
                    { title: 'Flag', cell: (c) => <Outcome value={c.evaluation?.outcome} /> },
                    {
                      title: 'Notes',
                      cell: (c) =>
                        c.evaluation?.internalNotes ? (
                          <span title={c.evaluation.internalNotes}>
                            {c.evaluation.internalNotes.slice(0, 40)}
                            {c.evaluation.internalNotes.length > 40 ? '…' : ''}
                          </span>
                        ) : (
                          <small className="ap-muted">—</small>
                        ),
                    },
                    {
                      title: 'Select',
                      cell: (c) =>
                        open.includes(c) ? (
                          <input
                            type="checkbox"
                            aria-label={`Shortlist ${c.student.fullName || 'student'}`}
                            checked={selected?.has(c.id) || false}
                            disabled={!selected?.has(c.id) && picked.length >= limit}
                            onChange={() => toggle(c.id)}
                          />
                        ) : (
                          <small className="ap-muted">Decided</small>
                        ),
                    },
                    {
                      title: 'Override',
                      cell: (c) =>
                        open.includes(c) ? (
                          <button
                            type="button"
                            className="ap-btn ap-btn-outline"
                            onClick={() => {
                              setOverriding(c.id);
                              setOverrideForm({ rank: String(c.rank ?? ''), reason: '' });
                              overrideAction.clear?.();
                            }}
                          >
                            Override rank
                          </button>
                        ) : (
                          <small className="ap-muted">—</small>
                        ),
                    },
                  ]}
                />
                <button
                  type="button"
                  className="ap-btn ap-btn-primary"
                  disabled={!open.length}
                  onClick={() => setConfirming(true)}
                >
                  Confirm and forward
                </button>
              </Card>
            ) : (
              <Card className="ap-card-primary ap-fill">
                <EmptyState title="No submissions are under OSF review for this challenge">
                  Move submissions to Under review from the evaluation page first.
                </EmptyState>
              </Card>
            )}
          </>
        )}
      </Region>
      {confirming && (
        <ConfirmDialog
          title="Confirm and forward the Top 10?"
          busy={action.busy}
          error={action.error?.message}
          onCancel={() => setConfirming(false)}
          onConfirm={decide}
        >
          <p>
            {picked.length} student{picked.length === 1 ? '' : 's'} will be selected for company
            evaluation and told their profile and submission were forwarded.{' '}
            {declined.length} student{declined.length === 1 ? '' : 's'} will be told they were not
            shortlisted. The whole decision applies together or not at all.
          </p>
        </ConfirmDialog>
      )}
      {overriding && (
        <ConfirmDialog
          title="Override this student's rank?"
          busy={overrideAction.busy}
          error={overrideAction.error && !Object.keys(mine).length ? overrideAction.error.message : null}
          onCancel={() => setOverriding(null)}
          onConfirm={saveOverride}
        >
          <ErrorSummary errors={mine} />
          <FormField
            name="rank"
            label="Override rank"
            type="number"
            min={1}
            required
            value={overrideForm.rank}
            error={mine.rank}
            onChange={(e) => setOverrideForm((f) => ({ ...f, rank: e.target.value }))}
          />
          <FormField
            name="reason"
            label="Written reason (required)"
            as="textarea"
            rows={3}
            required
            max={1000}
            value={overrideForm.reason}
            error={mine.reason}
            onChange={(e) => setOverrideForm((f) => ({ ...f, reason: e.target.value }))}
          />
        </ConfirmDialog>
      )}
    </>
  );
}

// FRD section 9: OSF records the company stage. The company name reaches the student only after this
// disclosure switch is turned on (default off).
const COMPANY_STAGE = ['PENDING_COMPANY_EVALUATION', 'UNDER_COMPANY_REVIEW', 'FURTHER_DISCUSSION_REQUIRED', 'SELECTED', 'NOT_SELECTED'];
function CompanyStageCard({ id, d, refresh }) {
  const action = useAction();
  const a = d.application;
  const [form, setForm] = useState({ discussionDetails: '', opportunityDetails: '' });
  useEffect(() => {
    setForm({ discussionDetails: a.discussionDetails || '', opportunityDetails: a.opportunityDetails || '' });
  }, [a.discussionDetails, a.opportunityDetails]);
  const { mine } = fieldErrors(action.error, ['companyDisclosed', 'discussionDetails', 'opportunityDetails']);
  if (!COMPANY_STAGE.includes(a.status)) return null;
  const save = (body, message) =>
    action.run(async () => {
      await mutate(`/admin/applications/${encodeURIComponent(id)}/company-stage`, body);
      refresh();
    }, message);
  return (
    <Card title="Company evaluation stage">
      <p>
        Company name shown to the student: <strong>{a.companyDisclosed ? 'Yes' : 'No'}</strong>
      </p>
      <button
        type="button"
        className="ap-btn ap-btn-outline"
        disabled={action.busy}
        onClick={() =>
          save(
            { companyDisclosed: !a.companyDisclosed },
            a.companyDisclosed ? 'Company name hidden from the student.' : 'Company name shared with the student.',
          )
        }
      >
        {a.companyDisclosed ? 'Hide company name' : 'Share company name with the student'}
      </button>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save(form, 'Company-stage details saved.');
        }}
        noValidate
      >
        <ErrorSummary errors={mine} />
        <FormField
          name="discussionDetails"
          label="Interview or discussion details for the student"
          as="textarea"
          rows={3}
          max={2000}
          value={form.discussionDetails}
          error={mine.discussionDetails}
          onChange={(e) => setForm((f) => ({ ...f, discussionDetails: e.target.value }))}
        />
        <FormField
          name="opportunityDetails"
          label="Opportunity details (shown once Selected)"
          as="textarea"
          rows={3}
          max={2000}
          value={form.opportunityDetails}
          error={mine.opportunityDetails}
          onChange={(e) => setForm((f) => ({ ...f, opportunityDetails: e.target.value }))}
        />
        <button type="submit" className="ap-btn ap-btn-primary" disabled={action.busy}>
          Save details
        </button>
        {action.error && !Object.keys(mine).length && <p role="alert">{action.error.message}</p>}
        {action.message && <p role="status">{action.message}</p>}
      </form>
    </Card>
  );
}
