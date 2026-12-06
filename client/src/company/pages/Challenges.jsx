import React, { useRef, useState } from 'react';
import { useResource, mutate, formatDate, label } from '../../workspace/api.js';
import { useAction } from '../../workspace/UI.jsx';
import {
  ActionsMenu,
  Avatar,
  ConfirmDialog,
  Drawer,
  EmptyState,
  Icon,
  PageStrip,
  Region,
  SeverityBadge,
  StatusPill,
  Toast,
  rowKeys,
  timeLeft,
  useSlashSearch,
  StateNoResults,
} from '../ui/kit.jsx';
import { effects, lifecycle } from '../ui/severity.js';

const STATUSES = [
  'ACTIVE',
  'EXPIRED',
  'DRAFT',
  'PUBLISHED',
  'PAUSED',
  'CLOSED',
  'SUSPENDED',
  'ARCHIVED',
];
const SORTS = {
  newest: ['Newest first', null],
  title: ['Title A to Z', (a, b) => a.roleTitle.localeCompare(b.roleTitle)],
  deadline: [
    'Deadline soonest',
    (a, b) => Date.parse(a.overallDeadline) - Date.parse(b.overallDeadline),
  ],
  applications: [
    'Most applications',
    (a, b) => (b.applicationCount || 0) - (a.applicationCount || 0),
  ],
};
const shown = (c) => (c.status === 'PUBLISHED' && c.isExpired ? 'EXPIRED' : c.status);

function Deadline({ value }) {
  const left = timeLeft(value);
  return (
    <span>
      {formatDate(value)}
      <small className={`cp-cell-sub ${left.level ? `cp-urgent-${left.level}` : ''}`}>
        {left.level && '⚠ '}
        {left.text}
      </small>
    </span>
  );
}

export default function Challenges({ go }) {
  const state = useResource('/company/challenges'),
    action = useAction();
  const [filter, setFilter] = useState('ALL'),
    [search, setSearch] = useState(''),
    [sort, setSort] = useState('newest'),
    [open, setOpen] = useState(null),
    [confirm, setConfirm] = useState(null),
    [announcement, setAnnouncement] = useState('');
  const searchBox = useRef(null);
  useSlashSearch(searchBox);
  const all = state.data?.challenges || [];
  const rows = all
    .filter(
      (c) =>
        (filter === 'ALL' ||
          (filter === 'ACTIVE'
            ? c.isActive
            : filter === 'EXPIRED'
              ? c.isExpired
              : c.status === filter)) &&
        c.roleTitle.toLowerCase().includes(search.toLowerCase()),
    )
    .sort(SORTS[sort][1] || (() => 0));
  const filtered = filter !== 'ALL' || search;
  const clear = () => {
    setFilter('ALL');
    setSearch('');
  };
  const run = (c, key) => {
    if (key === 'edit') return go(`/dashboard/challenges/${c.id}/edit`);
    setOpen(null);
    setAnnouncement('');
    action.clear();
    setConfirm({ id: c.id, action: key, title: c.roleTitle });
  };
  async function perform() {
    await action.run(
      async () => {
        await mutate(
          `/company/challenges/${confirm.id}/${confirm.action}`,
          confirm.action === 'announcements' ? { message: announcement } : undefined,
        );
        setConfirm(null);
        setAnnouncement('');
        state.refresh();
      },
      confirm.action === 'close' ? 'Challenge closed.' : 'Challenge updated.',
    );
  }
  const menuItems = (c) => [
    {
      key: 'preview',
      label: 'Preview',
      ok: true,
      run: () => go(`/dashboard/challenges/${c.id}/preview`),
    },
    ...lifecycle(c.status).map((a) => ({ ...a, run: () => run(c, a.key) })),
    {
      key: 'announcements',
      label: 'Announcement',
      ok: c.status !== 'SUSPENDED',
      why: 'Suspended challenges cannot post announcements.',
      run: () => run(c, 'announcements'),
    },
  ];
  const closeItem = (c) => lifecycle(c.status).find((a) => a.key === 'close');
  const closeButton = (c, size = '') => {
    const item = closeItem(c);
    return (
      <button
        type="button"
        className={`cp-btn cp-btn-danger-outline ${size}`}
        aria-disabled={!item.ok || undefined}
        title={item.ok ? 'Close this challenge' : item.why}
        onClick={(e) => {
          e.stopPropagation();
          if (item.ok) run(c, 'close');
        }}
      >
        Close
      </button>
    );
  };
  const count = (s) => all.filter((c) => c.status === s).length;
  return (
    <>
      <PageStrip
        title="Challenges"
        description="Publish purposeful tasks and manage every challenge from one place."
        accent="#2b5fa8"
        counters={[
          ['Published', count('PUBLISHED')],
          ['Not published', count('DRAFT')],
          ['Paused', count('PAUSED')],
          ['Closed', count('CLOSED')],
        ]}
        action={
          <button
            type="button"
            className="cp-btn cp-btn-primary"
            onClick={() => go('/dashboard/challenges/new')}
          >
            <Icon name="plus" size={16} /> New challenge
          </button>
        }
      />
      <Toast error={!confirm && action.error} message={action.message} clear={action.clear} />
      <div>
        <div className="cp-toolbar" role="search">
          <label>
            Search challenges <small>Press / to focus</small>
            <input ref={searchBox} value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          <label>
            Status
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="ALL">All statuses</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {label(s)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Sort by
            <select value={sort} onChange={(e) => setSort(e.target.value)}>
              {Object.entries(SORTS).map(([k, [name]]) => (
                <option key={k} value={k}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <span className="cp-count" aria-live="polite">
            {rows.length} of {all.length} challenges
          </span>
        </div>
        <div className="cp-tablebox">
          <Region state={state}>
            {() =>
              rows.length ? (
                <div className="cp-table-wrap">
                  <table className="cp-table">
                    <caption className="cp-sr">
                      Your challenges. Use the arrow keys to move between rows and Enter to open
                      details.
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">Challenge</th>
                        <th scope="col">Status</th>
                        <th scope="col">Applications</th>
                        <th scope="col">Window closes</th>
                        <th scope="col">Final deadline</th>
                        <th scope="col">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((c, i) => (
                        <tr
                          key={c.id}
                          data-row
                          tabIndex={i === 0 ? 0 : -1}
                          aria-selected={open?.id === c.id}
                          onClick={() => setOpen(c)}
                          onKeyDown={rowKeys(() => setOpen(c))}
                          onFocus={(e) => e.currentTarget.setAttribute('tabindex', '0')}
                          onBlur={(e) => i && e.currentTarget.setAttribute('tabindex', '-1')}
                        >
                          <td data-label="Challenge">
                            <strong>{c.roleTitle}</strong>
                            <small className="cp-cell-sub">
                              {c.domain} · {label(c.challengeType || 'HIRING')}
                            </small>
                            {c.closedBy === 'ADMIN' && (
                              <span className="cp-marker">
                                <SeverityBadge level="high" text="Closed by admin" />
                                <small>{`Closed by OSF administration: ${c.closedReason}`}</small>
                              </span>
                            )}
                          </td>
                          <td data-label="Status">
                            <StatusPill kind="challenge" value={shown(c)} />
                          </td>
                          <td data-label="Applications">
                            {c.applicationCount || 0}
                            <small className="cp-cell-sub">
                              Capacity {c.candidateCount ?? 'not set'}
                            </small>
                          </td>
                          <td data-label="Window closes">{formatDate(c.applicationClosesAt)}</td>
                          <td data-label="Final deadline">
                            <Deadline value={c.overallDeadline} />
                          </td>
                          <td data-label="Actions" onClick={(e) => e.stopPropagation()}>
                            <span className="cp-rowactions">
                              <button
                                type="button"
                                className="cp-btn cp-btn-secondary cp-btn-sm"
                                onClick={() => go(`/dashboard/challenges/${c.id}/applicants`)}
                              >
                                Applicants
                              </button>
                              {closeButton(c, 'cp-btn-sm')}
                              <ActionsMenu items={menuItems(c)} />
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : filtered ? (
                <StateNoResults
                  what="challenges"
                  search={search}
                  filters={[{ label: 'Status', value: filter !== 'ALL' && label(filter) }]}
                  onClearSearch={() => setSearch('')}
                  onClearFilters={clear}
                />
              ) : (
                <EmptyState title="No challenges yet">
                  <button
                    type="button"
                    className="cp-btn cp-btn-primary"
                    onClick={() => go('/dashboard/challenges/new')}
                  >
                    Create your first challenge
                  </button>
                </EmptyState>
              )
            }
          </Region>
        </div>
      </div>
      {open && (
        <Drawer title={open.roleTitle} onClose={() => setOpen(null)}>
          <p className="cp-actions">
            <StatusPill kind="challenge" value={shown(open)} />
            {open.closedBy === 'ADMIN' && <SeverityBadge level="high" text="Closed by admin" />}
          </p>
          {open.closedBy === 'ADMIN' && <p>Reason: {open.closedReason}</p>}
          <dl className="cp-facts">
            <div>
              <dt>Domain</dt>
              <dd>{open.domain}</dd>
            </div>
            <div>
              <dt>Type</dt>
              <dd>{label(open.challengeType || 'HIRING')}</dd>
            </div>
            <div>
              <dt>Applications</dt>
              <dd>
                {open.applicationCount || 0} of {open.candidateCount ?? 'not set'}
              </dd>
            </div>
            <div>
              <dt>Accepted</dt>
              <dd>{open.acceptedCount || 0}</dd>
            </div>
            <div>
              <dt>Window closes</dt>
              <dd>{formatDate(open.applicationClosesAt)}</dd>
            </div>
            <div>
              <dt>Final deadline</dt>
              <dd>
                <Deadline value={open.overallDeadline} />
              </dd>
            </div>
          </dl>
          <h3>What you can do now</h3>
          <ul className="cp-timeline">
            {[...menuItems(open)].map((a) => (
              <li key={a.key}>
                <button
                  type="button"
                  className={`cp-btn cp-btn-sm ${a.key === 'close' ? 'cp-btn-danger-outline' : 'cp-btn-secondary'}`}
                  aria-disabled={!a.ok || undefined}
                  onClick={() => a.ok && a.run()}
                >
                  {a.label}
                </button>
                {!a.ok && <small className="cp-cell-sub">{a.why}</small>}
              </li>
            ))}
          </ul>
        </Drawer>
      )}
      {confirm && (
        <ConfirmDialog
          title={
            confirm.action === 'announcements'
              ? 'Post an announcement?'
              : `${label(confirm.action)} this challenge?`
          }
          busy={action.busy}
          danger={['close', 'archive'].includes(confirm.action)}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            if (confirm.action !== 'announcements' || announcement.trim().length >= 2) perform();
          }}
        >
          <p>
            <strong>{confirm.title}</strong>
          </p>
          {confirm.action === 'announcements' ? (
            <label className="cp-field">
              <span>Announcement to participants</span>
              <textarea
                required
                minLength={2}
                maxLength={2000}
                value={announcement}
                onChange={(e) => setAnnouncement(e.target.value)}
              />
              <small className="cp-hint">
                {announcement.length} / 2000. Students who applied are notified.
              </small>
            </label>
          ) : (
            <p>{effects[confirm.action]} Students who applied are notified.</p>
          )}
          {action.error && <p role="alert">{action.error.message}</p>}
        </ConfirmDialog>
      )}
    </>
  );
}
