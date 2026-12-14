import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  HiOutlineAcademicCap,
  HiOutlineArrowPath,
  HiOutlineArrowTopRightOnSquare,
  HiOutlineCalendarDays,
  HiOutlineCheckCircle,
  HiOutlineClock,
  HiOutlineExclamationTriangle,
  HiOutlineMapPin,
  HiOutlineNoSymbol,
  HiOutlinePlayCircle,
  HiOutlineSparkles,
  HiOutlineTrophy,
  HiOutlineXMark,
} from 'react-icons/hi2';
import WorkerAccessGuard from './WorkerAccessGuard';
import { useWorkerAuth } from './useWorkerAuth';
import {
  fetchWorkerTrainingCatalog,
  fetchWorkerTrainingCurrent,
  recordRookieVideoOpen,
  requestRookieTraining,
} from './workerApi';
import { subscribeRealtimeEvent } from '../../utils/realtimeClient';
import TrainingAttendanceCalendar from '../../components/TrainingAttendanceCalendar';
import { SkeletonCardGrid } from '../../components/ui';
import '../Dashboard.css';
import './WorkerPages.css';
import '../../styles/TrainingAcademy.css';

const STATUS_PILL = {
  REQUESTED: { label: 'Pending Manager Schedule', cls: 's-warn' },
  APPROVED_SCHEDULED: { label: 'Scheduled — Starting Soon', cls: 's-info' },
  IN_TRAINING: { label: 'Active Training Batch', cls: 's-ok' },
  COMPLETED_PROMOTED: { label: 'Promoted to Junior', cls: 's-ok' },
  DROPPED_OUT: { label: 'Permanently Disabled (Dropout)', cls: 's-bad' },
  FAILED_CLOSED: { label: 'Closed (Retake via New Request)', cls: 's-bad' },
  REJECTED: { label: 'Request Declined', cls: 's-bad' },
};

const TEST_BADGE = {
  PENDING: { label: 'Upcoming', cls: 's-info' },
  PASS: { label: 'Passed', cls: 's-ok' },
  FAIL: { label: 'Failed', cls: 's-bad' },
  NEEDS_EXTENSION: { label: 'Extended Practice', cls: 's-warn' },
};

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const WorkerTrainingInner = () => {
  const { token, refreshProfile } = useWorkerAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [stateData, setStateData] = useState(null);
  const [categories, setCategories] = useState([]);

  // Catalog filters
  const [search, setSearch] = useState('');
  const [availabilityFilter, setAvailabilityFilter] = useState('ALL');
  const [selectedCat, setSelectedCat] = useState('ALL');

  // Request modal
  const [requestSkill, setRequestSkill] = useState(null);
  const [preferredCentreId, setPreferredCentreId] = useState('');
  const [requestNotes, setRequestNotes] = useState('');
  const [submittingRequest, setSubmittingRequest] = useState(false);

  const loadAll = async () => {
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const [curr, catRes] = await Promise.all([
        fetchWorkerTrainingCurrent(token),
        fetchWorkerTrainingCatalog(token),
      ]);
      setStateData(curr);
      setCategories(catRes.categories || []);
      if (!preferredCentreId && curr?.centres?.length) {
        setPreferredCentreId(curr.centres[0].id);
      }
      await refreshProfile().catch(() => {});
    } catch (err) {
      setError(err.message || 'Could not load Rookie training portal');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    const unsub = subscribeRealtimeEvent('notification:new', () => {
      loadAll();
    });
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const activeEnrollment = stateData?.activeEnrollment || null;
  const latestPast = stateData?.latestPastEnrollment || null;
  const cooldown = stateData?.cooldown || { inCooldown: false };
  const centres = stateData?.centres || [];

  const filteredCategories = useMemo(() => {
    const q = search.trim().toLowerCase();
    return categories
      .filter((c) => selectedCat === 'ALL' || c.slug === selectedCat)
      .map((c) => ({
        ...c,
        skills: (c.skills || []).filter((s) => {
          if (availabilityFilter === 'AVAILABLE' && !s.isTrainingAvailable) return false;
          if (availabilityFilter === 'UNAVAILABLE' && s.isTrainingAvailable) return false;
          if (!q) return true;
          return (
            s.name.toLowerCase().includes(q) ||
            c.name.toLowerCase().includes(q) ||
            (s.description || '').toLowerCase().includes(q)
          );
        }),
      }))
      .filter((c) => c.skills.length > 0);
  }, [categories, selectedCat, availabilityFilter, search]);

  const handleOpenVideo = async (video) => {
    window.open(video.youtubeUrl, '_blank', 'noopener,noreferrer');
    try {
      await recordRookieVideoOpen(token, video.id);
      setNotice(`Recorded view for "${video.title}".`);
      await loadAll();
    } catch {
      // Non-blocking
    }
  };

  const handleSubmitRequest = async (e) => {
    e.preventDefault();
    if (!requestSkill) return;
    setSubmittingRequest(true);
    setError('');
    setNotice('');
    try {
      await requestRookieTraining(token, {
        skillId: requestSkill.id,
        preferredCentreId: preferredCentreId || undefined,
        requestNotes: requestNotes.trim() || undefined,
      });
      setRequestSkill(null);
      setRequestNotes('');
      setNotice(`Training request submitted for ${requestSkill.name}. Your City / Centre Manager will assign your centre & daily time slot shortly.`);
      await loadAll();
    } catch (err) {
      setError(err.message || 'Could not submit training request');
    } finally {
      setSubmittingRequest(false);
    }
  };

  if (loading) {
    return (
      <div className="page-content ta-page">
        <div className="page-header">
          <h1 className="page-title">Rookie Training Academy</h1>
          <p className="page-subtitle">Loading your daily training time slot, attendance calendar, YouTube videos, and tests...</p>
        </div>
        <SkeletonCardGrid count={4} />
      </div>
    );
  }

  const passedTestsCount = (activeEnrollment?.tests || []).filter((t) => t.result === 'PASS').length;
  const totalTestsCount = (activeEnrollment?.tests || []).length;

  return (
    <div className="page-content ta-page">
      {/* Header */}
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">Rookie Training Academy</h1>
          <p className="page-subtitle">
            Track your daily centre timing, attendance calendar from start to finish, YouTube video modules, and weekly/final tests.
          </p>
        </div>
        <button type="button" className="btn btn-outline btn-sm" onClick={loadAll}>
          <HiOutlineArrowPath size={16} /> Refresh
        </button>
      </div>

      {error && (
        <div style={{ background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca', padding: '12px 16px', borderRadius: '12px', fontSize: '0.88rem', fontWeight: 600 }}>
          {error}
        </div>
      )}
      {notice && (
        <div style={{ background: '#ecfdf5', color: '#065f46', border: '1px solid #a7f3d0', padding: '12px 16px', borderRadius: '12px', fontSize: '0.88rem', fontWeight: 600 }}>
          {notice}
        </div>
      )}

      {activeEnrollment ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* At-Risk Banner */}
          {activeEnrollment.metrics?.isAtRisk && (
            <div style={{ background: '#fef2f2', border: '1.5px solid #f87171', borderRadius: '16px', padding: '14px 18px', display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
              <HiOutlineExclamationTriangle size={24} style={{ color: '#dc2626', flexShrink: 0, marginTop: '2px' }} />
              <div>
                <div style={{ fontWeight: 800, color: '#991b1b' }}>Attendance Warning — Training At Risk</div>
                <div style={{ fontSize: '0.84rem', color: '#7f1d1d', marginTop: '2px' }}>
                  You have {activeEnrollment.consecutiveAbsences} consecutive absence(s) or attendance below {activeEnrollment.minAttendancePct}%.
                  Leaving training mid-way or repeated absence permanently disables your current training request.
                </div>
              </div>
            </div>
          )}

          {/* Hero Schedule Banner: Daily Time Slot & Centre Clearly Highlighted */}
          <div className="ta-hero-banner">
            <div style={{ flex: '1 1 520px' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#93c5fd', letterSpacing: '0.05em' }}>
                  {activeEnrollment.enrollmentCode} · {activeEnrollment.skill?.category?.name}
                </span>
                <span className={`pill ${STATUS_PILL[activeEnrollment.status]?.cls || 's-info'}`}>
                  {STATUS_PILL[activeEnrollment.status]?.label || activeEnrollment.status}
                </span>
              </div>

              <h2 style={{ margin: '6px 0 4px', fontSize: '1.45rem', fontWeight: 800, color: '#ffffff' }}>
                {activeEnrollment.skill?.name} — Centre Training
              </h2>

              {activeEnrollment.status === 'REQUESTED' ? (
                <div style={{ marginTop: '10px', background: 'rgba(254, 243, 199, 0.16)', border: '1px solid rgba(252, 211, 77, 0.45)', borderRadius: '12px', padding: '12px 14px', color: '#fef3c7', fontSize: '0.86rem' }}>
                  <strong>Waiting for Manager Slot Assignment:</strong> Once your Centre Manager approves your request, your daily centre reporting time, start date, and attendance calendar will activate here. Meanwhile, you can start watching all required YouTube videos below!
                </div>
              ) : (
                <div className="ta-schedule-strip">
                  <div className="ta-schedule-tile">
                    <div className="ta-schedule-tile-label">Daily Training Time Slot</div>
                    <div className="ta-schedule-tile-val" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <HiOutlineClock size={17} style={{ color: '#86efac' }} />
                      {activeEnrollment.dailyStartTime} – {activeEnrollment.dailyEndTime}
                    </div>
                  </div>
                  <div className="ta-schedule-tile">
                    <div className="ta-schedule-tile-label">Training Centre</div>
                    <div className="ta-schedule-tile-val" style={{ display: 'flex', alignItems: 'flex-start', gap: '6px' }}>
                      <HiOutlineMapPin size={17} style={{ color: '#93c5fd', flexShrink: 0, marginTop: '2px' }} />
                      <span>
                        {activeEnrollment.centre?.name}
                        <span style={{ display: 'block', fontSize: '0.72rem', fontWeight: 500, color: '#cbd5e1' }}>
                          {activeEnrollment.centre?.address}
                        </span>
                      </span>
                    </div>
                  </div>
                  <div className="ta-schedule-tile">
                    <div className="ta-schedule-tile-label">Start → End Date</div>
                    <div className="ta-schedule-tile-val">
                      {activeEnrollment.startDateIso} → {activeEnrollment.expectedEndDateIso}
                      <span style={{ display: 'block', fontSize: '0.72rem', fontWeight: 500, color: '#cbd5e1' }}>
                        Weekly Off: {WEEKDAY_NAMES[activeEnrollment.weeklyOffDay ?? 0]}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 4 KPI Strip */}
          <div className="ta-kpi-grid">
            <div className="ta-kpi-card">
              <div className="ta-kpi-icon" style={{ background: '#eff6ff', color: '#1d4ed8' }}>
                <HiOutlineCalendarDays />
              </div>
              <div>
                <div className="ta-kpi-label">Training Day</div>
                <div className="ta-kpi-value">
                  {activeEnrollment.metrics?.currentDayNumber || 0} / {activeEnrollment.metrics?.totalPlannedDays}
                </div>
                <div className="ta-kpi-sub">
                  {activeEnrollment.extraDaysAdded > 0 ? `+${activeEnrollment.extraDaysAdded} extra days added` : 'Base course duration'}
                </div>
              </div>
            </div>

            <div className="ta-kpi-card">
              <div className="ta-kpi-icon" style={{ background: activeEnrollment.metrics?.attendanceMet ? '#ecfdf5' : '#fef2f2', color: activeEnrollment.metrics?.attendanceMet ? '#16a34a' : '#dc2626' }}>
                <HiOutlineCheckCircle />
              </div>
              <div>
                <div className="ta-kpi-label">Your Attendance</div>
                <div className="ta-kpi-value" style={{ color: activeEnrollment.metrics?.attendanceMet ? '#166534' : '#991b1b' }}>
                  {activeEnrollment.metrics?.attendancePct}%
                </div>
                <div className="ta-kpi-sub">
                  Min Required: {activeEnrollment.minAttendancePct}% ({activeEnrollment.metrics?.presentDays}P · {activeEnrollment.metrics?.lateDays}L · {activeEnrollment.metrics?.absentDays}A)
                </div>
              </div>
            </div>

            <div className="ta-kpi-card">
              <div className="ta-kpi-icon" style={{ background: '#fef2f2', color: '#dc2626' }}>
                <HiOutlinePlayCircle />
              </div>
              <div>
                <div className="ta-kpi-label">Videos Watched</div>
                <div className="ta-kpi-value">
                  {activeEnrollment.metrics?.completedVideosCount} / {activeEnrollment.metrics?.requiredVideosCount}
                </div>
                <div className="ta-kpi-sub">Click poster cards to watch</div>
              </div>
            </div>

            <div className="ta-kpi-card">
              <div className="ta-kpi-icon" style={{ background: '#fffbeb', color: '#d97706' }}>
                <HiOutlineTrophy />
              </div>
              <div>
                <div className="ta-kpi-label">Tests Passed</div>
                <div className="ta-kpi-value">
                  {passedTestsCount} / {totalTestsCount}
                </div>
                <div className="ta-kpi-sub">Weekly + Final Test</div>
              </div>
            </div>
          </div>

          {/* 2-Column Main Section: Attendance Calendar (Left) + Tests (Right) */}
          <div className="ta-workspace-grid">
            <div className="ta-panel">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
                <div>
                  <h3 style={{ margin: 0, fontWeight: 800, fontSize: '1.08rem', color: '#0f172a', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <HiOutlineCalendarDays size={20} style={{ color: '#2563eb' }} />
                    Daily Attendance Calendar
                  </h3>
                  <p style={{ margin: '3px 0 0', fontSize: '0.78rem', color: '#64748b' }}>
                    Shows your attendance from Start Date ({activeEnrollment.startDateIso || 'TBD'}) to End Date ({activeEnrollment.expectedEndDateIso || 'TBD'}).
                  </p>
                </div>
                <span className={`pill ${activeEnrollment.metrics?.attendanceMet ? 's-ok' : 's-bad'}`}>
                  {activeEnrollment.metrics?.attendedDays} / {activeEnrollment.metrics?.workingDaysMarked} Working Days
                </span>
              </div>

              {activeEnrollment.startDateIso ? (
                <TrainingAttendanceCalendar
                  startDateIso={activeEnrollment.startDateIso}
                  expectedEndDateIso={activeEnrollment.expectedEndDateIso}
                  weeklyOffDay={activeEnrollment.weeklyOffDay}
                  attendances={activeEnrollment.attendances}
                />
              ) : (
                <div style={{ padding: '28px', textAlign: 'center', color: '#64748b', background: '#f8fafc', borderRadius: '12px', border: '1px dashed #cbd5e1' }}>
                  Your Start-to-End Attendance Calendar will appear here as soon as your Centre Manager approves your centre &amp; daily batch time.
                </div>
              )}
            </div>

            <div className="ta-panel">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
                <div>
                  <h3 style={{ margin: 0, fontWeight: 800, fontSize: '1.08rem', color: '#0f172a', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <HiOutlineTrophy size={20} style={{ color: '#d97706' }} />
                    Weekly &amp; Final Test Marks
                  </h3>
                  <p style={{ margin: '3px 0 0', fontSize: '0.78rem', color: '#64748b' }}>
                    Pass weekly checks and the Final Certification Test (60/100) to unlock Junior level.
                  </p>
                </div>
              </div>

              {activeEnrollment.tests?.length === 0 ? (
                <div style={{ padding: '28px', textAlign: 'center', color: '#64748b', background: '#f8fafc', borderRadius: '12px', border: '1px dashed #cbd5e1' }}>
                  Weekly and Final test dates will appear once your batch schedule is assigned.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {activeEnrollment.tests.map((test) => {
                    const isFinal = test.testType === 'FINAL_TEST';
                    const badge = TEST_BADGE[test.result] || TEST_BADGE.PENDING;
                    const schedIso = test.scheduledDateIso || (typeof test.scheduledDate === 'string' ? test.scheduledDate.slice(0, 10) : '');
                    const isLocked = test.isUnlocked === false && test.result === 'PENDING';
                    return (
                      <div
                        key={test.id}
                        style={{
                          padding: '12px 14px',
                          borderRadius: '12px',
                          border: isFinal ? '1.5px solid #93c5fd' : '1px solid #e2e8f0',
                          background: isLocked ? '#f1f5f9' : isFinal ? '#eff6ff' : '#f8fafc',
                          opacity: isLocked ? 0.85 : 1,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <div style={{ fontWeight: 800, fontSize: '0.92rem', color: '#0f172a' }}>
                            {isFinal ? 'Final Certification Test (Rookie → Junior)' : `Week ${test.weekNumber} Evaluation`}
                          </div>
                          <span className={`pill ${isLocked ? 's-warn' : badge.cls}`}>
                            {isLocked
                              ? (test.unlocksInDays > 0 ? `Locked · ${test.unlocksInDays}d left` : 'Locked')
                              : badge.label}
                          </span>
                        </div>
                        <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '4px' }}>
                          {isLocked ? 'Unlocks On:' : 'Scheduled Date:'} <strong>{schedIso}</strong>
                          {test.extraDaysAdded > 0 && (
                            <span style={{ marginLeft: '10px', color: '#b45309', fontWeight: 700 }}>
                              +{test.extraDaysAdded} Extra Days Added
                            </span>
                          )}
                        </div>
                        {isLocked && test.lockReason && (
                          <div style={{ fontSize: '0.75rem', color: '#92400e', marginTop: '4px', fontWeight: 600 }}>
                            {test.lockReason}
                          </div>
                        )}
                        {test.totalMarks !== null && test.totalMarks !== undefined && (
                          <div style={{ marginTop: '8px', display: 'flex', flexWrap: 'wrap', gap: '10px', fontSize: '0.8rem', background: '#ffffff', padding: '8px 10px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                            <span><strong>Total: {test.totalMarks}/100</strong></span>
                            <span>Practical: {test.practicalMarks}/50</span>
                            <span>Theory: {test.theoryMarks}/30</span>
                            <span>Discipline: {test.disciplineMarks}/20</span>
                          </div>
                        )}
                        {test.adminNotes && (
                          <div style={{ fontSize: '0.78rem', color: '#334155', marginTop: '6px' }}>
                            Trainer Note: {test.adminNotes}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* YouTube Training Videos Section */}
          <div className="ta-panel">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '14px' }}>
              <div>
                <h3 style={{ margin: 0, fontWeight: 800, fontSize: '1.08rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <HiOutlinePlayCircle size={22} style={{ color: '#dc2626' }} />
                  Training Video Modules (Click Poster to Watch on YouTube)
                </h3>
                <p style={{ margin: '3px 0 0', fontSize: '0.8rem', color: '#64748b' }}>
                  Every video poster redirects directly to YouTube and automatically records your watch status.
                </p>
              </div>
              <span className={`pill ${activeEnrollment.metrics?.allVideosCompleted ? 's-ok' : 's-warn'}`}>
                {activeEnrollment.metrics?.completedVideosCount} of {activeEnrollment.metrics?.requiredVideosCount} Completed
              </span>
            </div>

            {activeEnrollment.videos?.length === 0 ? (
              <div style={{ color: '#64748b', fontSize: '0.88rem' }}>No videos assigned for this skill yet.</div>
            ) : (
              <div className="ta-video-grid">
                {activeEnrollment.videos.map((vid) => (
                  <div
                    key={vid.id}
                    className={`ta-video-card ${vid.isCompleted ? 'done' : ''}`}
                    onClick={() => handleOpenVideo(vid)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === 'Enter' && handleOpenVideo(vid)}
                  >
                    <div style={{ position: 'relative', aspectRatio: '16 / 9', background: '#0f172a', overflow: 'hidden' }}>
                      <img
                        src={vid.thumbnailUrl}
                        alt={vid.title}
                        loading="lazy"
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                      />
                      <div
                        style={{
                          position: 'absolute',
                          inset: 0,
                          background: 'linear-gradient(to top, rgba(15,23,42,0.72), rgba(15,23,42,0.08))',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <div
                          style={{
                            width: '50px',
                            height: '50px',
                            borderRadius: '50%',
                            background: 'rgba(220, 38, 38, 0.94)',
                            color: '#fff',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            boxShadow: '0 6px 20px rgba(0,0,0,0.35)',
                          }}
                        >
                          <HiOutlinePlayCircle size={28} />
                        </div>
                      </div>
                      <span
                        style={{
                          position: 'absolute',
                          top: '10px',
                          left: '10px',
                          background: vid.isCore ? 'rgba(37,99,235,0.92)' : 'rgba(15,23,42,0.85)',
                          color: '#fff',
                          fontSize: '0.68rem',
                          fontWeight: 700,
                          padding: '3px 8px',
                          borderRadius: '999px',
                        }}
                      >
                        {vid.isCore ? 'Mandatory Core' : activeEnrollment.skill?.name}
                      </span>
                      {vid.durationLabel && (
                        <span
                          style={{
                            position: 'absolute',
                            bottom: '8px',
                            right: '8px',
                            background: 'rgba(0,0,0,0.82)',
                            color: '#fff',
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            padding: '2px 7px',
                            borderRadius: '6px',
                          }}
                        >
                          {vid.durationLabel}
                        </span>
                      )}
                    </div>

                    <div style={{ padding: '12px 14px', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '8px' }}>
                      <div>
                        <div style={{ fontWeight: 800, fontSize: '0.9rem', color: '#0f172a', lineHeight: 1.35 }}>
                          {vid.title}
                        </div>
                        {vid.channelName && (
                          <div style={{ fontSize: '0.74rem', color: '#64748b', marginTop: '3px' }}>{vid.channelName}</div>
                        )}
                        {vid.description && (
                          <div style={{ fontSize: '0.78rem', color: '#475569', marginTop: '5px', lineHeight: 1.4 }}>
                            {vid.description}
                          </div>
                        )}
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '8px', borderTop: '1px solid #f1f5f9', fontSize: '0.78rem', fontWeight: 700 }}>
                        {vid.isCompleted ? (
                          <span style={{ color: '#16a34a', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <HiOutlineCheckCircle size={16} /> Watched ({vid.openedCount}x)
                          </span>
                        ) : (
                          <span style={{ color: '#dc2626' }}>Required to Watch</span>
                        )}
                        <span style={{ color: '#2563eb', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          Watch on YouTube <HiOutlineArrowTopRightOnSquare size={14} />
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* ── NO ACTIVE ENROLLMENT: PAST STATUS + SERVICE CATALOG ─────────── */
        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          {latestPast && (
            <div
              className="ta-panel"
              style={{
                border: latestPast.status === 'COMPLETED_PROMOTED' ? '1.5px solid #86efac' : '1.5px solid #fca5a5',
                background: latestPast.status === 'COMPLETED_PROMOTED' ? '#f0fdf4' : '#fef2f2',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                <div>
                  <div style={{ fontWeight: 800, fontSize: '1rem', color: latestPast.status === 'COMPLETED_PROMOTED' ? '#166534' : '#991b1b' }}>
                    Previous Request ({latestPast.enrollmentCode}) — {latestPast.skill?.name}
                  </div>
                  <div style={{ fontSize: '0.84rem', color: '#475569', marginTop: '4px' }}>
                    {latestPast.status === 'DROPPED_OUT'
                      ? `This training request was permanently disabled due to mid-training dropout (${latestPast.disabledReason || 'Dropout'}). Submit a fresh request below when eligible.`
                      : latestPast.status === 'FAILED_CLOSED'
                      ? `This training batch closed after final assessment (${latestPast.disabledReason || 'Needs retake'}). Submit a new training request below.`
                      : latestPast.status === 'COMPLETED_PROMOTED'
                      ? 'You successfully completed training and were promoted to Junior Worker!'
                      : `Status: ${latestPast.status} (${latestPast.disabledReason || ''})`}
                  </div>
                </div>
                <span className={`pill ${STATUS_PILL[latestPast.status]?.cls || 's-info'}`}>
                  {STATUS_PILL[latestPast.status]?.label || latestPast.status}
                </span>
              </div>

              {cooldown.inCooldown && (
                <div style={{ marginTop: '10px', fontSize: '0.82rem', fontWeight: 700, color: '#991b1b' }}>
                  Dropout re-apply cooldown active until {String(cooldown.cooldownEndsAt).slice(0, 10)}.
                </div>
              )}
            </div>
          )}

          {/* Catalog Filter Bar */}
          <div className="ta-panel">
            <div style={{ marginBottom: '12px' }}>
              <h2 style={{ margin: 0, fontWeight: 800, fontSize: '1.12rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <HiOutlineAcademicCap size={22} style={{ color: '#2563eb' }} />
                Choose a Service for Centre Training
              </h2>
              <p style={{ margin: '4px 0 0', fontSize: '0.83rem', color: '#64748b' }}>
                Training days depend on the service (10–45 days). Risky or licensed services (Driving, Cooking, Medical, etc.) show <strong>No Training Available</strong>.
              </p>
            </div>

            <div className="ta-filter-bar" style={{ padding: 0, border: 'none', boxShadow: 'none', gridTemplateColumns: 'minmax(220px, 1.5fr) repeat(2, minmax(160px, 1fr))' }}>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search service (e.g. AC, Plumber, CCTV, Driving...)"
                className="input-field"
              />
              <select value={selectedCat} onChange={(e) => setSelectedCat(e.target.value)} className="input-field">
                <option value="ALL">All 19 Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.slug}>{c.name}</option>
                ))}
              </select>
              <select value={availabilityFilter} onChange={(e) => setAvailabilityFilter(e.target.value)} className="input-field">
                <option value="ALL">All Services</option>
                <option value="AVAILABLE">Training Available Only</option>
                <option value="UNAVAILABLE">No Training Available</option>
              </select>
            </div>
          </div>

          {/* Categories & Skills Grid */}
          {filteredCategories.map((cat) => (
            <div key={cat.id} className="ta-panel">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <h3 style={{ margin: 0, fontWeight: 800, fontSize: '1rem', color: '#0f172a' }}>{cat.name}</h3>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>{cat.skills.length} skills</span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: '12px' }}>
                {cat.skills.map((skill) => {
                  const available = skill.isTrainingAvailable && skill.trainingDays > 0;
                  const alreadyCertified = skill.workerSkillLevel === 'JUNIOR' || skill.workerSkillLevel === 'SENIOR';
                  return (
                    <div
                      key={skill.id}
                      style={{
                        border: available ? '1.5px solid #cbd5e1' : '1px dashed #cbd5e1',
                        borderRadius: '12px',
                        padding: '14px',
                        background: available ? '#fff' : '#f8fafc',
                        opacity: available ? 1 : 0.85,
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        gap: '10px',
                      }}
                    >
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                          <div style={{ fontWeight: 800, fontSize: '0.94rem', color: '#0f172a' }}>{skill.name}</div>
                          {available ? (
                            <span className="pill s-ok" style={{ whiteSpace: 'nowrap' }}>{skill.trainingDays} Days</span>
                          ) : (
                            <span className="pill s-bad" style={{ whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                              <HiOutlineNoSymbol size={13} /> No Training
                            </span>
                          )}
                        </div>

                        {available ? (
                          <div style={{ fontSize: '0.78rem', color: '#475569', marginTop: '6px' }}>
                            Min Attendance: <strong>{skill.minAttendancePct}%</strong> · {skill.videoCount} YouTube Video(s) · Weekly + Final Test
                          </div>
                        ) : (
                          <div style={{ fontSize: '0.78rem', color: '#991b1b', marginTop: '6px', lineHeight: 1.4 }}>
                            <strong>No training available:</strong> {skill.trainingUnavailableReason || 'Not offered at training centres.'}
                          </div>
                        )}
                      </div>

                      {available && !alreadyCertified && (
                        <button
                          type="button"
                          disabled={cooldown.inCooldown}
                          onClick={() => setRequestSkill({ ...skill, categoryName: cat.name })}
                          className="btn btn-primary btn-sm"
                          style={{ width: '100%' }}
                        >
                          <HiOutlineSparkles size={15} />
                          {cooldown.inCooldown ? 'Cooldown Active' : 'Request Centre Training'}
                        </button>
                      )}

                      {alreadyCertified && (
                        <span className="pill s-ok" style={{ textAlign: 'center' }}>Already Certified ({skill.workerSkillLevel})</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Request Training Modal */}
      {requestSkill && createPortal(
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.55)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div className="ta-panel" style={{ width: 'min(480px, 100%)', position: 'relative' }}>
            <button
              type="button"
              onClick={() => setRequestSkill(null)}
              style={{ position: 'absolute', top: '14px', right: '14px', border: 'none', background: 'transparent', cursor: 'pointer', color: '#64748b' }}
              aria-label="Close"
            >
              <HiOutlineXMark size={22} />
            </button>

            <h3 style={{ margin: '0 0 6px', fontWeight: 800 }}>Request Centre Training</h3>
            <p style={{ margin: '0 0 14px', fontSize: '0.84rem', color: '#475569' }}>
              <strong>{requestSkill.name}</strong> ({requestSkill.categoryName}) · <strong>{requestSkill.trainingDays} Days</strong> · Minimum {requestSkill.minAttendancePct}% Attendance
            </p>

            <form onSubmit={handleSubmitRequest} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, marginBottom: '6px' }}>Preferred Training Centre</label>
                <select value={preferredCentreId} onChange={(e) => setPreferredCentreId(e.target.value)} className="input-field">
                  {centres.map((c) => (
                    <option key={c.id} value={c.id}>{c.name} ({c.city})</option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, marginBottom: '6px' }}>Preferred Timing / Note (Optional)</label>
                <textarea
                  rows={3}
                  value={requestNotes}
                  onChange={(e) => setRequestNotes(e.target.value)}
                  placeholder="e.g. Available for morning batch (10 AM - 1 PM)..."
                  className="input-field"
                />
              </div>

              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '6px' }}>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setRequestSkill(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary btn-sm" disabled={submittingRequest}>
                  {submittingRequest ? 'Submitting...' : 'Submit Training Request'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

const WorkerTraining = () => (
  <WorkerAccessGuard capability="canAccessTraining" title="Training Access Locked">
    <WorkerTrainingInner />
  </WorkerAccessGuard>
);

export default WorkerTraining;
