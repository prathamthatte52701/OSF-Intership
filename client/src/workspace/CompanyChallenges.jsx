import React, { useEffect, useState } from 'react';
import { useResource, mutate, request, formatDate, label } from './api.js';
import {
  Resource,
  Panel,
  PageTitle,
  Field,
  Select,
  Badge,
  Feedback,
  Empty,
  useAction,
  Confirm,
} from './UI.jsx';
const localDate = (value) => {
  const d = new Date(value);
  return Number.isNaN(+d)
    ? ''
    : new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const initial = () => ({
  roleTitle: '',
  taskDescription: '',
  requiredSkills: [],
  challengeType: 'HIRING',
  domain: '',
  expectedDeliverables: '',
  difficulty: 'BEGINNER',
  opportunityType: 'PROJECT',
  allowedSubmissionFormats: ['LINK', 'PDF', 'TXT', 'ZIP', 'PNG', 'JPG'],
  isPaid: false,
  compensationDetails: '',
  candidateCount: 10,
  applicationOpensAt: localDate(Date.now()),
  applicationClosesAt: localDate(Date.now() + 7 * 86400000),
  overallDeadline: localDate(Date.now() + 21 * 86400000),
  individualTaskDurationDays: 7,
  evaluationCriteria: [
    { name: 'Quality of work', description: '', maximumMarks: 10, weightage: 100 },
  ],
  reference: '',
  language: '',
  extraInformation: '',
});
export function ChallengeEditor({ id, go, preview = false }) {
  const state = useResource(id ? `/company/challenges/${id}` : '/registration-options'),
    action = useAction();
  const [form, setForm] = useState(initial),
    [skillText, setSkills] = useState(''),
    [confirm, setConfirm] = useState(false),
    [showPreview, setPreview] = useState(preview);
  useEffect(() => {
    if (id && state.data?.challenge) {
      const c = state.data.challenge;
      setForm({
        ...initial(),
        ...c,
        applicationOpensAt: localDate(c.applicationOpensAt),
        applicationClosesAt: localDate(c.applicationClosesAt),
        overallDeadline: localDate(c.overallDeadline),
      });
      setSkills(c.requiredSkills.join(', '));
    }
  }, [state.data, id]);
  const update = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const material = Boolean(id && form.status !== 'DRAFT');
  const input = (key, title, props = {}) => (
    <Field
      key={key}
      label={title}
      value={form[key] ?? ''}
      onChange={(e) =>
        update(key, props.type === 'number' ? Number(e.target.value) : e.target.value)
      }
      {...props}
    />
  );
  function payload() {
    return {
      ...form,
      requiredSkills: skillText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      applicationOpensAt: new Date(form.applicationOpensAt).toISOString(),
      applicationClosesAt: new Date(form.applicationClosesAt).toISOString(),
      overallDeadline: new Date(form.overallDeadline).toISOString(),
    };
  }
  async function save(publish = false) {
    const result = await action.run(
      async () => {
        const d = await mutate(
          id ? `/company/challenges/${id}` : '/company/challenges',
          payload(),
          id ? 'PUT' : 'POST',
        );
        if (publish) await mutate(`/company/challenges/${d.challenge.id}/publish`);
        go('/dashboard/challenges');
        return d;
      },
      publish ? 'Challenge published.' : 'Challenge saved.',
    );
    if (result) setConfirm(false);
  }
  const total = form.evaluationCriteria.reduce((s, c) => s + Number(c.weightage || 0), 0);
  return (
    <>
      <PageTitle
        title={
          id
            ? showPreview
              ? 'Challenge preview'
              : 'Refine your challenge'
            : 'Make the challenge worth taking.'
        }
        description="Clear expectations bring out better work. Set the task, timing, and evaluation criteria up front."
        action={
          <button className="ws-button ws-button-secondary" onClick={() => setPreview((v) => !v)}>
            {showPreview ? 'Back to editor' : 'Preview challenge'}
          </button>
        }
      />
      <Resource state={state}>
        {() =>
          showPreview ? (
            <Panel title={form.roleTitle || 'Untitled challenge'}>
              <Badge value={form.status || 'DRAFT'} />
              <p>
                {label(form.challengeType)} · {form.domain} · {label(form.difficulty)}
              </p>
              <h3>Problem statement</h3>
              <p style={{ whiteSpace: 'pre-wrap' }}>
                {form.taskDescription || 'Add a problem statement.'}
              </p>
              <h3>Expected deliverables</h3>
              <p style={{ whiteSpace: 'pre-wrap' }}>{form.expectedDeliverables}</p>
              <div className="ws-chip-list">
                {(skillText || '')
                  .split(',')
                  .filter(Boolean)
                  .map((s, i) => (
                    <span key={i} className="ws-chip">
                      {s.trim()}
                    </span>
                  ))}
              </div>
              <dl className="ws-read-rows">
                {[
                  [
                    'Applications',
                    `${formatDate(form.applicationOpensAt)} – ${formatDate(form.applicationClosesAt)}`,
                  ],
                  ['Task duration', `${form.individualTaskDurationDays} days after explicit start`],
                  ['Overall deadline', formatDate(form.overallDeadline)],
                  ['Accepted capacity', form.candidateCount],
                  ['Submission formats', form.allowedSubmissionFormats.join(', ')],
                  ['Compensation', form.isPaid ? form.compensationDetails || 'Paid' : 'Unpaid'],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
              <h3>Evaluation criteria</h3>
              {form.evaluationCriteria.map((c, i) => (
                <p key={i}>
                  {c.name}: {c.maximumMarks} marks · {c.weightage}%
                </p>
              ))}
              <div className="ws-actions">
                <button
                  className="ws-button ws-button-secondary"
                  onClick={() => go('/dashboard/challenges')}
                >
                  Back to challenges
                </button>
                <button className="ws-button" onClick={() => setPreview(false)}>
                  Edit details
                </button>
              </div>
            </Panel>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                save(false);
              }}
            >
              <Panel title="The opportunity" eyebrow="CHALLENGE DETAILS">
                <div className="ws-form-grid">
                  {input('roleTitle', 'Challenge title', {
                    required: true,
                    minLength: 2,
                    maxLength: 150,
                  })}
                  <Select
                    label="Challenge type"
                    value={form.challengeType}
                    disabled={material}
                    onChange={(e) => update('challengeType', e.target.value)}
                    options={['HIRING', 'SKILL_DEVELOPMENT']}
                  />
                  {input('domain', 'Domain', { required: true, minLength: 2, maxLength: 100 })}
                  <Select
                    label="Difficulty"
                    value={form.difficulty}
                    disabled={material}
                    onChange={(e) => update('difficulty', e.target.value)}
                    options={['BEGINNER', 'INTERMEDIATE', 'ADVANCED']}
                  />
                  {input('opportunityType', 'Opportunity type', {
                    required: true,
                    maxLength: 100,
                    disabled: material,
                    placeholder: 'Internship, project, skill development…',
                  })}
                  <Field label="Required skills (comma separated)">
                    <input
                      required
                      disabled={material}
                      value={skillText}
                      onChange={(e) => setSkills(e.target.value)}
                      placeholder="React, Node, Product design"
                    />
                  </Field>
                </div>
                <Field label="Problem statement">
                  <textarea
                    required
                    disabled={material}
                    minLength={20}
                    maxLength={12000}
                    rows={6}
                    value={form.taskDescription}
                    onChange={(e) => update('taskDescription', e.target.value)}
                  />
                </Field>
                <Field label="Expected deliverables">
                  <textarea
                    required
                    disabled={material}
                    minLength={2}
                    maxLength={5000}
                    value={form.expectedDeliverables}
                    onChange={(e) => update('expectedDeliverables', e.target.value)}
                  />
                </Field>
                <div className="ws-form-grid">
                  {input('reference', 'Reference (optional)', { maxLength: 300 })}
                  {input('language', 'Language (optional)', { maxLength: 100 })}
                </div>
                <Field label="Additional information">
                  <textarea
                    maxLength={5000}
                    value={form.extraInformation || ''}
                    onChange={(e) => update('extraInformation', e.target.value)}
                  />
                </Field>
              </Panel>
              <Panel title="Time and participation" eyebrow="SET A FAIR ROADMAP">
                <div className="ws-form-grid">
                  {input('applicationOpensAt', 'Applications open', {
                    type: 'datetime-local',
                    required: true,
                    disabled: material,
                  })}
                  {input('applicationClosesAt', 'Applications close', {
                    type: 'datetime-local',
                    required: true,
                  })}
                  {input('individualTaskDurationDays', 'Individual task duration (days)', {
                    type: 'number',
                    min: 1,
                    max: 365,
                    required: true,
                    disabled: material,
                  })}
                  {input('overallDeadline', 'Overall final deadline', {
                    type: 'datetime-local',
                    required: true,
                  })}
                  {input('candidateCount', 'Maximum accepted participants', {
                    type: 'number',
                    min: 1,
                    max: 100000,
                    required: true,
                    disabled: material,
                  })}
                </div>
                <p>
                  Students apply first. You accept participants before they start. Their timer
                  begins only when they explicitly start, and the full duration must fit before the
                  overall deadline.
                </p>
                <fieldset>
                  <legend>Allowed submission formats</legend>
                  <div className="ws-form-grid">
                    {['LINK', 'PDF', 'TXT', 'ZIP', 'PNG', 'JPG'].map((f) => (
                      <label className="ws-check" key={f}>
                        <input
                          type="checkbox"
                          disabled={material}
                          checked={form.allowedSubmissionFormats.includes(f)}
                          onChange={(e) =>
                            update(
                              'allowedSubmissionFormats',
                              e.target.checked
                                ? [...form.allowedSubmissionFormats, f]
                                : form.allowedSubmissionFormats.filter((x) => x !== f),
                            )
                          }
                        />
                        {f}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <label className="ws-check">
                  <input
                    type="checkbox"
                    disabled={material}
                    checked={form.isPaid}
                    onChange={(e) => update('isPaid', e.target.checked)}
                  />
                  This is a paid opportunity
                </label>
                {form.isPaid &&
                  input('compensationDetails', 'Compensation details', {
                    maxLength: 500,
                    disabled: material,
                  })}
              </Panel>
              <Panel title="How will you evaluate the work?" eyebrow="TRANSPARENT CRITERIA">
                <p>
                  Total weightage must equal 100%. Criteria and deliverables lock once students
                  apply.
                </p>
                {form.evaluationCriteria.map((c, i) => (
                  <div className="ws-criterion" key={i}>
                    <div className="ws-form-grid">
                      <Field
                        label={`Criterion ${i + 1} name`}
                        required
                        disabled={material}
                        maxLength={100}
                        value={c.name}
                        onChange={(e) =>
                          update(
                            'evaluationCriteria',
                            form.evaluationCriteria.map((x, j) =>
                              j === i ? { ...x, name: e.target.value } : x,
                            ),
                          )
                        }
                      />
                      <Field
                        label="Description (optional)"
                        disabled={material}
                        maxLength={1000}
                        value={c.description || ''}
                        onChange={(e) =>
                          update(
                            'evaluationCriteria',
                            form.evaluationCriteria.map((x, j) =>
                              j === i ? { ...x, description: e.target.value } : x,
                            ),
                          )
                        }
                      />
                      <Field
                        label="Maximum marks"
                        type="number"
                        min={0.01}
                        max={10000}
                        step="any"
                        required
                        disabled={material}
                        value={c.maximumMarks}
                        onChange={(e) =>
                          update(
                            'evaluationCriteria',
                            form.evaluationCriteria.map((x, j) =>
                              j === i ? { ...x, maximumMarks: Number(e.target.value) } : x,
                            ),
                          )
                        }
                      />
                      <Field
                        label="Weightage (%)"
                        type="number"
                        min={0.01}
                        max={100}
                        step="any"
                        required
                        disabled={material}
                        value={c.weightage}
                        onChange={(e) =>
                          update(
                            'evaluationCriteria',
                            form.evaluationCriteria.map((x, j) =>
                              j === i ? { ...x, weightage: Number(e.target.value) } : x,
                            ),
                          )
                        }
                      />
                    </div>
                    {!material && form.evaluationCriteria.length > 1 && (
                      <button
                        type="button"
                        className="ws-button ws-button-secondary"
                        onClick={() =>
                          update(
                            'evaluationCriteria',
                            form.evaluationCriteria.filter((_, j) => j !== i),
                          )
                        }
                      >
                        Remove criterion
                      </button>
                    )}
                  </div>
                ))}
                <div className="ws-actions">
                  {!material && (
                    <button
                      type="button"
                      className="ws-button ws-button-secondary"
                      disabled={form.evaluationCriteria.length >= 30}
                      onClick={() =>
                        update('evaluationCriteria', [
                          ...form.evaluationCriteria,
                          { name: '', description: '', maximumMarks: 10, weightage: 0 },
                        ])
                      }
                    >
                      Add criterion
                    </button>
                  )}
                  <strong className={Math.abs(total - 100) > 0.000001 ? 'ws-danger' : ''}>
                    Total: {total}%
                  </strong>
                </div>
              </Panel>
              <Feedback error={action.error} message={action.message} />
              {material && (
                <Feedback message="Published material requirements are read-only here. You may correct the title, domain, references and other minor information, or extend deadlines." />
              )}
              <div className="ws-actions">
                <button
                  type="submit"
                  className="ws-button"
                  disabled={action.busy || Math.abs(total - 100) > 0.000001}
                >
                  {action.busy ? 'Saving…' : material ? 'Save corrections' : 'Save draft'}
                </button>
                {(!id || form.status === 'DRAFT') && (
                  <button
                    type="button"
                    className="ws-button ws-button-secondary"
                    disabled={action.busy || Math.abs(total - 100) > 0.000001}
                    onClick={(e) => {
                      if (e.currentTarget.form.reportValidity()) setConfirm(true);
                    }}
                  >
                    Save & publish
                  </button>
                )}
                <button
                  type="button"
                  className="ws-button ws-button-secondary"
                  onClick={() => go('/dashboard/challenges')}
                >
                  Cancel
                </button>
              </div>
            </form>
          )
        }
      </Resource>
      {confirm && (
        <Confirm
          title="Publish this challenge?"
          busy={action.busy}
          onCancel={() => setConfirm(false)}
          onConfirm={() => save(true)}
        >
          <p>
            Students can apply during your application window. Material requirements become locked
            once applications exist.
          </p>
        </Confirm>
      )}
    </>
  );
}
export function ChallengeList({ go }) {
  const state = useResource('/company/challenges'),
    action = useAction();
  const [filter, setFilter] = useState('ALL'),
    [search, setSearch] = useState(''),
    [confirm, setConfirm] = useState(null),
    [announcement, setAnnouncement] = useState('');
  async function perform() {
    await action.run(async () => {
      await mutate(
        `/company/challenges/${confirm.id}/${confirm.action}`,
        confirm.action === 'announcements' ? { message: announcement } : undefined,
      );
      setConfirm(null);
      setAnnouncement('');
      state.refresh();
    }, 'Challenge updated.');
  }
  return (
    <>
      <PageTitle
        title="Good work starts with a clear challenge."
        description="Publish purposeful tasks. Find people through what they can do."
        action={
          <button className="ws-button" onClick={() => go('/dashboard/challenges/new')}>
            Create challenge
          </button>
        }
      />
      <div className="ws-filter-bar">
        <Field
          label="Search challenges"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Select
          label="Status"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          options={[
            ['ALL', 'All statuses'],
            'ACTIVE',
            'EXPIRED',
            'DRAFT',
            'PUBLISHED',
            'PAUSED',
            'CLOSED',
            'SUSPENDED',
            'ARCHIVED',
          ]}
        />
      </div>
      <Feedback error={action.error} message={action.message} />
      <Resource state={state}>
        {(d) => {
          const rows = d.challenges.filter(
            (c) =>
              (filter === 'ALL' ||
                (filter === 'ACTIVE'
                  ? c.isActive
                  : filter === 'EXPIRED'
                    ? c.isExpired
                    : c.status === filter)) &&
              c.roleTitle.toLowerCase().includes(search.toLowerCase()),
          );
          return (
            <Panel title="Your challenges">
              {rows.length ? (
                <div
                  className="ws-table-wrap"
                  tabIndex={0}
                  role="region"
                  aria-label="Scrollable results table"
                >
                  <table className="ws-table">
                    <thead>
                      <tr>
                        <th>Challenge</th>
                        <th>Status</th>
                        <th>Applications</th>
                        <th>Window closes</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((c) => (
                        <tr key={c.id}>
                          <td>
                            <strong>{c.roleTitle}</strong>
                            {c.closedBy && <p>Closed by {c.closedBy === 'ADMIN' ? 'OSF administration' : c.closedBy}: {c.closedReason}</p>}
                            <p>
                              {c.domain} · {label(c.challengeType || 'HIRING')}
                            </p>
                          </td>
                          <td>
                            <Badge
                              value={c.status === 'PUBLISHED' && c.isExpired ? 'EXPIRED' : c.status}
                            />
                          </td>
                          <td>
                            {c.applicationCount || 0}
                            <p>Capacity {c.candidateCount ?? 'Not set'}</p>
                          </td>
                          <td>{formatDate(c.applicationClosesAt)}</td>
                          <td>
                            <details>
                              <summary>Manage challenge</summary>
                              <div className="ws-actions">
                                <button onClick={() => go(`/dashboard/challenges/${c.id}/preview`)}>
                                  Preview
                                </button>
                                {['DRAFT', 'PUBLISHED', 'PAUSED'].includes(c.status) && (
                                  <button onClick={() => go(`/dashboard/challenges/${c.id}/edit`)}>
                                    Edit / extend
                                  </button>
                                )}
                                <button
                                  onClick={() => go(`/dashboard/challenges/${c.id}/applicants`)}
                                >
                                  Applicants
                                </button>
                                <a href={`/api/company/challenges/${c.id}/results.csv`} download>
                                  Export results
                                </a>
                                {[
                                  ['DRAFT', 'publish'],
                                  ['PUBLISHED', 'pause'],
                                  ['PAUSED', 'resume'],
                                ]
                                  .filter(([s]) => s === c.status)
                                  .map(([, a]) => (
                                    <button
                                      key={a}
                                      onClick={() =>
                                        setConfirm({ id: c.id, action: a, title: c.roleTitle })
                                      }
                                    >
                                      {label(a)}
                                    </button>
                                  ))}
                                {['PUBLISHED', 'PAUSED'].includes(c.status) && (
                                  <button
                                    onClick={() =>
                                      setConfirm({ id: c.id, action: 'close', title: c.roleTitle })
                                    }
                                  >
                                    Close
                                  </button>
                                )}
                                {['DRAFT', 'PUBLISHED', 'PAUSED', 'CLOSED'].includes(c.status) && (
                                  <button
                                    onClick={() =>
                                      setConfirm({
                                        id: c.id,
                                        action: 'archive',
                                        title: c.roleTitle,
                                      })
                                    }
                                  >
                                    Archive
                                  </button>
                                )}
                                {c.status !== 'SUSPENDED' && (
                                  <button
                                    onClick={() =>
                                      setConfirm({
                                        id: c.id,
                                        action: 'announcements',
                                        title: c.roleTitle,
                                      })
                                    }
                                  >
                                    Announcement
                                  </button>
                                )}
                              </div>
                            </details>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <Empty title="Your next challenge belongs here">
                  Create a draft to set expectations and invite student applications.
                </Empty>
              )}
            </Panel>
          );
        }}
      </Resource>
      {confirm && (
        <Confirm
          title={
            confirm.action === 'announcements'
              ? 'Publish an announcement?'
              : `${label(confirm.action)} this challenge?`
          }
          busy={action.busy}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            if (confirm.action !== 'announcements' || announcement.trim().length >= 2) perform();
          }}
        >
          <p>{confirm.title}</p>
          {confirm.action === 'announcements' ? (
            <Field label="Announcement to participants">
              <textarea
                required
                minLength={2}
                maxLength={2000}
                value={announcement}
                onChange={(e) => setAnnouncement(e.target.value)}
              />
            </Field>
          ) : (
            <p>
              {confirm.action === 'pause'
                ? 'New applications stop; existing participants can continue.'
                : confirm.action === 'close'
                  ? 'New applications stop permanently; existing accepted participants can finish.'
                  : confirm.action === 'archive'
                    ? 'This ends new participation. Existing work is preserved.'
                    : 'The change takes effect after the server confirms it.'}
            </p>
          )}
          <Feedback error={action.error} />
        </Confirm>
      )}
    </>
  );
}
export function ApplicantList({ id, go }) {
  const [search, setSearch] = useState(''),
    [status, setStatus] = useState(''),
    [evaluated, setEvaluated] = useState(''),
    [reason, setReason] = useState(''),
    [confirm, setConfirm] = useState(null);
  const query = new URLSearchParams({
      ...(search && { search }),
      ...(status && { status }),
      ...(evaluated && { evaluated }),
    }),
    state = useResource(`/company/challenges/${id}/applications?${query}`),
    challenge = useResource(`/company/challenges/${id}`),
    ranking = useResource(`/company/challenges/${id}/rankings`),
    action = useAction();
  const ranks = new Map(ranking.data?.rankings.map((r) => [r.application_id, r.rank]) || []);
  async function decide() {
    await action.run(async () => {
      await mutate(`/company/applications/${confirm.id}/${confirm.action}`, { reason });
      setConfirm(null);
      setReason('');
      state.refresh();
      challenge.refresh();
    }, 'Application updated.');
  }
  return (
    <>
      <PageTitle
        title={challenge.data?.challenge.roleTitle || 'Challenge applicants'}
        description={`Accepted ${challenge.data?.challenge.acceptedCount || 0} / ${challenge.data?.challenge.candidateCount || '…'} · Acceptance reserves a participant slot.`}
        action={
          <button
            className="ws-button ws-button-secondary"
            onClick={() => go('/dashboard/challenges')}
          >
            All challenges
          </button>
        }
      />
      <div className="ws-filter-bar">
        <Field
          label="Search student name"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Select
          label="Application status"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          options={[
            ['', 'All statuses'],
            'PENDING',
            'ACCEPTED',
            'IN_PROGRESS',
            'SUBMITTED',
            'REJECTED',
            'WITHDRAWN',
            'EXPIRED',
          ]}
        />
        <Select
          label="Evaluation"
          value={evaluated}
          onChange={(e) => setEvaluated(e.target.value)}
          options={[
            ['', 'All submissions'],
            ['true', 'Evaluated'],
            ['false', 'Unevaluated'],
          ]}
        />
      </div>
      <Feedback error={action.error} message={action.message} />
      <Resource state={state}>
        {(d) => (
          <Panel title="People behind the applications">
            {d.applications.length ? (
              <div
                className="ws-table-wrap"
                tabIndex={0}
                role="region"
                aria-label="Scrollable results table"
              >
                <table className="ws-table">
                  <thead>
                    <tr>
                      <th>Student</th>
                      <th>Status</th>
                      <th>Deadline</th>
                      <th>Score / rank</th>
                      <th>Decision</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.applications.map((a) => (
                      <tr key={a.id}>
                        <td>
                          <strong>{a.fullName}</strong>
                          <div className="ws-chip-list">
                            {a.skills.slice(0, 4).map((s) => (
                              <span className="ws-chip" key={s}>
                                {s}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td>
                          <Badge value={a.status} />
                        </td>
                        <td>{formatDate(a.individualDeadline)}</td>
                        <td>
                          {a.weightedTotal != null
                            ? `${a.weightedTotal}/100 · #${ranks.get(a.id) || '—'}`
                            : label(a.evaluationStatus) || 'Not evaluated'}
                        </td>
                        <td>
                          <Badge value={a.outcome} />
                        </td>
                        <td>
                          <button onClick={() => go(`/dashboard/applications/${a.id}`)}>
                            Review application
                          </button>
                          {a.status === 'PENDING' && (
                            <div className="ws-actions">
                              <button
                                disabled={action.busy}
                                onClick={() =>
                                  setConfirm({ id: a.id, action: 'accept', name: a.fullName })
                                }
                              >
                                Accept
                              </button>
                              <button
                                disabled={action.busy}
                                onClick={() =>
                                  setConfirm({ id: a.id, action: 'reject', name: a.fullName })
                                }
                              >
                                Reject
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty title="No applications match this view">
                Try a different filter, or wait for students to apply.
              </Empty>
            )}
          </Panel>
        )}
      </Resource>
      {confirm && (
        <Confirm
          title={`${label(confirm.action)} ${confirm.name}?`}
          busy={action.busy}
          onCancel={() => setConfirm(null)}
          onConfirm={decide}
        >
          {confirm.action === 'accept' ? (
            <p>
              This reserves one accepted participant slot. The student's timer starts only when they
              choose to start.
            </p>
          ) : (
            <Field label="Rejection reason (optional)">
              <textarea
                maxLength={2000}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </Field>
          )}
          <Feedback error={action.error} />
        </Confirm>
      )}
    </>
  );
}
export function ApplicationReview({ id, go }) {
  const state = useResource(`/company/applications/${id}`),
    review = useResource(`/company/applications/${id}/evaluation`),
    action = useAction();
  const [challenge, setChallenge] = useState(null),
    [scores, setScores] = useState({}),
    [feedback, setFeedback] = useState(''),
    [notes, setNotes] = useState(''),
    [outcome, setOutcome] = useState('SHORTLISTED'),
    [candidateNotes, setCandidateNotes] = useState(''),
    [confirm, setConfirm] = useState(null),
    [now, setNow] = useState(Date.now());
  useEffect(() => {
    let active = true;
    const c = state.data?.application.challengeId;
    if (c)
      request(`/company/challenges/${c}`)
        .then((d) => {
          if (active) setChallenge(d.challenge);
        })
        .catch(() => {});
    return () => {
      active = false;
    };
  }, [state.data?.application.challengeId]);
  useEffect(() => {
    const e = review.data?.evaluation;
    if (e) {
      setScores(Object.fromEntries((e.scores || []).map((s) => [s.criterionId, s.marks])));
      setFeedback(e.feedback || '');
      setNotes(e.internal_notes || '');
    }
  }, [review.data]);
  useEffect(() => {
    const a = state.data?.application;
    if (a) {
      setOutcome(a.outcome || 'SHORTLISTED');
      setCandidateNotes(a.candidateNotes || '');
    }
  }, [state.data?.application.id]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const rubric = challenge?.evaluationCriteria || [],
    published = review.data?.evaluation?.publication_status === 'PUBLISHED';
  const total = rubric.reduce(
    (s, c) => s + ((Number(scores[c.id]) || 0) / c.maximumMarks) * c.weightage,
    0,
  );
  const body = () => ({
    scores: Object.entries(scores)
      .filter(([, v]) => v !== '')
      .map(([criterionId, marks]) => ({ criterionId, marks: Number(marks) })),
    feedback,
    internalNotes: notes,
  });
  async function save(final) {
    await action.run(
      async () => {
        await mutate(
          `/company/applications/${id}/evaluation${final ? '/publish' : ''}`,
          body(),
          final ? 'POST' : 'PUT',
        );
        state.refresh();
        review.refresh();
        setConfirm(null);
      },
      final ? 'Evaluation published. It can no longer be changed.' : 'Evaluation draft saved.',
    );
  }
  return (
    <>
      <PageTitle
        title={state.data?.application.student.fullName || 'Application review'}
        description="Evaluate the work with the criteria students saw before they applied."
        action={
          <button
            className="ws-button ws-button-secondary"
            onClick={() =>
              go(
                challenge
                  ? `/dashboard/challenges/${challenge.id}/applicants`
                  : '/dashboard/challenges',
              )
            }
          >
            Back to applicants
          </button>
        }
      />
      <Feedback error={action.error} message={action.message} />
      <Resource state={state}>
        {(d) => {
          const a = d.application,
            canEvaluate =
              challenge?.status !== 'SUSPENDED' &&
              a.status === 'SUBMITTED' &&
              a.submission?.submittedAt &&
              Date.parse(a.individualDeadline) <= now;
          return (
            <>
              <div className="ws-detail-grid">
                <div>
                  <Panel title="Participation & submission">
                    <Badge value={a.status} />
                    <dl className="ws-read-rows">
                      {[
                        ['Challenge', challenge?.roleTitle || 'Loading…'],
                        ['Applied', formatDate(a.appliedAt)],
                        ['Individual deadline', formatDate(a.individualDeadline)],
                        ['Submitted', formatDate(a.submission?.submittedAt)],
                      ].map(([k, v]) => (
                        <div key={k}>
                          <dt>{k}</dt>
                          <dd>{v}</dd>
                        </div>
                      ))}
                    </dl>
                    {a.submission ? (
                      <>
                        <p style={{ whiteSpace: 'pre-wrap' }}>
                          {a.submission.supportingInformation}
                        </p>
                        <div className="ws-actions">
                          {[
                            ['Repository', a.submission.githubUrl],
                            ['Live project', a.submission.deployedUrl],
                          ]
                            .filter(([, v]) => v)
                            .map(([k, v]) => (
                              <a
                                key={k}
                                className="ws-button ws-button-secondary"
                                href={v}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                {k}
                              </a>
                            ))}
                          {a.submission.file && (
                            <a
                              className="ws-button ws-button-secondary"
                              href={`/api/company/applications/${id}/file`}
                              download
                            >
                              Download submission
                            </a>
                          )}
                        </div>
                      </>
                    ) : (
                      <Empty title="No submitted work yet">
                        Private drafts are not visible to the company.
                      </Empty>
                    )}
                  </Panel>
                  <Panel
                    title="Criteria evaluation"
                    action={published ? <Badge value="PUBLISHED" /> : null}
                  >
                    {!canEvaluate && !published && (
                      <Feedback message="Evaluation opens only after the individual deadline, once the participant has submitted work." />
                    )}
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        save(false);
                      }}
                    >
                      {rubric.map((c) => (
                        <div className="ws-criterion" key={c.id}>
                          <Field
                            label={`${c.name} · maximum ${c.maximumMarks} marks · ${c.weightage}% weight`}
                            type="number"
                            min={0}
                            max={c.maximumMarks}
                            step="any"
                            disabled={!canEvaluate || published}
                            value={scores[c.id] ?? ''}
                            onChange={(e) => setScores((s) => ({ ...s, [c.id]: e.target.value }))}
                          />
                          {c.description && <p>{c.description}</p>}
                        </div>
                      ))}
                      <p>
                        <strong>Weighted total: {Math.round(total * 100) / 100} / 100</strong>
                      </p>
                      <Field label="Student-visible feedback">
                        <textarea
                          disabled={!canEvaluate || published}
                          maxLength={5000}
                          value={feedback}
                          onChange={(e) => setFeedback(e.target.value)}
                        />
                      </Field>
                      <Field label="Company-only internal evaluation notes">
                        <textarea
                          disabled={!canEvaluate || published}
                          maxLength={5000}
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                        />
                      </Field>
                      {!published && (
                        <div className="ws-actions">
                          <button
                            type="submit"
                            className="ws-button ws-button-secondary"
                            disabled={!canEvaluate || action.busy}
                          >
                            Save evaluation draft
                          </button>
                          <button
                            type="button"
                            className="ws-button"
                            disabled={
                              !canEvaluate ||
                              action.busy ||
                              rubric.some((c) => scores[c.id] == null || scores[c.id] === '')
                            }
                            onClick={() => setConfirm('evaluation')}
                          >
                            Publish final evaluation
                          </button>
                        </div>
                      )}
                    </form>
                  </Panel>
                </div>
                <div>
                  <Panel title="Skills & previous work">
                    <div className="ws-chip-list">
                      {a.student.skills.map((s) => (
                        <span className="ws-chip" key={s}>
                          {s}
                        </span>
                      ))}
                    </div>
                    {a.student.projects.map((p) => (
                      <div key={p.id} className="ws-list-item">
                        <div>
                          <h3>{p.title}</h3>
                          <p>{p.description}</p>
                          {p.projectUrl && (
                            <a href={p.projectUrl} target="_blank" rel="noopener noreferrer">
                              View project
                            </a>
                          )}
                        </div>
                      </div>
                    ))}
                    <p>
                      Contact details, education and resumes require the separate consent process.
                    </p>
                  </Panel>
                  <Panel title="Candidate decision">
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        setConfirm('decision');
                      }}
                    >
                      <Select
                        label="Manual outcome"
                        value={outcome}
                        onChange={(e) => setOutcome(e.target.value)}
                        options={['SHORTLISTED', 'SELECTED', 'NOT_SELECTED']}
                      />
                      <Field label="Internal candidate notes">
                        <textarea
                          maxLength={5000}
                          value={candidateNotes}
                          onChange={(e) => setCandidateNotes(e.target.value)}
                        />
                      </Field>
                      <button
                        className="ws-button"
                        disabled={
                          a.status !== 'SUBMITTED' || !canEvaluate || !published || action.busy
                        }
                      >
                        Save decision
                      </button>
                    </form>
                    <p>
                      Candidate decisions unlock after the effective submission deadline and a
                      published evaluation. Ranking never selects candidates automatically.
                    </p>
                    <button
                      className="ws-button ws-button-secondary"
                      onClick={() => go(`/dashboard/privacy/${a.student.id}`)}
                    >
                      Request private information
                    </button>
                    <p>Only selected hiring candidates are eligible.</p>
                  </Panel>
                </div>
              </div>
            </>
          );
        }}
      </Resource>
      {confirm && (
        <Confirm
          title={
            confirm === 'evaluation' ? 'Publish immutable evaluation?' : 'Save candidate decision?'
          }
          busy={action.busy}
          onCancel={() => setConfirm(null)}
          onConfirm={() =>
            confirm === 'evaluation'
              ? save(true)
              : action.run(async () => {
                  await mutate(`/company/applications/${id}/decision`, {
                    outcome,
                    internalNotes: candidateNotes,
                  });
                  setConfirm(null);
                  state.refresh();
                }, 'Candidate decision saved.')
          }
        >
          <p>
            {confirm === 'evaluation'
              ? 'The participant will see the published score and feedback. Internal notes remain private. Published evaluations cannot be edited.'
              : `The participant will be notified of: ${label(outcome)}.`}
          </p>
          <Feedback error={action.error} />
        </Confirm>
      )}
    </>
  );
}
