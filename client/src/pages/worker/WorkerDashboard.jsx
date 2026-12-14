import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import {
  HiOutlineCalendarDays,
  HiOutlineCheckCircle,
  HiOutlineClipboardDocumentCheck,
  HiOutlineBell,
  HiOutlineMapPin,
  HiOutlineAcademicCap,
  HiOutlineShieldCheck,
  HiOutlinePlusCircle,
  HiOutlineLockClosed,
  HiOutlineIdentification,
} from 'react-icons/hi2';
import { useWorkerAuth } from './useWorkerAuth';
import {
  applyForSkills,
  compressImageToDataUrl,
  confirmAssessmentAppointment,
  fetchServiceCatalog,
  fetchWorkerDashboard,
  fetchWorkerIdCard,
  markAllWorkerNotificationsRead,
  respondToInfoRequest,
  saveWorkerNotificationPrefs,
  setWorkerSession,
  uploadWorkerProfilePhoto,
} from './workerApi';
import { getSession, saveSession } from '../../utils/authSession';
import WorkerIDCardModal from '../../components/WorkerIDCardModal';
import {
  getRealtimePrefs,
  playAlertSound,
  requestBrowserNotificationPermission,
  setRealtimePrefs,
  subscribeRealtimeEvent,
  unlockAlertAudio,
} from '../../utils/realtimeClient';
import '../Dashboard.css';
import './WorkerPages.css';
import JuniorSelfMentorshipCard from '../../components/JuniorSelfMentorshipCard';

const STATUS_BADGE = {
  SUBMITTED: { label: 'Application Submitted', cls: 's-info' },
  UNDER_REVIEW: { label: 'Under Admin Review', cls: 's-info' },
  INFO_REQUESTED: { label: 'Info Requested', cls: 's-warn' },
  APPROVED_FOR_ASSESSMENT: { label: 'Approved for Practical Test', cls: 's-info' },
  ASSESSMENT_SCHEDULED: { label: 'Assessment Scheduled', cls: 's-warn' },
  ASSESSMENT_COMPLETED: { label: 'Assessment Completed', cls: 's-info' },
  APPROVED: { label: 'Skill Approved', cls: 's-ok' },
  REJECTED: { label: 'Rejected', cls: 's-bad' },
  RETEST_REQUIRED: { label: 'Retest Required', cls: 's-warn' },
};

const WorkerDashboard = () => {
  const { token, user, workerTier, refreshProfile } = useWorkerAuth();
  const [dashboard, setDashboard] = useState(null);
  const [catalog, setCatalog] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionMsg, setActionMsg] = useState('');

  // Info response state
  const [infoResponses, setInfoResponses] = useState({});
  const [respondingId, setRespondingId] = useState('');
  // Additional skill modal
  const [showApplyModal, setShowApplyModal] = useState(false);
  const [selectedSkillIds, setSelectedSkillIds] = useState([]);
  const [experienceNotes, setExperienceNotes] = useState('');
  const [submittingSkills, setSubmittingSkills] = useState(false);
  const [modalError, setModalError] = useState('');
  const [idCard, setIdCard] = useState(null);
  const [showIdCardModal, setShowIdCardModal] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);

  const loadData = async () => {
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const [dash, cats, card] = await Promise.all([
        fetchWorkerDashboard(token),
        fetchServiceCatalog().catch(() => []),
        fetchWorkerIdCard(token).catch(() => null),
      ]);
      setDashboard(dash);
      setCatalog(cats);
      setIdCard(card);
      await refreshProfile().catch(() => {});
    } catch (err) {
      setError(err.message || 'Could not load worker dashboard');
    } finally {
      setLoading(false);
    }
  };

  const handleDashboardPhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoBusy(true);
    setError('');
    setActionMsg('');
    try {
      const dataUrl = await compressImageToDataUrl(file, 420);
      const res = await uploadWorkerProfilePhoto(token, dataUrl);
      const savedAvatar = res.avatarUrl || dataUrl;
      const sess = getSession();
      if (sess?.user) {
        const updatedSess = { ...sess, user: { ...sess.user, avatarUrl: savedAvatar } };
        saveSession(updatedSess);
        setWorkerSession(updatedSess);
      }
      if (res.idCard) setIdCard(res.idCard);
      await refreshProfile().catch(() => {});
      setActionMsg('Photo updated on your Profile and Official ID Card!');
    } catch (err) {
      setError(err.message || 'Failed to upload photo');
    } finally {
      setPhotoBusy(false);
    }
  };

  useEffect(() => {
    loadData();
    const onRefresh = () => loadData();
    const unsubPromoted = subscribeRealtimeEvent('worker:promoted_senior', onRefresh);
    const unsubHold = subscribeRealtimeEvent('worker:junior_review_hold', onRefresh);
    return () => {
      unsubPromoted();
      unsubHold();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const handleConfirmAppointment = async (appointmentId) => {
    try {
      await confirmAssessmentAppointment(token, appointmentId);
      setActionMsg('Assessment appointment confirmed.');
      await loadData();
    } catch (err) {
      setError(err.message || 'Failed to confirm appointment');
    }
  };

  const handleRespondInfo = async (applicationId) => {
    const text = (infoResponses[applicationId] || '').trim();
    if (!text) {
      setError('Please enter your response before submitting.');
      return;
    }
    setRespondingId(applicationId);
    setError('');
    setActionMsg('');
    try {
      await respondToInfoRequest(token, applicationId, text);
      setActionMsg('Your response has been submitted to Admin.');
      setInfoResponses((p) => ({ ...p, [applicationId]: '' }));
      await loadData();
    } catch (err) {
      setError(err.message || 'Failed to submit response');
    } finally {
      setRespondingId('');
    }
  };

  const handleApplyMoreSkills = async (e) => {
    e.preventDefault();
    if (selectedSkillIds.length === 0) return;
    setSubmittingSkills(true);
    setModalError('');
    setError('');
    try {
      await applyForSkills(token, {
        skillIds: selectedSkillIds,
        experienceYears: dashboard?.profile?.yearsOfExperience || 0,
        experienceNotes: experienceNotes.trim() || undefined,
      });
      setShowApplyModal(false);
      setSelectedSkillIds([]);
      setExperienceNotes('');
      setActionMsg('New skill application(s) submitted!');
      await loadData();
    } catch (err) {
      setModalError(err.message || 'Failed to submit skill application');
    } finally {
      setSubmittingSkills(false);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await markAllWorkerNotificationsRead(token);
      await loadData();
    } catch {
      // ignore
    }
  };

  if (loading && !dashboard) {
    return (
      <div className="page-content">
        <div className="card" style={{ padding: '32px', textAlign: 'center' }}>
          Loading your Worker Onboarding & Skill Portal...
        </div>
      </div>
    );
  }

  const profile = dashboard?.profile;
  const access = dashboard?.access;
  const applications = dashboard?.applications || [];
  const appointments = dashboard?.appointments || [];
  const results = dashboard?.results || [];
  const approvedSkills = dashboard?.approvedSkills || [];
  const training = dashboard?.trainingProgress || [];
  const notifications = dashboard?.notifications || [];
  const rookieTraining = dashboard?.rookieTraining || null;
  const activeTraining = rookieTraining?.activeEnrollment || null;
  const appliedSkillIds = new Set(applications.map((a) => a.skillId));

  return (
    <div className="page-content">
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px', flexWrap: 'wrap' }}>
        <div>
          <h1 className="page-title">Welcome, {profile?.fullName || user?.fullName}</h1>
          <p className="page-subtitle">
            Worker ID: <strong>{profile?.workerCode}</strong> · City: <strong>{profile?.city}</strong>
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
          {workerTier && (
            <span style={{
              padding: '6px 14px',
              borderRadius: '20px',
              fontSize: '0.82rem',
              fontWeight: 700,
              background: workerTier.bg,
              color: workerTier.color,
            }}>
              {workerTier.label}
            </span>
          )}
          {idCard?.eligible && (
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setShowIdCardModal(true)}>
              <HiOutlineIdentification style={{ marginRight: '5px' }} /> View / Download ID Card
            </button>
          )}
          <Link to="/worker/profile" className="btn btn-outline btn-sm">
            Profile &amp; Photo
          </Link>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowApplyModal(true)}>
            <HiOutlinePlusCircle style={{ marginRight: '6px' }} /> Apply for New Skill
          </button>
        </div>
      </div>

      {error && (
        <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', padding: '12px 16px', borderRadius: '10px', marginBottom: '16px' }}>
          {error}
        </div>
      )}
      {actionMsg && (
        <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', color: '#166534', padding: '12px 16px', borderRadius: '10px', marginBottom: '16px' }}>
          {actionMsg}
        </div>
      )}

      {/* Access & Operational Status Banner */}
      <div className="card" style={{ padding: '18px 20px', marginBottom: '20px', background: access?.canAccessJobRequests ? '#f0fdf4' : '#fffbeb', border: access?.canAccessJobRequests ? '1px solid #bbf7d0' : '1px solid #fde68a' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            {access?.canAccessJobRequests ? (
              <HiOutlineShieldCheck size={28} style={{ color: '#16a34a' }} />
            ) : (
              <HiOutlineLockClosed size={28} style={{ color: '#d97706' }} />
            )}
            <div>
              <div style={{ fontWeight: 800, fontSize: '0.96rem', color: '#0f172a' }}>
                {access?.canAccessJobRequests
                  ? `Operational Access Active (${access.highestLevel})`
                  : 'Onboarding & Verification in Progress'}
              </div>
              <div style={{ fontSize: '0.85rem', color: '#475569', marginTop: '2px' }}>
                {access?.lockReason || `You have ${approvedSkills.length} approved skill(s).`}
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {access?.canAccessIndependentJobs && (
              <>
                <Link to="/worker/jobs" className="btn btn-primary btn-sm">
                  Open Jobs Cockpit
                </Link>
                <Link to="/worker/jobs?tab=myJuniors" className="btn btn-outline btn-sm">
                  My Juniors Team →
                </Link>
              </>
            )}
            {access?.canAccessSupervisedJobs && !access?.canAccessIndependentJobs && (
              <Link to="/worker/jobs?tab=supervised" className="btn btn-primary btn-sm">
                Open Supervised Jobs
              </Link>
            )}
            {access?.canAccessTraining && (
              <Link to="/worker/training" className="btn btn-primary btn-sm">
                <HiOutlineAcademicCap style={{ marginRight: '4px' }} />
                {activeTraining
                  ? `Training · ${activeTraining.metrics?.attendancePct ?? 100}% Att.`
                  : 'Open Rookie Training'}
              </Link>
            )}
            <Link to="/worker/profile" className="btn btn-outline btn-sm">Edit Profile</Link>
          </div>
        </div>
      </div>

      {/* Rookie Active Training & Daily Slot Summary Card */}
      {access?.canAccessTraining && !access?.canAccessJobRequests && (
        <div
          className="card"
          style={{
            padding: '18px 22px',
            marginBottom: '20px',
            background: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)',
            color: '#ffffff',
            borderRadius: '18px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '14px' }}>
            <div>
              <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#93c5fd', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                {activeTraining ? `${activeTraining.enrollmentCode} · Rookie Training Schedule` : 'Rookie Training Academy'}
              </div>
              <h3 style={{ margin: '4px 0', fontSize: '1.18rem', fontWeight: 800, color: '#ffffff' }}>
                {activeTraining
                  ? `${activeTraining.skill?.name} (${activeTraining.status === 'REQUESTED' ? 'Pending Manager Time Slot' : `${activeTraining.dailyStartTime} – ${activeTraining.dailyEndTime} Daily`})`
                  : 'Select a Service & Start Your Rookie Training'}
              </h3>
              <div style={{ fontSize: '0.84rem', color: '#dbeafe', marginTop: '4px' }}>
                {activeTraining ? (
                  activeTraining.status === 'REQUESTED' ? (
                    'Your City / Centre Manager will assign your Training Centre and daily time slot soon. Watch your YouTube modules now.'
                  ) : (
                    <>
                      Centre: <strong>{activeTraining.centre?.name}</strong> · Day <strong>{activeTraining.metrics?.currentDayNumber}/{activeTraining.metrics?.totalPlannedDays}</strong> · Attendance: <strong>{activeTraining.metrics?.attendancePct}%</strong> (Min {activeTraining.minAttendancePct}%)
                    </>
                  )
                ) : (
                  'Choose an eligible trade, watch YouTube training videos, attend daily centre classes, and pass tests to become Junior.'
                )}
              </div>
            </div>
            <Link
              to="/worker/training"
              className="btn btn-primary btn-sm"
              style={{ background: '#ffffff', color: '#1e3a8a', border: 'none', fontWeight: 800 }}
            >
              {activeTraining ? 'View Calendar, Slot & Videos →' : 'Choose Service & Apply →'}
            </Link>
          </div>
        </div>
      )}

      {/* Junior Mentorship Summary: Senior Mentor, Work Progress & All Reviews */}
      {dashboard?.juniorMentorship && (
        <JuniorSelfMentorshipCard mentorship={dashboard.juniorMentorship} />
      )}

      {/* Summary Stats */}
      <div className="sc-stats-4" style={{ marginBottom: '24px' }}>
        <div className="card" style={{ padding: '16px' }}>
          <div style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 600 }}>Applied Skills</div>
          <div style={{ fontSize: '1.6rem', fontWeight: 800, marginTop: '4px' }}>{applications.length}</div>
        </div>
        <div className="card" style={{ padding: '16px' }}>
          <div style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 600 }}>Approved Skills</div>
          <div style={{ fontSize: '1.6rem', fontWeight: 800, marginTop: '4px', color: '#16a34a' }}>{approvedSkills.length}</div>
        </div>
        <div className="card" style={{ padding: '16px' }}>
          <div style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 600 }}>Scheduled Tests</div>
          <div style={{ fontSize: '1.6rem', fontWeight: 800, marginTop: '4px', color: '#2563eb' }}>
            {appointments.filter((a) => ['SCHEDULED', 'RESCHEDULED', 'CONFIRMED'].includes(a.status)).length}
          </div>
        </div>
        <div className="card" style={{ padding: '16px' }}>
          <div style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 600 }}>Unread Notifications</div>
          <div style={{ fontSize: '1.6rem', fontWeight: 800, marginTop: '4px', color: '#d97706' }}>
            {notifications.filter((n) => !n.isRead).length}
          </div>
        </div>
      </div>

      {/* Approved Skills Section */}
      {approvedSkills.length > 0 && (
        <section className="card" style={{ padding: '20px', marginBottom: '20px' }}>
          <h2 style={{ fontSize: '1.05rem', fontWeight: 800, marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <HiOutlineCheckCircle style={{ color: '#16a34a' }} /> Approved Skills & Levels
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '12px' }}>
            {approvedSkills.map((item) => (
              <div key={item.id} style={{ padding: '14px', borderRadius: '10px', border: '1px solid #bbf7d0', background: '#f0fdf4' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong>{item.skill?.name}</strong>
                  <span className="pill s-ok">{item.currentLevel}</span>
                </div>
                <div style={{ fontSize: '0.78rem', color: '#475569', marginTop: '4px' }}>
                  {item.skill?.category?.name}
                </div>
                {item.currentLevel === 'JUNIOR' && (
                  <div style={{ fontSize: '0.78rem', color: '#1e40af', marginTop: '6px', fontWeight: 600 }}>
                    Supervised Jobs: {item.supervisedJobsCompleted} / {item.supervisedJobsRequired}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Practical Assessment Appointments */}
      <section className="card" style={{ padding: '20px', marginBottom: '20px' }}>
        <h2 style={{ fontSize: '1.05rem', fontWeight: 800, marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <HiOutlineCalendarDays style={{ color: '#2563eb' }} /> Practical Assessment Appointments
        </h2>
        {appointments.length === 0 ? (
          <p style={{ color: '#64748b', fontSize: '0.88rem' }}>
            No assessment appointments scheduled yet. Once Admin approves an application for assessment, your test slot will appear here.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {appointments.map((appt) => (
              <div key={appt.id} style={{ padding: '14px', borderRadius: '10px', border: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.94rem' }}>
                    {appt.skill?.name} <span className="pill s-info" style={{ marginLeft: '6px' }}>{appt.status}</span>
                  </div>
                  <div style={{ fontSize: '0.83rem', color: '#475569', marginTop: '4px' }}>
                    <strong>Date & Time:</strong> {new Date(appt.startTime).toLocaleString('en-IN')} – {new Date(appt.endTime).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                  </div>
                  <div style={{ fontSize: '0.83rem', color: '#475569' }}>
                    <HiOutlineMapPin style={{ verticalAlign: 'middle' }} /> <strong>{appt.centre?.name}</strong> — {appt.centre?.address}
                  </div>
                  {appt.assessor && (
                    <div style={{ fontSize: '0.8rem', color: '#64748b' }}>Assessor: {appt.assessor.fullName}</div>
                  )}
                  {appt.instructions && (
                    <div style={{ fontSize: '0.82rem', color: '#1e40af', marginTop: '4px' }}>
                      <strong>Instructions:</strong> {appt.instructions}
                    </div>
                  )}
                </div>
                {['SCHEDULED', 'RESCHEDULED'].includes(appt.status) && (
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => handleConfirmAppointment(appt.id)}>
                    Confirm Attendance
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Skill Applications Tracker */}
      <section className="card" style={{ padding: '20px', marginBottom: '20px' }}>
        <h2 style={{ fontSize: '1.05rem', fontWeight: 800, marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <HiOutlineClipboardDocumentCheck style={{ color: '#7c3aed' }} /> My Skill Applications
        </h2>
        {applications.length === 0 ? (
          <p style={{ color: '#64748b', fontSize: '0.88rem' }}>No skill applications yet. Click "Apply for New Skill" above.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {applications.map((app) => {
              const badge = STATUS_BADGE[app.status] || { label: app.status, cls: 's-info' };
              return (
                <div key={app.id} style={{ padding: '14px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>
                        {app.skill?.name} <span style={{ color: '#64748b', fontWeight: 500, fontSize: '0.82rem' }}>({app.skill?.category?.name})</span>
                      </div>
                      <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '2px' }}>
                        Application ID: <strong>{app.applicationCode}</strong> · Submitted: {new Date(app.submittedAt).toLocaleDateString('en-IN')}
                      </div>
                    </div>
                    <span className={`pill ${badge.cls}`}>{badge.label}</span>
                  </div>

                  <div style={{ fontSize: '0.84rem', color: '#334155', marginTop: '8px' }}>
                    <strong>Next Step:</strong> {app.nextAction}
                  </div>

                  {app.adminInstructions && (
                    <div style={{ fontSize: '0.82rem', color: '#1e40af', marginTop: '6px', background: '#eff6ff', padding: '8px 10px', borderRadius: '8px' }}>
                      <strong>Admin Instructions:</strong> {app.adminInstructions}
                    </div>
                  )}

                  {app.rejectionReason && (
                    <div style={{ fontSize: '0.82rem', color: '#b91c1c', marginTop: '6px', background: '#fef2f2', padding: '8px 10px', borderRadius: '8px' }}>
                      <strong>Rejection Reason:</strong> {app.rejectionReason}
                    </div>
                  )}

                  {app.status === 'INFO_REQUESTED' && (
                    <div style={{ marginTop: '10px', padding: '10px', background: '#fffbeb', borderRadius: '8px', border: '1px solid #fde68a' }}>
                      <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#92400e', marginBottom: '6px' }}>
                        Admin Request: {app.infoRequestMessage}
                      </div>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <input
                          type="text"
                          className="form-input"
                          style={{ flex: 1 }}
                          placeholder="Enter your response..."
                          value={infoResponses[app.id] || ''}
                          onChange={(e) => setInfoResponses((p) => ({ ...p, [app.id]: e.target.value }))}
                        />
                        <button
                          type="button"
                          disabled={respondingId === app.id}
                          className="btn btn-primary btn-sm"
                          onClick={() => handleRespondInfo(app.id)}
                        >
                          {respondingId === app.id ? 'Sending...' : 'Send Response'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Assessment Results History */}
      {results.length > 0 && (
        <section className="card" style={{ padding: '20px', marginBottom: '20px' }}>
          <h2 style={{ fontSize: '1.05rem', fontWeight: 800, marginBottom: '12px' }}>Practical Assessment Results</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {results.map((r) => (
              <div key={r.id} style={{ padding: '12px', borderRadius: '10px', border: '1px solid #e2e8f0', fontSize: '0.85rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                  <strong>{r.skill?.name} — Attempt #{r.attemptNumber}</strong>
                  <span className={`pill ${r.outcome === 'PASS' ? 's-ok' : 's-warn'}`}>
                    {r.outcome} {r.assignedLevel ? `· Level: ${r.assignedLevel}` : ''}
                  </span>
                </div>
                <div style={{ color: '#475569', marginTop: '4px' }}>
                  Scores: Safety <strong>{r.safetyScore}</strong>/100 · Quality <strong>{r.qualityScore}</strong>/100 · Technical <strong>{r.technicalScore}</strong>/100
                </div>
                <div style={{ color: '#334155', marginTop: '4px' }}>{r.practicalObservations}</div>
                {r.adminNotes && <div style={{ color: '#64748b', marginTop: '4px' }}>Notes: {r.adminNotes}</div>}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Real-Time Sound, Vibration & Browser Notification Preferences */}
      <section className="card" style={{ padding: '20px', marginBottom: '20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <h2 style={{ fontSize: '1.02rem', fontWeight: 800, margin: 0 }}>Real-Time Dispatch & Sound Alerts</h2>
            <p style={{ fontSize: '0.82rem', color: '#64748b', margin: '4px 0 0' }}>
              Configure job popup sound chimes, vibration, and browser desktop notifications.
              {dashboard?.profile?.socketConnected ? ' · Live Socket Connected' : ''}
            </p>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={async () => {
                const curr = getRealtimePrefs();
                const next = setRealtimePrefs({ soundEnabled: !curr.soundEnabled });
                await saveWorkerNotificationPrefs(token, next).catch(() => {});
                if (next.soundEnabled) {
                  await unlockAlertAudio();
                  await playAlertSound('NORMAL');
                }
                setActionMsg(`Alert chime ${next.soundEnabled ? 'enabled' : 'muted'}.`);
              }}
            >
              {getRealtimePrefs().soundEnabled ? 'Mute Chimes' : 'Enable Chimes'}
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={async () => {
                const curr = getRealtimePrefs();
                const next = setRealtimePrefs({ vibrationEnabled: !curr.vibrationEnabled });
                await saveWorkerNotificationPrefs(token, next).catch(() => {});
                setActionMsg(`Vibration alerts ${next.vibrationEnabled ? 'enabled' : 'disabled'}.`);
              }}
            >
              {getRealtimePrefs().vibrationEnabled ? 'Disable Vibration' : 'Enable Vibration'}
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={async () => {
                await unlockAlertAudio();
                const perm = await requestBrowserNotificationPermission();
                await playAlertSound('URGENT');
                setActionMsg(`Tested urgent chime! Browser Notification permission: ${perm}`);
              }}
            >
              Test Urgent Alert
            </button>
          </div>
        </div>
      </section>

      {/* Notifications */}
      <section className="card" style={{ padding: '20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
          <h2 style={{ fontSize: '1.05rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <HiOutlineBell style={{ color: '#d97706' }} /> Notifications
          </h2>
          {notifications.some((n) => !n.isRead) && (
            <button type="button" className="btn btn-outline btn-sm" onClick={handleMarkAllRead}>
              Mark all read
            </button>
          )}
        </div>
        {notifications.length === 0 ? (
          <p style={{ color: '#64748b', fontSize: '0.86rem' }}>No notifications yet.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {notifications.slice(0, 8).map((n) => (
              <div key={n.id} style={{ padding: '10px 12px', borderRadius: '8px', background: n.isRead ? '#f8fafc' : '#eff6ff', border: '1px solid #e2e8f0', fontSize: '0.84rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <strong>{n.title}</strong>
                  <span style={{ fontSize: '0.75rem', color: '#64748b' }}>{new Date(n.createdAt).toLocaleString('en-IN')}</span>
                </div>
                <div style={{ color: '#475569', marginTop: '2px' }}>{n.message}</div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Apply for New Skill Modal */}
      {showApplyModal && createPortal(
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.6)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: '20px' }}>
          <div className="card" style={{ maxWidth: '640px', width: '100%', maxHeight: '88vh', overflowY: 'auto', padding: '24px', background: '#ffffff' }}>
            <h3 style={{ fontWeight: 800, marginBottom: '8px' }}>Apply for Additional Skills</h3>
            <p style={{ fontSize: '0.84rem', color: '#64748b', marginBottom: '16px' }}>
              Each skill you apply for is reviewed and practically assessed independently.
            </p>
            {modalError && (
              <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', padding: '10px 12px', borderRadius: '8px', marginBottom: '12px', fontSize: '0.85rem' }}>
                {modalError}
              </div>
            )}
            <form onSubmit={handleApplyMoreSkills}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '16px' }}>
                {catalog.map((cat) => (
                  <div key={cat.id} style={{ border: '1px solid #e2e8f0', borderRadius: '10px', padding: '10px 12px' }}>
                    <div style={{ fontWeight: 700, fontSize: '0.86rem', marginBottom: '6px' }}>{cat.name}</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                      {(cat.skills || []).map((skill) => {
                        const alreadyApplied = appliedSkillIds.has(skill.id);
                        const selected = selectedSkillIds.includes(skill.id);
                        return (
                          <button
                            key={skill.id}
                            type="button"
                            disabled={alreadyApplied}
                            onClick={() =>
                              setSelectedSkillIds((prev) =>
                                prev.includes(skill.id) ? prev.filter((id) => id !== skill.id) : [...prev, skill.id]
                              )
                            }
                            style={{
                              padding: '5px 10px',
                              borderRadius: '16px',
                              fontSize: '0.78rem',
                              border: selected ? '2px solid #1E40AF' : '1px solid #cbd5e1',
                              background: alreadyApplied ? '#f1f5f9' : selected ? '#dbeafe' : 'white',
                              color: alreadyApplied ? '#94a3b8' : '#1e293b',
                              cursor: alreadyApplied ? 'not-allowed' : 'pointer',
                            }}
                          >
                            {alreadyApplied ? `${skill.name} (Applied)` : selected ? `✓ ${skill.name}` : `+ ${skill.name}`}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
              <div style={{ marginBottom: '16px' }}>
                <label className="form-label">Experience Notes (Optional)</label>
                <input
                  className="form-input"
                  value={experienceNotes}
                  onChange={(e) => setExperienceNotes(e.target.value)}
                  placeholder="Tools, certifications, years of hands-on experience..."
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button type="button" className="btn btn-outline" onClick={() => setShowApplyModal(false)}>Cancel</button>
                <button type="submit" disabled={selectedSkillIds.length === 0 || submittingSkills} className="btn btn-primary">
                  {submittingSkills ? 'Submitting...' : `Submit (${selectedSkillIds.length})`}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
      {showIdCardModal && idCard && (
        <WorkerIDCardModal
          idCard={idCard}
          onClose={() => setShowIdCardModal(false)}
          onPhotoSelect={handleDashboardPhotoUpload}
          photoBusy={photoBusy}
        />
      )}
    </div>
  );
};

export default WorkerDashboard;
