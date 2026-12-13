import { Link } from 'react-router-dom';
import {
  HiOutlineCalendarDays,
  HiOutlineMapPin,
  HiOutlinePhone,
  HiOutlineShieldCheck,
  HiOutlineStar,
  HiOutlineUserGroup,
} from 'react-icons/hi2';

export default function JuniorSelfMentorshipCard({ mentorship, compact = false }) {
  if (!mentorship) return null;

  const {
    isPromotedToSenior,
    progress,
    categoryMentors = [],
    supervisedServices = [],
    levelHistory = [],
    stats = {},
  } = mentorship;

  const pct = progress?.pct ?? 0;

  return (
    <section
      className="card"
      style={{
        padding: '20px',
        marginBottom: '20px',
        borderLeft: `4px solid ${isPromotedToSenior ? '#16a34a' : '#2563eb'}`,
        display: 'flex',
        flexDirection: 'column',
        gap: '16px',
      }}
    >
      {/* Header & 20-Service Tracker */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h2 style={{ fontSize: '1.08rem', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '8px', color: '#0f172a' }}>
            <HiOutlineUserGroup style={{ color: isPromotedToSenior ? '#16a34a' : '#2563eb' }} />
            {isPromotedToSenior
              ? 'Mentorship Completed — Promoted to SENIOR Worker'
              : 'My Senior Mentor, Supervised Work & All Reviews'}
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: '#475569' }}>
            Trade: <strong>{progress?.primarySkillName || 'Certified Skill'}</strong> ({progress?.primaryCategoryName || 'Service Category'}) ·{' '}
            {isPromotedToSenior
              ? 'You graduated to Senior Specialist and now accept independent jobs.'
              : `${progress?.remaining ?? 20} more approved supervised service(s) needed to become a Senior worker.`}
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          <span className={`pill ${isPromotedToSenior ? 's-ok' : 's-info'}`} style={{ fontWeight: 800 }}>
            {progress?.completed ?? 0} / {progress?.required ?? 20} Services
          </span>
          {stats?.avgMentorRating != null && (
            <span className="pill" style={{ background: '#fef3c7', color: '#92400e', fontWeight: 800 }}>
              <HiOutlineStar style={{ verticalAlign: 'middle' }} /> {stats.avgMentorRating}/5 Mentor Avg
            </span>
          )}
          <Link to="/worker/jobs?tab=supervised" className="btn btn-primary btn-sm">
            Supervised Jobs ({stats?.totalAssigned ?? 0})
          </Link>
        </div>
      </div>

      {/* Progress Bar */}
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem', fontWeight: 700, marginBottom: '4px', color: '#334155' }}>
          <span>Junior ➔ Senior 20-Service Mentorship Progress</span>
          <span>{pct}%</span>
        </div>
        <div style={{ height: '9px', borderRadius: '999px', background: '#e2e8f0', overflow: 'hidden' }}>
          <div
            style={{
              height: '100%',
              width: `${pct}%`,
              background: isPromotedToSenior ? '#16a34a' : '#2563eb',
              transition: 'width 0.3s ease',
            }}
          />
        </div>
        {progress?.mentorNotes && (
          <div style={{ marginTop: '8px', fontSize: '0.78rem', color: '#1e293b', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '7px 10px' }}>
            <strong>Latest Senior Evaluation Note:</strong> {progress.mentorNotes}
          </div>
        )}
      </div>

      {/* Assigned Category Senior Mentors */}
      <div>
        <h3 style={{ margin: '0 0 8px', fontSize: '0.92rem', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '6px' }}>
          <HiOutlineShieldCheck style={{ color: '#2563eb' }} /> Your Category Senior Mentor(s) ({categoryMentors.length})
        </h3>
        {categoryMentors.length === 0 ? (
          <div style={{ fontSize: '0.82rem', color: '#64748b', background: '#f8fafc', padding: '10px 12px', borderRadius: '10px' }}>
            No active Senior Mentor assigned to your category yet.
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(270px, 100%), 1fr))', gap: '10px' }}>
            {categoryMentors.map((m) => (
              <div
                key={m.workerProfileId}
                style={{
                  padding: '12px 14px',
                  borderRadius: '12px',
                  background: '#f8fafc',
                  border: '1px solid #cbd5e1',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '5px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                  <strong style={{ fontSize: '0.9rem', color: '#0f172a' }}>{m.fullName}</strong>
                  <span
                    className="pill"
                    style={{
                      background: String(m.dutyStatus || '').toLowerCase() === 'online' ? '#dcfce7' : '#f1f5f9',
                      color: String(m.dutyStatus || '').toLowerCase() === 'online' ? '#166534' : '#475569',
                    }}
                  >
                    {String(m.dutyStatus || '').toLowerCase() === 'online' ? 'ON DUTY' : 'OFF DUTY'}
                  </span>
                </div>
                <div style={{ fontSize: '0.76rem', color: '#475569' }}>
                  {m.workerCode} · {m.city} · {m.yearsOfExperience || 0} yrs exp · {m.ratingAvg ? `${m.ratingAvg.toFixed(1)} ★` : 'Senior'}
                </div>
                <div style={{ fontSize: '0.74rem', color: '#1e3a8a', fontWeight: 600 }}>
                  Skills: {(m.skillNames || []).join(', ')}
                </div>
                {m.phone && (
                  <a
                    href={`tel:${m.phone}`}
                    style={{
                      marginTop: '2px',
                      color: '#047857',
                      fontWeight: 700,
                      fontSize: '0.78rem',
                      textDecoration: 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                    }}
                  >
                    <HiOutlinePhone /> Call Senior ({m.phone})
                  </a>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Supervised Work History & All Senior Reviews */}
      {!compact && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '8px' }}>
            <h3 style={{ margin: 0, fontSize: '0.92rem', fontWeight: 800, color: '#0f172a' }}>
              My Supervised Services &amp; Senior Reviews ({supervisedServices.length})
            </h3>
            <span style={{ fontSize: '0.76rem', color: '#64748b' }}>
              Completed: <strong>{stats?.completedCount ?? 0}</strong> · Reviewed: <strong>{stats?.reviewedCount ?? 0}</strong>
              {stats?.holdCount > 0 ? ` · Holds: ${stats.holdCount}` : ''}
            </span>
          </div>

          {supervisedServices.length === 0 ? (
            <div style={{ padding: '16px', borderRadius: '12px', background: '#f8fafc', border: '1px dashed #cbd5e1', fontSize: '0.82rem', color: '#64748b', textAlign: 'center' }}>
              No supervised field services logged yet. Switch Duty <strong>ON DUTY</strong> on the Jobs page so your Senior Mentor can dispatch work and customer addresses to you!
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {supervisedServices.map((item) => (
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
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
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
                      Senior Mentor: <strong>{item.seniorMentor?.name}</strong>
                      {item.seniorMentor?.workerCode ? ` (${item.seniorMentor.workerCode})` : ''}
                    </span>
                  </div>

                  <div style={{ fontSize: '0.76rem', color: '#475569' }}>
                    <HiOutlineMapPin style={{ verticalAlign: 'middle', color: '#2563eb' }} /> {item.address}
                  </div>

                  {item.mentorNote && (
                    <div style={{ fontSize: '0.75rem', color: '#1e3a8a', background: '#eff6ff', padding: '6px 9px', borderRadius: '8px' }}>
                      <strong>Dispatch Note:</strong> {item.mentorNote}
                    </div>
                  )}

                  {item.juniorReview ? (
                    <div
                      style={{
                        padding: '8px 10px',
                        borderRadius: '10px',
                        background: item.juniorReview.recommendation === 'HOLD_EXTENSION' ? '#fef2f2' : '#f0fdf4',
                        border: item.juniorReview.recommendation === 'HOLD_EXTENSION' ? '1px solid #fecaca' : '1px solid #bbf7d0',
                        fontSize: '0.77rem',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px', fontWeight: 700 }}>
                        <span>
                          <HiOutlineStar style={{ verticalAlign: 'middle', color: '#f59e0b' }} /> Senior Rating: {item.juniorReview.rating}/5 ★ (Service #{item.juniorReview.serviceNumberAtReview})
                        </span>
                        <span style={{ color: item.juniorReview.recommendation === 'HOLD_EXTENSION' ? '#b91c1c' : '#15803d' }}>
                          {item.juniorReview.recommendation === 'HOLD_EXTENSION'
                            ? `Hold (+${item.juniorReview.extraJobsAdded || 5} Extra Services Needed)`
                            : 'Approved ✓'}
                        </span>
                      </div>
                      {Array.isArray(item.juniorReview.tags) && item.juniorReview.tags.length > 0 && (
                        <div style={{ marginTop: '3px', color: '#334155' }}>
                          Feedback Tags: {item.juniorReview.tags.join(', ')}
                        </div>
                      )}
                      {item.juniorReview.customNote && (
                        <div style={{ marginTop: '3px', color: '#1e293b', fontStyle: 'italic' }}>
                          &ldquo;{item.juniorReview.customNote}&rdquo;
                        </div>
                      )}
                    </div>
                  ) : item.juniorReviewPending ? (
                    <div style={{ fontSize: '0.75rem', color: '#b45309', fontWeight: 700, background: '#fef3c7', padding: '6px 9px', borderRadius: '8px' }}>
                      ⏳ Waiting for {item.seniorMentor?.name}&apos;s compulsory review.
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Level / Hold Decisions */}
      {!compact && levelHistory.length > 0 && (
        <div>
          <h4 style={{ margin: '0 0 6px', fontSize: '0.86rem', fontWeight: 800, color: '#0f172a' }}>
            Level Progression &amp; Review Decisions
          </h4>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {levelHistory.map((lh) => (
              <div key={lh.id} style={{ fontSize: '0.76rem', padding: '8px 10px', borderRadius: '8px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                <strong>{lh.skillName}:</strong> {lh.previousLevel || 'NEW'} ➔ {lh.newLevel} · {lh.reason}{' '}
                <span style={{ color: '#64748b' }}>({new Date(lh.createdAt).toLocaleDateString('en-IN')})</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
