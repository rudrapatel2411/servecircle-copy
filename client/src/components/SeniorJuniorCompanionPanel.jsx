import { useEffect, useState } from 'react';
import {
  HiOutlineArrowPath,
  HiOutlineCalendarDays,
  HiOutlineCheckBadge,
  HiOutlineEye,
  HiOutlineMapPin,
  HiOutlinePhone,
  HiOutlineStar,
  HiOutlineUserGroup,
  HiOutlineUserPlus,
  HiOutlineXMark,
} from 'react-icons/hi2';
import {
  assignJuniorToBooking,
  fetchAvailableJuniorsForBooking,
  fetchJuniorHistoryDetail,
  removeJuniorFromBooking,
} from '../pages/worker/workerApi';

const ACK_BADGE = {
  NOTIFIED: { label: 'Briefing & Address Sent · Awaiting Ack', bg: '#fef3c7', color: '#92400e' },
  ACKNOWLEDGED: { label: 'Ready to Accompany ✓', bg: '#dcfce7', color: '#166534' },
  WITH_SENIOR: { label: 'Joined Senior on Site ✓', bg: '#dbeafe', color: '#1e40af' },
};

export const JUNIOR_REVIEW_POSITIVE_TAGS = [
  'Good Work Quality',
  'Polite & Respectful Behaviour',
  'Punctual & Clean PPE',
  'Follows Safety & SOP',
  'Quick Learner',
];

export const JUNIOR_REVIEW_CONCERN_TAGS = [
  'Work Quality Not Ready',
  'Behaviour / Etiquette Issue',
  'Needs More Technical Practice',
  'Punctuality / Safety Gap',
];

export function SeniorJuniorReviewBox({
  value,
  onChange,
  juniorName = 'Junior Worker',
  currentCompleted = 0,
  requiredCount = 20,
  onSubmit,
  submitLabel = 'Submit Compulsory Junior Review',
  busy = false,
  compact = false,
}) {
  const nextNumber = currentCompleted + 1;
  const isAtThreshold = nextNumber >= requiredCount;
  const state = value || {
    rating: 5,
    tags: ['Good Work Quality'],
    customNote: '',
    recommendation: 'APPROVE',
    extraJobsAdded: 5,
  };

  const toggleTag = (tag) => {
    const existing = Array.isArray(state.tags) ? state.tags : [];
    const nextTags = existing.includes(tag) ? existing.filter((t) => t !== tag) : [...existing, tag];
    onChange({ ...state, tags: nextTags });
  };

  return (
    <div
      style={{
        padding: compact ? '12px' : '14px',
        borderRadius: '14px',
        background: isAtThreshold ? '#fffbeb' : '#f8fafc',
        border: isAtThreshold ? '1.5px solid #f59e0b' : '1px solid #cbd5e1',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
        <strong style={{ fontSize: '0.86rem', color: '#0f172a' }}>
          Compulsory Senior Review for {juniorName}
        </strong>
        <span
          style={{
            fontSize: '0.72rem',
            fontWeight: 800,
            padding: '2px 8px',
            borderRadius: '999px',
            background: isAtThreshold ? '#fef3c7' : '#e0f2fe',
            color: isAtThreshold ? '#92400e' : '#0369a1',
          }}
        >
          Service #{nextNumber} / {requiredCount} {isAtThreshold ? '· Promotion Evaluation Gate' : ''}
        </span>
      </div>

      {/* Star Rating */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
        <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#334155', marginRight: '4px' }}>
          Performance Rating *:
        </span>
        {[1, 2, 3, 4, 5].map((star) => {
          const active = (state.rating || 5) >= star;
          return (
            <button
              key={star}
              type="button"
              onClick={() => onChange({ ...state, rating: star })}
              style={{
                border: '1px solid ' + (active ? '#f59e0b' : '#cbd5e1'),
                background: active ? '#fef3c7' : '#ffffff',
                color: active ? '#b45309' : '#64748b',
                borderRadius: '8px',
                padding: '3px 8px',
                fontSize: '0.76rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              {star} ★
            </button>
          );
        })}
      </div>

      {/* Review Option Chips */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#475569' }}>
          Quick Review Options (Work Quality &amp; Behaviour):
        </span>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          {JUNIOR_REVIEW_POSITIVE_TAGS.map((tag) => {
            const selected = (state.tags || []).includes(tag);
            return (
              <button
                key={tag}
                type="button"
                onClick={() => toggleTag(tag)}
                style={{
                  padding: '4px 9px',
                  borderRadius: '999px',
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: selected ? '1px solid #16a34a' : '1px solid #cbd5e1',
                  background: selected ? '#dcfce7' : '#ffffff',
                  color: selected ? '#166534' : '#334155',
                }}
              >
                {selected ? '✓ ' : '+ '}
                {tag}
              </button>
            );
          })}
          {JUNIOR_REVIEW_CONCERN_TAGS.map((tag) => {
            const selected = (state.tags || []).includes(tag);
            return (
              <button
                key={tag}
                type="button"
                onClick={() => toggleTag(tag)}
                style={{
                  padding: '4px 9px',
                  borderRadius: '999px',
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: selected ? '1px solid #dc2626' : '1px solid #cbd5e1',
                  background: selected ? '#fee2e2' : '#ffffff',
                  color: selected ? '#991b1b' : '#475569',
                }}
              >
                {selected ? '⚠ ' : '+ '}
                {tag}
              </button>
            );
          })}
        </div>
      </div>

      {/* Manual Typed Review */}
      <div>
        <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
          Manual Review Note (Type feedback on work, skills, or behaviour):
        </label>
        <textarea
          rows="2"
          className="input-field"
          value={state.customNote || ''}
          onChange={(e) => onChange({ ...state, customNote: e.target.value })}
          placeholder="e.g. Tool handling was clean and polite with customer; or needs more practice in wiring diagnostics..."
        />
      </div>

      {/* Approve vs Hold Decision */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
        <button
          type="button"
          onClick={() => onChange({ ...state, recommendation: 'APPROVE' })}
          style={{
            flex: 1,
            minWidth: '180px',
            padding: '8px 10px',
            borderRadius: '10px',
            cursor: 'pointer',
            textAlign: 'left',
            border: state.recommendation !== 'HOLD_EXTENSION' ? '2px solid #16a34a' : '1px solid #cbd5e1',
            background: state.recommendation !== 'HOLD_EXTENSION' ? '#dcfce7' : '#ffffff',
            color: '#0f172a',
            fontSize: '0.76rem',
            fontWeight: 800,
          }}
        >
          ✓ {isAtThreshold ? 'Approve & Promote to SENIOR' : 'Approve Service Progress'}
        </button>

        <button
          type="button"
          onClick={() => onChange({ ...state, recommendation: 'HOLD_EXTENSION', extraJobsAdded: state.extraJobsAdded || 5 })}
          style={{
            flex: 1,
            minWidth: '190px',
            padding: '8px 10px',
            borderRadius: '10px',
            cursor: 'pointer',
            textAlign: 'left',
            border: state.recommendation === 'HOLD_EXTENSION' ? '2px solid #dc2626' : '1px solid #cbd5e1',
            background: state.recommendation === 'HOLD_EXTENSION' ? '#fef2f2' : '#ffffff',
            color: '#991b1b',
            fontSize: '0.76rem',
            fontWeight: 800,
          }}
        >
          ⏸ Hold Promotion (+{state.extraJobsAdded || 5} Extra Services)
        </button>

        {state.recommendation === 'HOLD_EXTENSION' && (
          <select
            className="input-field"
            style={{ maxWidth: '130px' }}
            value={state.extraJobsAdded || 5}
            onChange={(e) => onChange({ ...state, extraJobsAdded: Number(e.target.value) })}
          >
            <option value={3}>+3 Extra Jobs</option>
            <option value={5}>+5 Extra Jobs</option>
            <option value={10}>+10 Extra Jobs</option>
          </select>
        )}
      </div>

      {onSubmit && (
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={busy}
            onClick={() => onSubmit(state)}
          >
            {busy ? 'Saving Review...' : submitLabel}
          </button>
        </div>
      )}
    </div>
  );
}

export function JuniorHistoryModal({ token, juniorProfileId, onClose }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState(null);

  useEffect(() => {
    if (!token || !juniorProfileId) return;
    let active = true;
    setLoading(true);
    setError('');
    fetchJuniorHistoryDetail(token, juniorProfileId)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err.message || 'Could not load Junior worker details.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, juniorProfileId]);

  if (!juniorProfileId) return null;

  const jr = data?.junior;
  const history = data?.history || [];
  const levelHistories = data?.levelHistories || [];
  const pct = jr
    ? Math.min(100, Math.round(((jr.supervisedJobsCompleted || 0) / (jr.supervisedJobsRequired || 20)) * 100))
    : 0;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1200,
        background: 'rgba(15, 23, 42, 0.58)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
      }}
      onClick={onClose}
    >
      <div
        className="glass"
        style={{
          width: '100%',
          maxWidth: '780px',
          maxHeight: '88vh',
          overflowY: 'auto',
          background: '#ffffff',
          borderRadius: '22px',
          padding: '22px',
          boxShadow: '0 24px 60px rgba(15,23,42,0.28)',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', borderBottom: '1px solid #e2e8f0', paddingBottom: '12px' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.15rem', color: '#0f172a' }}>
              Junior Worker Details &amp; Supervised Service History
            </h3>
            <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
              Full 20-Service Progression Audit, Senior Mentors, Dates/Times &amp; Reviews
            </div>
          </div>
          <button type="button" className="btn btn-outline btn-sm" onClick={onClose}>
            <HiOutlineXMark /> Close
          </button>
        </div>

        {loading && (
          <div style={{ padding: '24px', textAlign: 'center', color: '#475569' }}>
            Loading Junior profile &amp; service history...
          </div>
        )}

        {error && (
          <div style={{ padding: '12px', borderRadius: '10px', background: '#fef2f2', color: '#b91c1c', fontSize: '0.84rem' }}>
            {error}
          </div>
        )}

        {!loading && jr && (
          <>
            {/* Profile Overview Card */}
            <div style={{ padding: '14px 16px', borderRadius: '16px', background: '#f8fafc', border: '1px solid #cbd5e1', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: '1.05rem', color: '#0f172a' }}>{jr.fullName}</strong>
                    <span className="pill" style={{ background: '#e0f2fe', color: '#0369a1' }}>{jr.workerCode}</span>
                    <span
                      className="pill"
                      style={{
                        background:
                          jr.availabilityState === 'ONLINE_FREE'
                            ? '#dcfce7'
                            : jr.availabilityState === 'ONLINE_BUSY'
                              ? '#fef3c7'
                              : '#f1f5f9',
                        color:
                          jr.availabilityState === 'ONLINE_FREE'
                            ? '#166534'
                            : jr.availabilityState === 'ONLINE_BUSY'
                              ? '#92400e'
                              : '#475569',
                      }}
                    >
                      {jr.availabilityState === 'ONLINE_FREE'
                        ? 'On Duty · Free'
                        : jr.availabilityState === 'ONLINE_BUSY'
                          ? `Busy with Senior ${jr.busyWithSeniorName || ''}`
                          : 'Off Duty'}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.8rem', color: '#475569', marginTop: '4px' }}>
                    {jr.city || 'India'} · Experience: {jr.yearsOfExperience || 0} yrs · Rating: {jr.ratingAvg ? `${jr.ratingAvg.toFixed(1)} ★` : 'New'} · Level: <strong>{jr.currentLevel}</strong>
                  </div>
                </div>

                {jr.phone && (
                  <a href={`tel:${jr.phone}`} className="btn btn-outline btn-sm">
                    <HiOutlinePhone /> {jr.phone}
                  </a>
                )}
              </div>

              {jr.bio && (
                <div style={{ fontSize: '0.8rem', color: '#334155', background: '#ffffff', padding: '8px 10px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                  {jr.bio}
                </div>
              )}

              {/* 20-Service Progress Bar */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', fontWeight: 700, marginBottom: '4px' }}>
                  <span>Supervised Services Completed Toward Senior</span>
                  <span style={{ color: '#1d4ed8' }}>
                    {jr.supervisedJobsCompleted} / {jr.supervisedJobsRequired || 20} ({pct}%)
                  </span>
                </div>
                <div style={{ height: '9px', borderRadius: '999px', background: '#e2e8f0', overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: `${pct}%`, background: pct >= 100 ? '#16a34a' : '#2563eb', transition: 'width 0.3s ease' }} />
                </div>
              </div>

              {/* Approved Skills */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {(jr.allSkills || []).map((sk) => (
                  <span key={sk.skillId} style={{ fontSize: '0.72rem', fontWeight: 700, padding: '3px 9px', borderRadius: '999px', background: '#ffffff', border: '1px solid #cbd5e1', color: '#1e293b' }}>
                    {sk.skillName} ({sk.categoryName}) · {sk.currentLevel} · {sk.supervisedJobsCompleted}/{sk.supervisedJobsRequired}
                  </span>
                ))}
              </div>
            </div>

            {/* Chronological Service History */}
            <div>
              <h4 style={{ margin: '0 0 8px', fontSize: '0.94rem', color: '#0f172a' }}>
                Supervised Service History ({history.length})
              </h4>
              {history.length === 0 ? (
                <div style={{ padding: '18px', borderRadius: '12px', background: '#f8fafc', border: '1px dashed #cbd5e1', fontSize: '0.82rem', color: '#64748b', textAlign: 'center' }}>
                  This Junior has not been assigned to a supervised job yet. Assign them when On Duty &amp; Free to start logging history.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {history.map((item) => (
                    <div
                      key={item.bookingId}
                      style={{
                        padding: '12px 14px',
                        borderRadius: '14px',
                        border: '1px solid #e2e8f0',
                        background: '#ffffff',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '6px',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <div>
                          <strong style={{ fontSize: '0.9rem', color: '#0f172a' }}>{item.serviceName}</strong>
                          <span style={{ fontSize: '0.76rem', color: '#64748b', marginLeft: '8px' }}>
                            ({item.skillName} · {item.bookingCode})
                          </span>
                        </div>
                        <span className={`pill ${item.status === 'COMPLETED' || item.status === 'CLOSED' ? 's-ok' : 's-info'}`}>
                          {item.status}
                        </span>
                      </div>

                      <div style={{ fontSize: '0.78rem', color: '#334155', display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
                        <span>
                          <HiOutlineCalendarDays style={{ verticalAlign: 'middle', color: '#2563eb' }} />{' '}
                          <strong>{item.dayOfWeek}</strong>, {item.dateLabel} at <strong>{item.timeLabel}</strong>
                        </span>
                        <span>
                          With Senior: <strong>{item.seniorMentor?.name}</strong>
                          {item.seniorMentor?.workerCode ? ` (${item.seniorMentor.workerCode})` : ''}
                        </span>
                      </div>

                      <div style={{ fontSize: '0.76rem', color: '#475569' }}>
                        <HiOutlineMapPin style={{ verticalAlign: 'middle', color: '#2563eb' }} /> {item.address}
                      </div>

                      {item.juniorReview ? (
                        <div
                          style={{
                            marginTop: '4px',
                            padding: '8px 10px',
                            borderRadius: '10px',
                            background: item.juniorReview.recommendation === 'HOLD_EXTENSION' ? '#fef2f2' : '#f0fdf4',
                            border: item.juniorReview.recommendation === 'HOLD_EXTENSION' ? '1px solid #fecaca' : '1px solid #bbf7d0',
                            fontSize: '0.76rem',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px', fontWeight: 700 }}>
                            <span>
                              <HiOutlineStar style={{ verticalAlign: 'middle', color: '#f59e0b' }} /> Senior Rating: {item.juniorReview.rating}/5 ★ (Service #{item.juniorReview.serviceNumberAtReview})
                            </span>
                            <span style={{ color: item.juniorReview.recommendation === 'HOLD_EXTENSION' ? '#b91c1c' : '#15803d' }}>
                              {item.juniorReview.recommendation === 'HOLD_EXTENSION'
                                ? `Hold (+${item.juniorReview.extraJobsAdded || 5} Extra Services)`
                                : 'Approved ✓'}
                            </span>
                          </div>
                          {Array.isArray(item.juniorReview.tags) && item.juniorReview.tags.length > 0 && (
                            <div style={{ marginTop: '4px', color: '#334155' }}>
                              Options: {item.juniorReview.tags.join(', ')}
                            </div>
                          )}
                          {item.juniorReview.customNote && (
                            <div style={{ marginTop: '4px', color: '#1e293b', fontStyle: 'italic' }}>
                              &ldquo;{item.juniorReview.customNote}&rdquo;
                            </div>
                          )}
                        </div>
                      ) : item.juniorReviewPending ? (
                        <div style={{ fontSize: '0.74rem', color: '#b45309', fontWeight: 700, background: '#fef3c7', padding: '5px 9px', borderRadius: '8px' }}>
                          ⏳ Compulsory Senior review pending for this completed service.
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Level / Hold Audit Trail */}
            {levelHistories.length > 0 && (
              <div>
                <h4 style={{ margin: '0 0 8px', fontSize: '0.9rem', color: '#0f172a' }}>
                  Promotion &amp; Hold Decisions
                </h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {levelHistories.map((lh) => (
                    <div key={lh.id} style={{ fontSize: '0.76rem', padding: '8px 10px', borderRadius: '10px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                      <strong>{lh.skillName}:</strong> {lh.previousLevel} ➔ {lh.newLevel} · {lh.reason} <span style={{ color: '#64748b' }}>({new Date(lh.createdAt).toLocaleDateString('en-IN')})</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default function SeniorJuniorCompanionPanel({
  token,
  job,
  onUpdated,
  onNotify,
}) {
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [juniors, setJuniors] = useState([]);
  const [selectedJuniorId, setSelectedJuniorId] = useState('');
  const [mentorNote, setMentorNote] = useState('');
  const [loadError, setLoadError] = useState('');
  const [viewJuniorId, setViewJuniorId] = useState(null);

  const paired = job?.supervisedJunior;
  const companionMeta = job?.workflowState?.juniorCompanion || null;
  const ackKey = companionMeta?.juniorAckStatus || 'NOTIFIED';
  const ackInfo = ACK_BADGE[ackKey] || ACK_BADGE.NOTIFIED;

  const defaultBriefing = `Direct Dispatch: ${job?.service?.name || 'Service'} (${job?.requiredSkill?.name || ''}) at Customer Address: ${job?.address || 'Customer Site'}. Work Scope: ${job?.problemDescription || 'Standard SOP execution'}. Bring PPE & tools, call once ready.`;

  const loadCandidates = async () => {
    if (!token || !job?.id) return;
    setLoading(true);
    setLoadError('');
    try {
      const res = await fetchAvailableJuniorsForBooking(token, job.id);
      const list = res?.juniors || [];
      setJuniors(list);
      const firstFree = list.find((j) => j.availabilityState === 'ONLINE_FREE');
      setSelectedJuniorId((prev) => {
        if (prev && list.some((j) => j.workerProfileId === prev && j.availabilityState === 'ONLINE_FREE')) {
          return prev;
        }
        return firstFree?.workerProfileId || '';
      });
    } catch (err) {
      setLoadError(err.message || 'Could not load available Junior workers.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (expanded) {
      loadCandidates();
      setMentorNote((prev) => prev || companionMeta?.mentorNote || defaultBriefing);
    }
  }, [expanded, job?.id]);

  const handleAssign = async () => {
    if (!selectedJuniorId) {
      onNotify?.('Select an On-Duty & Free Junior worker first.');
      return;
    }
    setSaving(true);
    try {
      await assignJuniorToBooking(
        token,
        job.id,
        selectedJuniorId,
        mentorNote.trim() || defaultBriefing
      );
      setExpanded(false);
      onNotify?.('Junior companion selected & direct customer address/details sent!');
      await onUpdated?.();
    } catch (err) {
      onNotify?.(err.message || 'Could not assign Junior companion.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    setSaving(true);
    try {
      await removeJuniorFromBooking(token, job.id);
      setSelectedJuniorId('');
      onNotify?.('Junior companion removed from this job.');
      await onUpdated?.();
    } catch (err) {
      onNotify?.(err.message || 'Could not remove Junior companion.');
    } finally {
      setSaving(false);
    }
  };

  const freeJuniors = juniors.filter((j) => j.availabilityState === 'ONLINE_FREE');
  const unavailableJuniors = juniors.filter((j) => j.availabilityState !== 'ONLINE_FREE');

  return (
    <div
      style={{
        padding: '14px',
        borderRadius: '14px',
        background: paired ? '#f0fdf4' : '#f8fafc',
        border: paired ? '1px solid #86efac' : '1px solid #cbd5e1',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <HiOutlineUserGroup style={{ fontSize: '1.2rem', color: paired ? '#15803d' : '#1d4ed8' }} />
          <strong style={{ fontSize: '0.88rem', color: '#0f172a' }}>
            Junior Companion (20-Service Mentorship)
          </strong>
          {paired ? (
            <span
              style={{
                padding: '3px 9px',
                borderRadius: '999px',
                fontSize: '0.72rem',
                fontWeight: 800,
                background: ackInfo.bg,
                color: ackInfo.color,
              }}
            >
              {ackInfo.label}
            </span>
          ) : (
            <span
              style={{
                padding: '3px 9px',
                borderRadius: '999px',
                fontSize: '0.72rem',
                fontWeight: 700,
                background: '#e0f2fe',
                color: '#0369a1',
              }}
            >
              Select On-Duty Free Junior &amp; Send Address
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {paired && (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => setViewJuniorId(paired.id)}
            >
              <HiOutlineEye style={{ marginRight: '4px' }} /> View
            </button>
          )}
          <button
            type="button"
            className="btn btn-outline btn-sm"
            disabled={saving}
            onClick={() => setExpanded((v) => !v)}
          >
            <HiOutlineUserPlus style={{ marginRight: '4px' }} />
            {expanded ? 'Close List' : paired ? 'Change Junior' : 'Select On-Duty Junior'}
          </button>
          {paired && (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              style={{ borderColor: '#fecaca', color: '#b91c1c' }}
              disabled={saving}
              onClick={handleRemove}
            >
              <HiOutlineXMark /> Remove
            </button>
          )}
        </div>
      </div>

      {paired && !expanded && (
        <div style={{ marginTop: '10px', fontSize: '0.82rem', color: '#1e293b', display: 'flex', flexDirection: 'column', gap: '5px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <span>
              Assigned Junior: <strong>{paired.user?.fullName}</strong> ({paired.workerCode})
            </span>
            {paired.user?.phone && (
              <a
                href={`tel:${paired.user.phone}`}
                style={{ color: '#047857', fontWeight: 700, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
              >
                <HiOutlinePhone /> {paired.user.phone}
              </a>
            )}
          </div>
          {companionMeta?.directAddress && (
            <div style={{ fontSize: '0.78rem', color: '#0f172a', background: '#ffffff', padding: '7px 10px', borderRadius: '8px', border: '1px solid #bbf7d0' }}>
              <HiOutlineMapPin style={{ verticalAlign: 'middle', color: '#15803d' }} /> <strong>Direct Site Address Sent:</strong> {companionMeta.directAddress}
            </div>
          )}
          {companionMeta?.mentorNote && (
            <div style={{ fontSize: '0.78rem', color: '#475569', background: '#ffffff', padding: '8px 10px', borderRadius: '8px', border: '1px solid #bbf7d0' }}>
              <strong>Instructions Sent:</strong> {companionMeta.mentorNote}
            </div>
          )}
        </div>
      )}

      {expanded && (
        <div style={{ marginTop: '12px', borderTop: '1px solid #e2e8f0', paddingTop: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', gap: '8px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#334155' }}>
              Juniors under <strong>{job.category?.name || job.service?.name}</strong> ({freeJuniors.length} On Duty &amp; Free)
            </span>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={loading}
              onClick={loadCandidates}
            >
              <HiOutlineArrowPath /> {loading ? 'Checking...' : 'Refresh On-Duty Status'}
            </button>
          </div>

          {loadError && (
            <div style={{ padding: '8px 10px', borderRadius: '8px', background: '#fef2f2', color: '#b91c1c', fontSize: '0.8rem', marginBottom: '8px' }}>
              {loadError}
            </div>
          )}

          {!loading && juniors.length === 0 && !loadError && (
            <div style={{ fontSize: '0.82rem', color: '#64748b', padding: '10px 0' }}>
              No Junior workers are currently registered under this service category.
            </div>
          )}

          {freeJuniors.length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(245px, 1fr))', gap: '8px', marginBottom: '10px' }}>
              {freeJuniors.map((jr) => {
                const isSelected = selectedJuniorId === jr.workerProfileId;
                return (
                  <div
                    key={jr.workerProfileId}
                    onClick={() => setSelectedJuniorId(jr.workerProfileId)}
                    style={{
                      textAlign: 'left',
                      padding: '10px 12px',
                      borderRadius: '12px',
                      cursor: 'pointer',
                      border: isSelected ? '2px solid #16a34a' : '1px solid #cbd5e1',
                      background: isSelected ? '#dcfce7' : '#ffffff',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '5px',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                      <strong style={{ fontSize: '0.85rem', color: '#0f172a' }}>{jr.fullName}</strong>
                      <span style={{ fontSize: '0.68rem', fontWeight: 800, background: '#16a34a', color: '#fff', padding: '2px 7px', borderRadius: '999px' }}>
                        On Duty · Free
                      </span>
                    </div>
                    <div style={{ fontSize: '0.74rem', color: '#475569' }}>
                      {jr.workerCode} · {jr.primarySkillName} · {jr.city}
                      {jr.distanceKm != null ? ` · ${jr.distanceKm.toFixed(1)} km` : ''}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', marginTop: '2px' }}>
                      <span style={{ fontSize: '0.72rem', color: '#0369a1', fontWeight: 700 }}>
                        {jr.supervisedJobsCompleted} / {jr.supervisedJobsRequired || 20} services
                      </span>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        style={{ padding: '2px 8px', fontSize: '0.72rem' }}
                        onClick={(e) => {
                          e.stopPropagation();
                          setViewJuniorId(jr.workerProfileId);
                        }}
                      >
                        <HiOutlineEye style={{ marginRight: '3px' }} /> View
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {unavailableJuniors.length > 0 && (
            <div style={{ marginBottom: '10px' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', marginBottom: '6px', textTransform: 'uppercase' }}>
                Busy with Senior or Off Duty ({unavailableJuniors.length})
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {unavailableJuniors.map((jr) => (
                  <div
                    key={jr.workerProfileId}
                    style={{
                      fontSize: '0.72rem',
                      padding: '5px 9px',
                      borderRadius: '10px',
                      background: jr.availabilityState === 'ONLINE_BUSY' ? '#fffbeb' : '#f1f5f9',
                      color: jr.availabilityState === 'ONLINE_BUSY' ? '#92400e' : '#64748b',
                      border: '1px solid #e2e8f0',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <span>
                      {jr.fullName} ({jr.workerCode}) —{' '}
                      <strong>
                        {jr.availabilityState === 'ONLINE_BUSY'
                          ? `Busy${jr.busyWithSeniorName ? ` with ${jr.busyWithSeniorName}` : ' on Another Job'}`
                          : 'Off Duty'}
                      </strong>{' '}
                      · {jr.supervisedJobsCompleted}/{jr.supervisedJobsRequired || 20}
                    </span>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      style={{ padding: '1px 7px', fontSize: '0.68rem' }}
                      onClick={() => setViewJuniorId(jr.workerProfileId)}
                    >
                      View
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={{ fontSize: '0.76rem', background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '10px', padding: '8px 10px', color: '#1e3a8a' }}>
              <strong>Direct Details Included Automatically:</strong> Service ({job.service?.name}), Customer Address ({job.address || 'Verified site'}), Work Scope ({job.problemDescription || 'As scheduled'}).
            </div>
            <label style={{ fontSize: '0.78rem', fontWeight: 700, color: '#334155' }}>
              Additional Briefing / Meetup Instructions for Junior:
            </label>
            <textarea
              rows="2"
              className="input-field"
              value={mentorNote}
              onChange={(e) => setMentorNote(e.target.value)}
              placeholder="e.g. Gate 2 pe 15 min me milna, AC gas check & coil wash hai. Safety gloves saath lana."
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={saving || !selectedJuniorId}
                onClick={handleAssign}
              >
                <HiOutlineCheckBadge style={{ marginRight: '4px' }} />
                {saving ? 'Dispatching...' : 'Assign & Send Direct Address + Details'}
              </button>
            </div>
          </div>
        </div>
      )}

      {viewJuniorId && (
        <JuniorHistoryModal
          token={token}
          juniorProfileId={viewJuniorId}
          onClose={() => setViewJuniorId(null)}
        />
      )}
    </div>
  );
}
