import React, { useEffect, useState } from 'react';
import { useResource, label } from '@osf/client/workspace/api.js';
import { Card, EmptyState, Icon, Region, SeverityBadge, timeAgo } from '../ui/kit.jsx';
import { AreaChart, BarChart, Donut, Sparkline } from '../ui/charts/Charts.jsx';
import { stateOf } from '../ui/severity.js';
import { formatDate } from '@osf/client/workspace/api.js';

const RANK = ['critical', 'high', 'warning', 'partial', 'info', 'success'];

function useCountUp(target) {
  const [value, setValue] = useState(target);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return setValue(target);
    let frame;
    const start = performance.now();
    const tick = (now) => {
      const done = Math.min(1, (now - start) / 600);
      setValue(Math.round(target * done));
      if (done < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return value;
}

function Kpi({ name, value, icon, tone, gold, onClick, children }) {
  const shown = useCountUp(Number(value) || 0);
  const Tag = onClick ? 'button' : 'article';
  return (
    <Tag className={`ap-kpi ${gold ? 'ap-kpi-gold' : ''}`} onClick={onClick}>
      <span>
        <span className={`ap-chip-icon ap-badge ap-${tone}`}>
          <Icon name={icon} size={16} />
        </span>
        {name}
      </span>
      <strong>{shown}</strong>
      {children}
    </Tag>
  );
}

const byStatus = (rows, kind, field, values) =>
  values.map((v) => ({
    name: stateOf(kind, v).text,
    level: stateOf(kind, v).level,
    value: rows.filter((r) => (r[field] || values[0]) === v).length,
  }));

export default function Overview({ go }) {
  const [from, setFrom] = useState(''),
    [to, setTo] = useState('');
  const invalid = Boolean(from && to && from > to);
  const query = invalid
    ? ''
    : new URLSearchParams({ ...(from && { from }), ...(to && { to }) }).toString();
  const state = useResource(`/admin/dashboard?${query}`),
    evaluationOverview = useResource('/admin/dashboard/evaluation-overview'),
    companies = useResource('/admin/companies'),
    challenges = useResource('/admin/challenges'),
    requests = useResource('/admin/private-data-requests');
  const inRange = (r) =>
    invalid ||
    ((!from || String(r.created_at).slice(0, 10) >= from) &&
      (!to || String(r.created_at).slice(0, 10) <= to));
  const trend = (rows) => (rows || []).map((x) => ({ name: x._id, value: x.count }));
  const todo = [
    ...(companies.data?.companies || [])
      .map((c) => ({ ...c, approval_status: c.approval_status || 'PENDING_APPROVAL' }))
      .filter((c) => ['PENDING_APPROVAL', 'UNDER_REVIEW'].includes(c.approval_status))
      .map((c) => ({
        id: c._id,
        title: c.company_name,
        ...stateOf('company', c.approval_status),
        action: 'Review',
        path: `/admin/companies/${c._id}`,
      })),
    ...(requests.data?.requests || [])
      .filter((p) => ['PENDING_ADMIN', 'CONSENTED'].includes(p.status))
      .map((p) => ({
        id: p.id,
        title: `Private-data request from ${p.companyName}`,
        ...stateOf('request', p.status),
        action: 'Open',
        path: '/admin/privacy',
      })),
  ].sort((a, b) => RANK.indexOf(a.level) - RANK.indexOf(b.level));
  return (
    <>
      <header className="ap-banner">
        <div>
          <h1>A clear view of OSF.</h1>
          <p>Review applications, protect member privacy, and keep the platform healthy.</p>
        </div>
        <div className="ap-banner-row">
          <label>
            <span>From</span>
            <input
              type="date"
              value={from}
              max={to || undefined}
              onChange={(e) => setFrom(e.target.value)}
            />
          </label>
          <label>
            <span>To</span>
            <input
              type="date"
              value={to}
              min={from || undefined}
              onChange={(e) => setTo(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="ap-btn ap-btn-gold"
            onClick={() => go('/admin/companies')}
          >
            Review companies
          </button>
        </div>
        {invalid && <p role="alert">“From” must be on or before “To”. Showing all dates.</p>}
      </header>
      <Region state={state}>
        {(d) => (
          <>
            <Region state={evaluationOverview}>
              {(overview) => (
                <>
                  <div className="ap-kpis ws-kpis" aria-label="Action queues">
                    <Kpi
                      name="Pending company reviews"
                      value={d.pendingCompanyApprovals}
                      icon="triangle"
                      tone="warning"
                      gold={d.pendingCompanyApprovals > 0}
                      onClick={() => go('/admin/companies')}
                    />
                    <Kpi
                      name="New submissions"
                      value={overview.counts.newSubmissions}
                      icon="inbox"
                      tone="info"
                      onClick={() => go('/admin/evaluations?status=SUBMITTED')}
                    />
                    <Kpi
                      name="Under review"
                      value={overview.counts.underReview}
                      icon="check"
                      tone="warning"
                      onClick={() => go('/admin/evaluations?status=UNDER_REVIEW')}
                    />
                    <Kpi
                      name="Awaiting cross-question reply"
                      value={overview.counts.awaitingCrossQuestionReply}
                      icon="alert"
                      tone="partial"
                      onClick={() => go('/admin/evaluations?status=CROSS_QUESTIONING')}
                    />
                    <Kpi
                      name="Shortlisted"
                      value={overview.counts.shortlisted}
                      icon="flag"
                      tone="success"
                      onClick={() => go('/admin/evaluations?status=SHORTLISTED')}
                    />
                    {overview.counts.pendingCompanyRequests != null && (
                      <Kpi
                        name="Pending company requests"
                        value={overview.counts.pendingCompanyRequests}
                        icon="lock"
                        tone="warning"
                        onClick={() => go('/admin/privacy')}
                      />
                    )}
                  </div>
                  <div className="ap-totals-strip" aria-label="Platform totals">
                    <div className="ap-total-item">
                      <span>Companies</span>
                      <strong>{d.totalCompanies}</strong>
                    </div>
                    <div className="ap-total-item">
                      <span>Students</span>
                      <strong>{d.totalStudents}</strong>
                    </div>
                    <div className="ap-total-item">
                      <span>Active challenges</span>
                      <strong>{d.activeChallenges}</strong>
                    </div>
                    <div className="ap-total-item">
                      <span>Suspended accounts</span>
                      <strong>{(d.suspendedCompanies || 0) + (d.suspendedStudents || 0)}</strong>
                    </div>
                    <div className="ap-total-item">
                      <span>Private-data requests</span>
                      <strong>{d.pendingPrivateDataRequests}</strong>
                    </div>
                  </div>
                  <div className="ap-two-asymmetric">
                    <Card title="Nearest response deadlines" className="ap-card-primary">
                      {overview.nearestDeadlines.length ? (
                        <ul className="ap-list">
                          {overview.nearestDeadlines.map((x) => (
                            <li key={x.applicationId}>
                              <strong className="ap-grow">
                                {x.student} · {x.challenge}
                              </strong>
                              <span>{formatDate(x.responseDeadline)}</span>
                              <button
                                type="button"
                                className="ap-btn ap-btn-outline"
                                onClick={() =>
                                  go(`/admin/evaluations/${encodeURIComponent(x.applicationId)}`)
                                }
                              >
                                Open
                              </button>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <EmptyState title="No open response deadlines" />
                      )}
                    </Card>
                    <Card title="Needs your action" className="ap-card-subtle">
                      {todo.length ? (
                        <ul className="ap-list">
                          {todo.slice(0, 8).map((item) => (
                            <li key={item.id}>
                              <SeverityBadge level={item.level} text={item.text} />
                              <strong className="ap-grow">{item.title}</strong>
                              <button
                                type="button"
                                className="ap-btn ap-btn-outline"
                                onClick={() => go(item.path)}
                              >
                                {item.action}
                              </button>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <EmptyState title="Nothing is waiting for you" />
                      )}
                    </Card>
                  </div>
                </>
              )}
            </Region>
            <div className="ap-two">
              <Card>
                <Region state={companies}>
                  {(list) => (
                    <Donut
                      title="Companies by status"
                      unit="companies, latest 100"
                      data={byStatus(list.companies.filter(inRange), 'company', 'approval_status', [
                        'PENDING_APPROVAL',
                        'UNDER_REVIEW',
                        'MORE_INFORMATION_REQUIRED',
                        'APPROVED',
                        'REJECTED',
                        'SUSPENDED',
                      ])}
                    />
                  )}
                </Region>
              </Card>
              <Card>
                <Region state={challenges}>
                  {(list) => (
                    <BarChart
                      title="Challenges by status"
                      unit="challenges, latest 100"
                      data={byStatus(list.challenges.filter(inRange), 'challenge', 'status', [
                        'DRAFT',
                        'PUBLISHED',
                        'PAUSED',
                        'CLOSED',
                        'SUSPENDED',
                        'ARCHIVED',
                      ])}
                    />
                  )}
                </Region>
              </Card>
              <Card>
                <AreaChart
                  title="Company registrations"
                  unit="companies per day (UTC)"
                  data={trend(d.companyRegistrationTrend)}
                />
              </Card>
              <Card>
                <AreaChart
                  title="Student participation"
                  unit="applications per day (UTC)"
                  data={trend(d.studentParticipationTrend)}
                />
              </Card>
            </div>
            <Card
              title="Recent activity"
              className="ap-card-subtle"
              action={
                <span className="ap-actions">
                  <button
                    type="button"
                    className="ap-btn ap-btn-quiet"
                    onClick={() => go('/admin/audit')}
                  >
                    View audit trail
                  </button>
                  <button
                    type="button"
                    className="ap-btn ap-btn-quiet"
                    onClick={() => go('/admin/notifications')}
                  >
                    All notifications
                  </button>
                </span>
              }
            >
              {d.recentActivity?.length ? (
                <ul className="ap-list">
                  {d.recentActivity.map((a, i) => (
                    <li key={i}>
                      <Icon name="bell" />
                      <span className="ap-grow">
                        <strong>{a.message}</strong>
                        <br />
                        <small>{label(a.event)}</small>
                      </span>
                      <small>{timeAgo(a.created_at)}</small>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState title="No activity yet">
                  Updates will appear as people participate.
                </EmptyState>
              )}
            </Card>
          </>
        )}
      </Region>
    </>
  );
}
