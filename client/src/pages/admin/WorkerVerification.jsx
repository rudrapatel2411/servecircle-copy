import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  HiOutlineCalendarDays,
  HiOutlineCheckCircle,
  HiOutlineClipboardDocumentCheck,
  HiOutlineMagnifyingGlass,
  HiOutlineQrCode,
  HiOutlineShieldCheck,
  HiOutlineUserGroup,
  HiOutlineClock,
  HiOutlineArrowPath,
} from 'react-icons/hi2';
import { requestApi } from '../../utils/authSession';
import WorkerIDCardModal from '../../components/WorkerIDCardModal';
import { SkeletonList } from '../../components/ui';
import '../Dashboard.css';
import './AdminPages.css';

const APP_STATUS_OPTIONS = [
  { value: '', label: 'All Statuses' },
  { value: 'SUBMITTED', label: 'Submitted' },
  { value: 'UNDER_REVIEW', label: 'Under Review' },
  { value: 'INFO_REQUESTED', label: 'Info Requested' },
  { value: 'APPROVED_FOR_ASSESSMENT', label: 'Awaiting Scheduling' },
  { value: 'ASSESSMENT_SCHEDULED', label: 'Assessment Scheduled' },
  { value: 'RETEST_REQUIRED', label: 'Retest Required' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Rejected' },
];

const STATUS_BADGE = {
  SUBMITTED: 's-info',
  UNDER_REVIEW: 's-info',
  INFO_REQUESTED: 's-warn',
  APPROVED_FOR_ASSESSMENT: 's-info',
  ASSESSMENT_SCHEDULED: 's-warn',
  ASSESSMENT_COMPLETED: 's-info',
  RETEST_REQUIRED: 's-warn',
  APPROVED: 's-ok',
  REJECTED: 's-bad',
  SCHEDULED: 's-info',
  RESCHEDULED: 's-warn',
  CONFIRMED: 's-ok',
  COMPLETED: 's-ok',
  CANCELLED: 's-bad',
  NO_SHOW: 's-bad',
};

const WorkerVerification = () => {
  const [activeTab, setActiveTab] = useState('applications');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Data
  const [applications, setApplications] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [workers, setWorkers] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [categories, setCategories] = useState([]);
  const [centres, setCentres] = useState([]);
  const [assessors, setAssessors] = useState([]);

  // Filters
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [search, setSearch] = useState('');

  // Modals
  const [reviewModal, setReviewModal] = useState(null); // { app, action }
  const [reviewNote, setReviewNote] = useState('');

  const [scheduleModal, setScheduleModal] = useState(null); // { app, rescheduleAppt }
  const [scheduleForm, setScheduleForm] = useState({
    centreId: '',
    assessorId: '',
    date: '',
    startHour: '10:00',
    endHour: '11:00',
    instructions: '',
    reason: '',
  });

  const [assessModal, setAssessModal] = useState(null); // { app, appointment }
  const [assessForm, setAssessForm] = useState({
    attendance: 'PRESENT',
    practicalObservations: '',
    safetyScore: 80,
    qualityScore: 80,
    technicalScore: 80,
    skillCriteriaScores: {},
    outcome: 'PASS',
    approvalDecision: 'APPROVED',
    assignedLevel: 'JUNIOR',
    trainingRequired: false,
    trainingNotes: '',
    adminNotes: '',
  });

  const [promoteModal, setPromoteModal] = useState(null); // { worker, approvedSkill }
  const [promoteForm, setPromoteForm] = useState({ newLevel: 'SENIOR', supervisedJobsCompleted: 0, reason: '' });
  const [cancelModal, setCancelModal] = useState(null); // { apptId }
  const [cancelReason, setCancelReason] = useState('');
  const [modalError, setModalError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [previewCardWorker, setPreviewCardWorker] = useState(null);

  const loadAll = async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (statusFilter) qs.set('status', statusFilter);
      if (categoryFilter) qs.set('categorySlug', categoryFilter);
      if (search.trim()) qs.set('search', search.trim());

      const [appsRes, apptsRes, workersRes, logsRes, catsRes, centresRes, assessorsRes] = await Promise.all([
        requestApi(`/api/admin/applications?${qs.toString()}`),
        requestApi('/api/admin/appointments'),
        requestApi('/api/admin/workers'),
        requestApi('/api/admin/audit-logs'),
        requestApi('/api/catalog/categories'),
        requestApi('/api/catalog/centres'),
        requestApi('/api/admin/assessors'),
      ]);

      setApplications(appsRes.applications || []);
      setAppointments(apptsRes.appointments || []);
      setWorkers(workersRes.workers || []);
      setAuditLogs(logsRes.logs || []);
      setCategories(catsRes.categories || []);
      setCentres(centresRes.centres || []);
      setAssessors(assessorsRes.assessors || []);
    } catch (err) {
      setError(err.message || 'Failed to load admin verification data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, categoryFilter]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    loadAll();
  };

  // ── Review Application ──────────────────────────────────────────────────
  const submitReview = async (e) => {
    e.preventDefault();
    if (!reviewModal) return;
    setModalError('');
    setSubmitting(true);
    setSuccess('');
    const { app, action } = reviewModal;
    try {
      const body = { status: action };
      if (action === 'INFO_REQUESTED') body.infoRequestMessage = reviewNote;
      else if (action === 'REJECTED') body.rejectionReason = reviewNote;
      else body.adminInstructions = reviewNote;

      await requestApi(`/api/admin/applications/${app.id}/review`, { method: 'PATCH', body });
      setReviewModal(null);
      setReviewNote('');
      setSuccess(`Application ${app.applicationCode} updated to ${action}.`);
      await loadAll();
    } catch (err) {
      setModalError(err.message || 'Review update failed');
    } finally {
      setSubmitting(false);
    }
  };

  // ── Schedule / Reschedule Appointment ───────────────────────────────────
  const openScheduleModal = (app, rescheduleAppt = null) => {
    setModalError('');
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    setScheduleForm({
      centreId: rescheduleAppt?.centreId || centres[0]?.id || '',
      assessorId: rescheduleAppt?.assessorId || assessors[0]?.id || '',
      date: rescheduleAppt ? new Date(rescheduleAppt.startTime).toISOString().slice(0, 10) : tomorrow,
      startHour: '10:00',
      endHour: '11:00',
      instructions: rescheduleAppt?.instructions || 'Bring original Aadhaar/ID proof and basic hand tools.',
      reason: '',
    });
    setScheduleModal({ app, rescheduleAppt });
  };

  const submitSchedule = async (e) => {
    e.preventDefault();
    if (!scheduleModal) return;
    setModalError('');
    setSubmitting(true);
    setSuccess('');
    const startIso = new Date(`${scheduleForm.date}T${scheduleForm.startHour}:00`).toISOString();
    const endIso = new Date(`${scheduleForm.date}T${scheduleForm.endHour}:00`).toISOString();

    try {
      if (scheduleModal.rescheduleAppt) {
        await requestApi(`/api/admin/appointments/${scheduleModal.rescheduleAppt.id}/reschedule`, {
          method: 'PATCH',
          body: {
            centreId: scheduleForm.centreId,
            assessorId: scheduleForm.assessorId,
            startTime: startIso,
            endTime: endIso,
            reason: scheduleForm.reason,
            instructions: scheduleForm.instructions,
          },
        });
        setSuccess('Appointment rescheduled successfully.');
      } else {
        await requestApi('/api/admin/appointments', {
          method: 'POST',
          body: {
            applicationId: scheduleModal.app.id,
            centreId: scheduleForm.centreId,
            assessorId: scheduleForm.assessorId,
            startTime: startIso,
            endTime: endIso,
            instructions: scheduleForm.instructions,
          },
        });
        setSuccess('Practical assessment appointment scheduled.');
      }
      setScheduleModal(null);
      await loadAll();
    } catch (err) {
      setModalError(err.message || 'Could not save appointment');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelAppointment = (apptId) => {
    setModalError('');
    setCancelReason('');
    setCancelModal({ apptId });
  };

  const submitCancelAppointment = async (e) => {
    e.preventDefault();
    if (!cancelModal) return;
    setModalError('');
    setSubmitting(true);
    try {
      await requestApi(`/api/admin/appointments/${cancelModal.apptId}/cancel`, {
        method: 'PATCH',
        body: { reason: cancelReason.trim() },
      });
      setCancelModal(null);
      setSuccess('Appointment cancelled.');
      await loadAll();
    } catch (err) {
      setModalError(err.message || 'Cancellation failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAttendance = async (apptId, attendanceStatus) => {
    try {
      await requestApi(`/api/admin/appointments/${apptId}/attendance`, {
        method: 'PATCH',
        body: { attendanceStatus },
      });
      setSuccess(`Attendance marked as ${attendanceStatus}.`);
      await loadAll();
    } catch (err) {
      setError(err.message || 'Failed to mark attendance');
    }
  };

  // ── Practical Assessment Result ─────────────────────────────────────────
  const UNIVERSAL_CRITERIA = [
    { key: 'punctuality_readiness', label: 'Punctuality & Appearance / Grooming' },
    { key: 'communication_etiquette', label: 'Customer Communication & Etiquette' },
    { key: 'tool_equipment_readiness', label: 'Tools, Equipment & Material Handling' },
    { key: 'sop_process_adherence', label: 'SOP, Hygiene & Site Cleanup' },
  ];

  const openAssessModal = (app, appointment = null) => {
    setModalError('');
    const skillCriteria = app.skill?.assessmentRubricSchema?.criteria || [];
    const initialCriteria = {};
    [...UNIVERSAL_CRITERIA, ...skillCriteria].forEach((c) => {
      initialCriteria[c.key] = 8;
    });

    setAssessForm({
      attendance: 'PRESENT',
      practicalObservations: '',
      safetyScore: 85,
      qualityScore: 85,
      technicalScore: 85,
      skillCriteriaScores: initialCriteria,
      outcome: 'PASS',
      approvalDecision: 'APPROVED',
      assignedLevel: 'JUNIOR',
      trainingRequired: false,
      trainingNotes: '',
      adminNotes: '',
    });
    setAssessModal({ app, appointment });
  };

  const submitAssessment = async (e) => {
    e.preventDefault();
    if (!assessModal) return;
    setModalError('');
    setSubmitting(true);
    setSuccess('');
    try {
      await requestApi('/api/admin/assessments', {
        method: 'POST',
        body: {
          applicationId: assessModal.app.id,
          appointmentId: assessModal.appointment?.id,
          attendance: assessForm.attendance,
          practicalObservations: assessForm.practicalObservations,
          safetyScore: Number(assessForm.safetyScore),
          qualityScore: Number(assessForm.qualityScore),
          technicalScore: Number(assessForm.technicalScore),
          skillCriteriaScores: assessForm.skillCriteriaScores,
          outcome: assessForm.outcome,
          approvalDecision: assessForm.approvalDecision,
          assignedLevel:
            assessForm.approvalDecision === 'APPROVED' || assessForm.approvalDecision === 'TRAINING_REQUIRED'
              ? assessForm.assignedLevel
              : null,
          trainingRequired: assessForm.trainingRequired,
          trainingNotes: assessForm.trainingNotes || undefined,
          retestRequired: assessForm.approvalDecision === 'RETEST_REQUIRED',
          adminNotes: assessForm.adminNotes || undefined,
        },
      });
      setAssessModal(null);
      setSuccess('Practical assessment result recorded & worker permissions updated.');
      await loadAll();
    } catch (err) {
      setModalError(err.message || 'Failed to record assessment');
    } finally {
      setSubmitting(false);
    }
  };

  // ── Worker Progression ──────────────────────────────────────────────────
  const submitProgression = async (e) => {
    e.preventDefault();
    if (!promoteModal) return;
    setModalError('');
    setSubmitting(true);
    try {
      await requestApi(`/api/admin/workers/${promoteModal.worker.id}/progression`, {
        method: 'PATCH',
        body: {
          skillId: promoteModal.approvedSkill.skillId,
          newLevel: promoteForm.newLevel,
          supervisedJobsCompleted: Number(promoteForm.supervisedJobsCompleted),
          reason: promoteForm.reason,
        },
      });
      setPromoteModal(null);
      setSuccess('Worker skill level updated.');
      await loadAll();
    } catch (err) {
      setModalError(err.message || 'Progression update failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQrAction = async (workerId, action) => {
    try {
      await requestApi(`/api/admin/workers/${workerId}/qr`, { method: 'PATCH', body: { action } });
      setSuccess(`Worker QR ${action === 'regenerate' ? 'regenerated' : 'toggled'}.`);
      await loadAll();
    } catch (err) {
      setError(err.message || 'QR update failed');
    }
  };

  return (
    <div className="page-content">
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 className="page-title">Worker Applications & Practical Assessments</h1>
          <p className="page-subtitle">
            {applications.filter((a) => ['SUBMITTED', 'UNDER_REVIEW', 'INFO_REQUESTED'].includes(a.status)).length} pending reviews ·{' '}
            {appointments.filter((a) => ['SCHEDULED', 'RESCHEDULED', 'CONFIRMED'].includes(a.status)).length} active appointments ·{' '}
            {workers.filter((w) => w.isApprovedWorker).length} verified workers
          </p>
        </div>
        <button type="button" className="btn btn-outline btn-sm" onClick={loadAll}>
          <HiOutlineArrowPath style={{ marginRight: '6px' }} /> Refresh
        </button>
      </div>

      {error && (
        <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', padding: '12px 16px', borderRadius: '10px', marginBottom: '16px' }}>
          {error}
        </div>
      )}
      {success && (
        <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', color: '#166534', padding: '12px 16px', borderRadius: '10px', marginBottom: '16px' }}>
          {success}
        </div>
      )}

      {/* Navigation Tabs */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '20px' }}>
        {[
          { id: 'applications', label: `Applications (${applications.length})`, icon: HiOutlineClipboardDocumentCheck },
          { id: 'appointments', label: `Appointments (${appointments.length})`, icon: HiOutlineCalendarDays },
          { id: 'workers', label: `Workers & Progression (${workers.length})`, icon: HiOutlineUserGroup },
          { id: 'audit', label: `Audit Logs (${auditLogs.length})`, icon: HiOutlineShieldCheck },
        ].map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`btn btn-sm ${active ? 'btn-primary' : 'btn-outline'}`}
            >
              <Icon style={{ marginRight: '6px' }} /> {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: APPLICATIONS */}
      {activeTab === 'applications' && (
        <div>
          <form onSubmit={handleSearchSubmit} className="card" style={{ padding: '14px', marginBottom: '16px', display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              flex: '1 1 240px',
              background: '#ffffff',
              border: '1px solid #cbd5e1',
              borderRadius: '10px',
              padding: '0 12px',
            }}>
              <HiOutlineMagnifyingGlass size={17} style={{ color: '#64748b', flexShrink: 0 }} />
              <input
                type="text"
                className="sc-clean-input"
                style={{ flex: 1, minWidth: 0, padding: '10px 0', fontSize: '0.9rem' }}
                placeholder="Search applicant name, email, phone, skill, APP ID..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select className="form-input" style={{ width: 'auto' }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              {APP_STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            <select className="form-input" style={{ width: 'auto' }} value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
              <option value="">All Categories</option>
              {categories.map((c) => <option key={c.id} value={c.slug}>{c.name}</option>)}
            </select>
            <button type="submit" className="btn btn-primary btn-sm">Filter</button>
          </form>

          {loading ? (
            <SkeletonList rows={4} />
          ) : applications.length === 0 ? (
            <div className="card" style={{ padding: '24px', color: '#64748b' }}>No skill applications match the selected filters.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {applications.map((app) => {
                const user = app.workerProfile?.user;
                return (
                  <div key={app.id} className="card" style={{ padding: '18px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
                      <div>
                        <div style={{ fontWeight: 800, fontSize: '1rem' }}>
                          {user?.fullName} — <span style={{ color: '#1E40AF' }}>{app.skill?.name}</span>
                        </div>
                        <div style={{ fontSize: '0.82rem', color: '#64748b', marginTop: '2px' }}>
                          {app.applicationCode} · {app.skill?.category?.name} · {user?.city} · {user?.email} · {user?.phone}
                        </div>
                        <div style={{ fontSize: '0.82rem', color: '#475569', marginTop: '4px' }}>
                          Experience: <strong>{app.experienceYears} yrs</strong> ({app.workerProfile?.experienceBand})
                          {app.experienceNotes ? ` — "${app.experienceNotes}"` : ''}
                        </div>
                        {app.workerInfoResponse && (
                          <div style={{ fontSize: '0.82rem', color: '#166534', background: '#f0fdf4', padding: '6px 10px', borderRadius: '6px', marginTop: '6px' }}>
                            <strong>Applicant Info Response:</strong> {app.workerInfoResponse}
                          </div>
                        )}
                      </div>
                      <span className={`pill ${STATUS_BADGE[app.status] || 's-info'}`}>{app.status}</span>
                    </div>

                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '14px', paddingTop: '12px', borderTop: '1px solid #e2e8f0' }}>
                      {['SUBMITTED', 'INFO_REQUESTED'].includes(app.status) && (
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => setReviewModal({ app, action: 'UNDER_REVIEW' })}>
                          Mark Under Review
                        </button>
                      )}
                      {['SUBMITTED', 'UNDER_REVIEW'].includes(app.status) && (
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => setReviewModal({ app, action: 'INFO_REQUESTED' })}>
                          Request Info
                        </button>
                      )}
                      {['SUBMITTED', 'UNDER_REVIEW', 'INFO_REQUESTED'].includes(app.status) && (
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => setReviewModal({ app, action: 'APPROVED_FOR_ASSESSMENT' })}>
                          Approve for Practical Test
                        </button>
                      )}
                      {['APPROVED_FOR_ASSESSMENT', 'RETEST_REQUIRED'].includes(app.status) && (
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => openScheduleModal(app)}>
                          <HiOutlineCalendarDays style={{ marginRight: '4px' }} /> Schedule Assessment
                        </button>
                      )}
                      {['ASSESSMENT_SCHEDULED', 'RETEST_REQUIRED', 'APPROVED_FOR_ASSESSMENT'].includes(app.status) && (
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => openAssessModal(app, app.appointments?.[0] || null)}>
                          Record Practical Result
                        </button>
                      )}
                      {!['APPROVED', 'REJECTED'].includes(app.status) && (
                        <button type="button" className="btn btn-outline btn-sm" style={{ color: '#dc2626', borderColor: '#fca5a5' }} onClick={() => setReviewModal({ app, action: 'REJECTED' })}>
                          Reject
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: APPOINTMENTS */}
      {activeTab === 'appointments' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {appointments.length === 0 ? (
            <div className="card" style={{ padding: '24px', color: '#64748b' }}>No assessment appointments scheduled yet.</div>
          ) : (
            appointments.map((appt) => (
              <div key={appt.id} className="card" style={{ padding: '18px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
                  <div>
                    <div style={{ fontWeight: 800 }}>
                      {appt.workerProfile?.user?.fullName} — {appt.skill?.name}
                    </div>
                    <div style={{ fontSize: '0.83rem', color: '#475569', marginTop: '4px' }}>
                      <HiOutlineClock style={{ verticalAlign: 'middle' }} /> {new Date(appt.startTime).toLocaleString('en-IN')} – {new Date(appt.endTime).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                    </div>
                    <div style={{ fontSize: '0.83rem', color: '#475569' }}>
                      Centre: <strong>{appt.centre?.name}</strong> · Assessor: <strong>{appt.assessor?.fullName}</strong> · Attendance: <strong>{appt.attendanceStatus}</strong>
                    </div>
                  </div>
                  <span className={`pill ${STATUS_BADGE[appt.status] || 's-info'}`}>{appt.status}</span>
                </div>

                {['SCHEDULED', 'RESCHEDULED', 'CONFIRMED'].includes(appt.status) && (
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '12px', paddingTop: '10px', borderTop: '1px solid #e2e8f0' }}>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => handleAttendance(appt.id, 'PRESENT')}>Mark Present</button>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => handleAttendance(appt.id, 'NO_SHOW')}>Mark No-Show</button>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => openAssessModal({ ...appt.application, skill: appt.skill, id: appt.applicationId, workerProfile: appt.workerProfile }, appt)}>
                      Conduct & Record Result
                    </button>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => openScheduleModal({ id: appt.applicationId, skill: appt.skill }, appt)}>
                      Reschedule
                    </button>
                    <button type="button" className="btn btn-outline btn-sm" style={{ color: '#dc2626' }} onClick={() => handleCancelAppointment(appt.id)}>
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 3: WORKERS & PROGRESSION */}
      {activeTab === 'workers' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {workers.map((w) => (
            <div key={w.id} className="card" style={{ padding: '18px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
                <div>
                  <div style={{ fontWeight: 800, fontSize: '1rem' }}>
                    {w.user?.fullName} <span style={{ color: '#64748b', fontSize: '0.82rem' }}>({w.workerCode})</span>
                  </div>
                  <div style={{ fontSize: '0.82rem', color: '#64748b' }}>
                    {w.user?.email} · {w.user?.phone} · {w.city}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  <span className={`pill ${w.isApprovedWorker ? 's-ok' : 's-warn'}`}>
                    {w.isApprovedWorker ? 'Approved Worker' : 'Applicant'}
                  </span>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() =>
                      setPreviewCardWorker({
                        workerCode: w.workerCode,
                        fullName: w.user?.fullName,
                        avatarUrl: w.user?.avatarUrl || null,
                        isApprovedWorker: w.isApprovedWorker,
                        highestLevel: w.approvedSkills?.some((s) => s.currentLevel === 'SENIOR')
                          ? 'SENIOR'
                          : w.approvedSkills?.some((s) => s.currentLevel === 'JUNIOR')
                            ? 'JUNIOR'
                            : 'ROOKIE',
                        approvedSkills: (w.approvedSkills || []).map((s) => ({
                          id: s.skill?.id,
                          name: s.skill?.name,
                          categoryName: s.skill?.category?.name,
                          currentLevel: s.currentLevel,
                        })),
                        encryptedQrPayload: w.encryptedQrPayload || null,
                      })
                    }
                  >
                    <HiOutlineQrCode style={{ marginRight: '4px' }} /> ID Card
                  </button>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => handleQrAction(w.id, 'toggle')}>
                    {w.qrActive ? 'Disable QR' : 'Enable QR'}
                  </button>
                </div>
              </div>

              {w.approvedSkills?.length > 0 && (
                <div style={{ marginTop: '12px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '10px' }}>
                  {w.approvedSkills.map((as) => (
                    <div key={as.id} style={{ padding: '10px 12px', borderRadius: '8px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong>{as.skill?.name}</strong>
                        <span className="pill s-ok">{as.currentLevel}</span>
                      </div>
                      <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '4px' }}>
                        {as.currentLevel === 'JUNIOR'
                          ? `Supervised Jobs: ${as.supervisedJobsCompleted}/${as.supervisedJobsRequired}`
                          : as.currentLevel === 'ROOKIE'
                          ? 'Training Stage'
                          : 'Independent Work Eligible'}
                      </div>
                      {as.mentorNotes && (
                        <div style={{ fontSize: '0.72rem', color: '#334155', marginTop: '4px', fontStyle: 'italic' }}>
                          {as.mentorNotes}
                        </div>
                      )}
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        style={{ marginTop: '8px', fontSize: '0.75rem' }}
                        onClick={() => {
                          setPromoteForm({
                            newLevel: as.currentLevel === 'ROOKIE' ? 'JUNIOR' : 'SENIOR',
                            supervisedJobsCompleted: as.supervisedJobsCompleted,
                            reason: '',
                          });
                          setPromoteModal({ worker: w, approvedSkill: as });
                        }}
                      >
                        Update Level / Progression
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* TAB 4: AUDIT LOGS */}
      {activeTab === 'audit' && (
        <div className="card" style={{ padding: '18px' }}>
          {auditLogs.length === 0 ? (
            <p style={{ color: '#64748b' }}>No audit entries yet.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {auditLogs.map((log) => (
                <div key={log.id} style={{ padding: '10px 12px', borderBottom: '1px solid #e2e8f0', fontSize: '0.84rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <strong>{log.action}</strong>
                    <span style={{ color: '#64748b', fontSize: '0.76rem' }}>{new Date(log.createdAt).toLocaleString('en-IN')}</span>
                  </div>
                  <div style={{ color: '#475569' }}>
                    By {log.admin?.fullName} · Target: {log.targetType} ({log.targetId.slice(0, 8)}…)
                    {log.note ? ` · Note: ${log.note}` : ''}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MODAL: REVIEW APPLICATION */}
      {reviewModal && createPortal(
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.6)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: '20px', overflowY: 'auto' }}>
          <div className="card" style={{ maxWidth: '480px', width: '100%', padding: '24px', background: '#ffffff' }}>
            <h3 style={{ fontWeight: 800, marginBottom: '8px' }}>
              {reviewModal.action.replace(/_/g, ' ')} — {reviewModal.app.skill?.name}
            </h3>
            {modalError && (
              <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', padding: '10px 12px', borderRadius: '8px', marginBottom: '12px', fontSize: '0.85rem' }}>
                {modalError}
              </div>
            )}
            <form onSubmit={submitReview}>
              <label className="form-label">
                {reviewModal.action === 'INFO_REQUESTED'
                  ? 'What additional information is required? *'
                  : reviewModal.action === 'REJECTED'
                  ? 'Rejection Reason *'
                  : 'Admin Instructions / Notes (Optional)'}
              </label>
              <textarea
                className="form-input"
                rows={3}
                required={['INFO_REQUESTED', 'REJECTED'].includes(reviewModal.action)}
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '16px' }}>
                <button type="button" className="btn btn-outline" onClick={() => { setModalError(''); setReviewModal(null); }}>Cancel</button>
                <button type="submit" disabled={submitting} className="btn btn-primary">{submitting ? 'Saving...' : 'Confirm'}</button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* MODAL: SCHEDULE / RESCHEDULE APPOINTMENT */}
      {scheduleModal && createPortal(
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.6)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: '20px', overflowY: 'auto' }}>
          <div className="card" style={{ maxWidth: '520px', width: '100%', padding: '24px', background: '#ffffff' }}>
            <h3 style={{ fontWeight: 800, marginBottom: '12px' }}>
              {scheduleModal.rescheduleAppt ? 'Reschedule' : 'Schedule'} Practical Assessment
            </h3>
            {modalError && (
              <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', padding: '10px 12px', borderRadius: '8px', marginBottom: '12px', fontSize: '0.85rem' }}>
                {modalError}
              </div>
            )}
            <form onSubmit={submitSchedule} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label className="form-label">Assessment Centre</label>
                <select className="form-input" required value={scheduleForm.centreId} onChange={(e) => setScheduleForm({ ...scheduleForm, centreId: e.target.value })}>
                  {centres.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.city})</option>)}
                </select>
              </div>
              <div>
                <label className="form-label">Assigned Assessor</label>
                <select className="form-input" required value={scheduleForm.assessorId} onChange={(e) => setScheduleForm({ ...scheduleForm, assessorId: e.target.value })}>
                  {assessors.map((a) => <option key={a.id} value={a.id}>{a.fullName} ({a.email})</option>)}
                </select>
              </div>
              <div className="sc-responsive-3col">
                <div>
                  <label className="form-label">Date</label>
                  <input type="date" className="form-input" required value={scheduleForm.date} onChange={(e) => setScheduleForm({ ...scheduleForm, date: e.target.value })} />
                </div>
                <div>
                  <label className="form-label">Start</label>
                  <input type="time" className="form-input" required value={scheduleForm.startHour} onChange={(e) => setScheduleForm({ ...scheduleForm, startHour: e.target.value })} />
                </div>
                <div>
                  <label className="form-label">End</label>
                  <input type="time" className="form-input" required value={scheduleForm.endHour} onChange={(e) => setScheduleForm({ ...scheduleForm, endHour: e.target.value })} />
                </div>
              </div>
              {scheduleModal.rescheduleAppt && (
                <div>
                  <label className="form-label">Reschedule Reason *</label>
                  <input type="text" className="form-input" required value={scheduleForm.reason} onChange={(e) => setScheduleForm({ ...scheduleForm, reason: e.target.value })} />
                </div>
              )}
              <div>
                <label className="form-label">Instructions for Worker</label>
                <textarea className="form-input" rows={2} value={scheduleForm.instructions} onChange={(e) => setScheduleForm({ ...scheduleForm, instructions: e.target.value })} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '6px' }}>
                <button type="button" className="btn btn-outline" onClick={() => { setModalError(''); setScheduleModal(null); }}>Cancel</button>
                <button type="submit" disabled={submitting} className="btn btn-primary">{submitting ? 'Saving...' : 'Save Appointment'}</button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* MODAL: CANCEL APPOINTMENT */}
      {cancelModal && createPortal(
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.6)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: '20px', overflowY: 'auto' }}>
          <div className="card" style={{ maxWidth: '440px', width: '100%', padding: '24px', background: '#ffffff' }}>
            <h3 style={{ fontWeight: 800, marginBottom: '10px' }}>Cancel Assessment Appointment</h3>
            {modalError && (
              <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', padding: '10px 12px', borderRadius: '8px', marginBottom: '12px', fontSize: '0.85rem' }}>
                {modalError}
              </div>
            )}
            <form onSubmit={submitCancelAppointment}>
              <label className="form-label">Cancellation Reason *</label>
              <textarea
                className="form-input"
                rows={3}
                required
                minLength={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Reason for cancelling this appointment..."
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '14px' }}>
                <button type="button" className="btn btn-outline" onClick={() => { setModalError(''); setCancelModal(null); }}>Back</button>
                <button type="submit" disabled={submitting} className="btn btn-primary">{submitting ? 'Cancelling...' : 'Confirm Cancel'}</button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* MODAL: RECORD PRACTICAL ASSESSMENT */}
      {assessModal && (() => {
        const workerInfo = assessModal.app.workerProfile || assessModal.appointment?.workerProfile;
        const workerName = workerInfo?.user?.fullName || 'Applicant';
        const workerCity = workerInfo?.city || workerInfo?.user?.city || '';
        const workerCode = workerInfo?.workerCode || '';
        const avgScore = Math.round(
          (Number(assessForm.safetyScore || 0) +
            Number(assessForm.qualityScore || 0) +
            Number(assessForm.technicalScore || 0)) / 3
        );
        const skillCriteria = assessModal.app.skill?.assessmentRubricSchema?.criteria || [];
        const allCriteria = [...UNIVERSAL_CRITERIA, ...skillCriteria];

        return createPortal(
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.65)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: '20px' }}>
            <div style={{
              background: '#ffffff',
              borderRadius: '16px',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.35)',
              maxWidth: '760px',
              width: '100%',
              maxHeight: '90vh',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}>
              {/* Fixed Top Header */}
              <div style={{
                background: 'linear-gradient(135deg, #1e3a8a, #2563eb)',
                color: '#ffffff',
                padding: '18px 22px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '12px',
                flexShrink: 0,
              }}>
                <div>
                  <div style={{ fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.07em', opacity: 0.85, fontWeight: 700 }}>
                    Practical Skill Assessment
                  </div>
                  <div style={{ fontSize: '1.2rem', fontWeight: 800, marginTop: '2px' }}>
                    {workerName} {workerCode ? `(${workerCode})` : ''}
                  </div>
                  <div style={{ fontSize: '0.88rem', marginTop: '3px', opacity: 0.95 }}>
                    Testing Skill: <strong>{assessModal.app.skill?.name}</strong>
                    {assessModal.app.skill?.category?.name ? ` · ${assessModal.app.skill.category.name}` : ''}
                    {workerCity ? ` · ${workerCity}` : ''}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div style={{ textAlign: 'right', background: 'rgba(255,255,255,0.18)', padding: '8px 14px', borderRadius: '10px' }}>
                    <div style={{ fontSize: '0.7rem', opacity: 0.9 }}>Overall Score</div>
                    <div style={{ fontSize: '1.25rem', fontWeight: 900, whiteSpace: 'nowrap' }}>{avgScore} / 100</div>
                  </div>
                  <button
                    type="button"
                    aria-label="Close assessment"
                    onClick={() => { setModalError(''); setAssessModal(null); }}
                    style={{
                      background: 'rgba(255,255,255,0.2)',
                      color: '#ffffff',
                      border: 'none',
                      width: '34px',
                      height: '34px',
                      borderRadius: '50%',
                      fontSize: '1.2rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    ×
                  </button>
                </div>
              </div>

              {/* Scrollable Body */}
              <div style={{ padding: '22px', overflowY: 'auto', flex: 1 }}>
                {modalError && (
                  <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', padding: '10px 12px', borderRadius: '8px', marginBottom: '14px', fontSize: '0.85rem' }}>
                    {modalError}
                  </div>
                )}

                <form id="practical-assessment-form" onSubmit={submitAssessment} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
                  {/* Core Universal Scores (0-100) */}
                  <div>
                    <div style={{ fontWeight: 800, fontSize: '0.9rem', color: '#0f172a', marginBottom: '8px' }}>
                      1. Core Practical Scores (Out of 100)
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '12px' }}>
                      <div style={{ padding: '12px', borderRadius: '10px', border: '1px solid #e2e8f0', background: '#f8fafc' }}>
                        <label className="form-label" style={{ marginBottom: '2px' }}>Safety & Hygiene</label>
                        <div style={{ fontSize: '0.74rem', color: '#64748b', marginBottom: '8px' }}>PPE, safe handling, customer safety</div>
                        <input type="number" min={0} max={100} className="form-input" required value={assessForm.safetyScore} onChange={(e) => setAssessForm({ ...assessForm, safetyScore: e.target.value })} />
                      </div>
                      <div style={{ padding: '12px', borderRadius: '10px', border: '1px solid #e2e8f0', background: '#f8fafc' }}>
                        <label className="form-label" style={{ marginBottom: '2px' }}>Work Quality & Finish</label>
                        <div style={{ fontSize: '0.74rem', color: '#64748b', marginBottom: '8px' }}>Neatness, accuracy, site cleanup</div>
                        <input type="number" min={0} max={100} className="form-input" required value={assessForm.qualityScore} onChange={(e) => setAssessForm({ ...assessForm, qualityScore: e.target.value })} />
                      </div>
                      <div style={{ padding: '12px', borderRadius: '10px', border: '1px solid #e2e8f0', background: '#f8fafc' }}>
                        <label className="form-label" style={{ marginBottom: '2px' }}>Practical Competence</label>
                        <div style={{ fontSize: '0.74rem', color: '#64748b', marginBottom: '8px' }}>Task execution & problem solving</div>
                        <input type="number" min={0} max={100} className="form-input" required value={assessForm.technicalScore} onChange={(e) => setAssessForm({ ...assessForm, technicalScore: e.target.value })} />
                      </div>
                    </div>
                  </div>

                  {/* Universal + Skill-Specific Points (0-10) */}
                  <div style={{ background: '#f8fafc', padding: '14px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                    <div style={{ fontWeight: 800, fontSize: '0.9rem', color: '#0f172a', marginBottom: '10px' }}>
                      2. Service Evaluation Points (Out of 10)
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {allCriteria.map((c) => (
                        <div key={c.key} style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '12px',
                          background: '#ffffff',
                          padding: '8px 12px',
                          borderRadius: '8px',
                          border: '1px solid #e2e8f0',
                        }}>
                          <label style={{ fontSize: '0.84rem', fontWeight: 600, color: '#1e293b', flex: 1 }}>{c.label}</label>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                            <input
                              type="number"
                              min={0}
                              max={10}
                              className="form-input"
                              style={{ width: '68px', textAlign: 'center', padding: '6px 8px' }}
                              value={assessForm.skillCriteriaScores[c.key] ?? 8}
                              onChange={(e) =>
                                setAssessForm({
                                  ...assessForm,
                                  skillCriteriaScores: { ...assessForm.skillCriteriaScores, [c.key]: Number(e.target.value) },
                                })
                              }
                            />
                            <span style={{ fontSize: '0.82rem', color: '#64748b', fontWeight: 700, whiteSpace: 'nowrap' }}>/ 10</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Observations */}
                  <div>
                    <label className="form-label">3. Practical Observations *</label>
                    <textarea className="form-input" rows={3} required minLength={5} value={assessForm.practicalObservations} onChange={(e) => setAssessForm({ ...assessForm, practicalObservations: e.target.value })} placeholder="Describe hands-on demonstration, safety adherence, communication, and areas to improve..." />
                  </div>

                  {/* Attendance, Outcome, Decision, Level */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px' }}>
                    <div>
                      <label className="form-label">Attendance</label>
                      <select className="form-input" value={assessForm.attendance} onChange={(e) => setAssessForm({ ...assessForm, attendance: e.target.value })}>
                        <option value="PRESENT">PRESENT</option>
                        <option value="ABSENT">ABSENT</option>
                        <option value="NO_SHOW">NO_SHOW</option>
                      </select>
                    </div>
                    <div>
                      <label className="form-label">Outcome</label>
                      <select className="form-input" value={assessForm.outcome} onChange={(e) => setAssessForm({ ...assessForm, outcome: e.target.value })}>
                        <option value="PASS">PASS</option>
                        <option value="NEEDS_IMPROVEMENT">NEEDS_IMPROVEMENT</option>
                        <option value="RETEST_REQUIRED">RETEST_REQUIRED</option>
                        <option value="FAIL">FAIL</option>
                      </select>
                    </div>
                    <div>
                      <label className="form-label">Decision</label>
                      <select className="form-input" value={assessForm.approvalDecision} onChange={(e) => setAssessForm({ ...assessForm, approvalDecision: e.target.value })}>
                        <option value="APPROVED">APPROVED</option>
                        <option value="TRAINING_REQUIRED">TRAINING_REQUIRED</option>
                        <option value="RETEST_REQUIRED">RETEST_REQUIRED</option>
                        <option value="REJECTED">REJECTED</option>
                      </select>
                    </div>
                    {['APPROVED', 'TRAINING_REQUIRED'].includes(assessForm.approvalDecision) && (
                      <div>
                        <label className="form-label">Assign Level</label>
                        <select className="form-input" value={assessForm.assignedLevel} onChange={(e) => setAssessForm({ ...assessForm, assignedLevel: e.target.value })}>
                          <option value="ROOKIE">ROOKIE (Training)</option>
                          <option value="JUNIOR">JUNIOR (Supervised)</option>
                          <option value="SENIOR">SENIOR (Independent)</option>
                        </select>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="form-label">Admin Notes (Optional)</label>
                    <input type="text" className="form-input" value={assessForm.adminNotes} onChange={(e) => setAssessForm({ ...assessForm, adminNotes: e.target.value })} placeholder="Additional feedback for worker or internal audit..." />
                  </div>
                </form>
              </div>

              {/* Fixed Bottom Footer */}
              <div style={{
                padding: '14px 22px',
                borderTop: '1px solid #e2e8f0',
                background: '#f8fafc',
                display: 'flex',
                justifyContent: 'flex-end',
                gap: '10px',
                flexShrink: 0,
              }}>
                <button type="button" className="btn btn-outline" onClick={() => { setModalError(''); setAssessModal(null); }}>Close</button>
                <button type="submit" form="practical-assessment-form" disabled={submitting} className="btn btn-primary">
                  <HiOutlineCheckCircle style={{ marginRight: '6px' }} /> {submitting ? 'Saving...' : 'Save Assessment Result'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        );
      })()}

      {/* MODAL: WORKER PROGRESSION */}
      {promoteModal && createPortal(
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.6)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: '20px', overflowY: 'auto' }}>
          <div className="card" style={{ maxWidth: '460px', width: '100%', padding: '24px', background: '#ffffff' }}>
            <h3 style={{ fontWeight: 800, marginBottom: '10px' }}>
              Update Level — {promoteModal.approvedSkill.skill.name}
            </h3>
            {modalError && (
              <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', padding: '10px 12px', borderRadius: '8px', marginBottom: '12px', fontSize: '0.85rem' }}>
                {modalError}
              </div>
            )}
            <form onSubmit={submitProgression} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label className="form-label">New Worker Level</label>
                <select className="form-input" value={promoteForm.newLevel} onChange={(e) => setPromoteForm({ ...promoteForm, newLevel: e.target.value })}>
                  <option value="ROOKIE">ROOKIE</option>
                  <option value="JUNIOR">JUNIOR</option>
                  <option value="SENIOR">SENIOR</option>
                </select>
              </div>
              <div>
                <label className="form-label">Supervised Jobs Completed</label>
                <input type="number" min={0} className="form-input" value={promoteForm.supervisedJobsCompleted} onChange={(e) => setPromoteForm({ ...promoteForm, supervisedJobsCompleted: e.target.value })} />
              </div>
              <div>
                <label className="form-label">Reason *</label>
                <input type="text" className="form-input" required minLength={3} value={promoteForm.reason} onChange={(e) => setPromoteForm({ ...promoteForm, reason: e.target.value })} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button type="button" className="btn btn-outline" onClick={() => { setModalError(''); setPromoteModal(null); }}>Cancel</button>
                <button type="submit" disabled={submitting} className="btn btn-primary">{submitting ? 'Updating...' : 'Update Level'}</button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {previewCardWorker && (
        <WorkerIDCardModal idCard={previewCardWorker} onClose={() => setPreviewCardWorker(null)} />
      )}
    </div>
  );
};

export default WorkerVerification;
