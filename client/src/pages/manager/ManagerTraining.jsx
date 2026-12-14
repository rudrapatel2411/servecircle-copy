import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  HiOutlineAcademicCap,
  HiOutlineArrowLeft,
  HiOutlineArrowPath,
  HiOutlineArrowTopRightOnSquare,
  HiOutlineCalendarDays,
  HiOutlineCheckCircle,
  HiOutlineClock,
  HiOutlineExclamationTriangle,
  HiOutlineFunnel,
  HiOutlineMagnifyingGlass,
  HiOutlineMapPin,
  HiOutlineNoSymbol,
  HiOutlinePencilSquare,
  HiOutlinePlayCircle,
  HiOutlinePlusCircle,
  HiOutlineTrash,
  HiOutlineTrophy,
  HiOutlineUserGroup,
  HiOutlineXMark,
} from 'react-icons/hi2';
import { requestApi } from '../../utils/authSession';
import { subscribeRealtimeEvent } from '../../utils/realtimeClient';
import TrainingAttendanceCalendar from '../../components/TrainingAttendanceCalendar';
import { SkeletonList } from '../../components/ui';
import '../Dashboard.css';
import '../admin/AdminPages.css';
import '../../styles/TrainingAcademy.css';

const STATUS_BADGE = {
  REQUESTED: { label: 'Pending Schedule', cls: 's-warn' },
  APPROVED_SCHEDULED: { label: 'Scheduled', cls: 's-info' },
  IN_TRAINING: { label: 'In Training', cls: 's-ok' },
  COMPLETED_PROMOTED: { label: 'Promoted to Junior', cls: 's-ok' },
  DROPPED_OUT: { label: 'Disabled (Dropout)', cls: 's-bad' },
  FAILED_CLOSED: { label: 'Closed (Failed)', cls: 's-bad' },
  REJECTED: { label: 'Declined', cls: 's-bad' },
  NO_REQUEST: { label: 'No Training Yet', cls: 's-info' },
};

const TEST_BADGE = {
  PENDING: { label: 'Pending', cls: 's-info' },
  PASS: { label: 'Pass', cls: 's-ok' },
  FAIL: { label: 'Fail', cls: 's-bad' },
  NEEDS_EXTENSION: { label: 'Extended', cls: 's-warn' },
};

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function getTodayIso() {
  return new Date().toISOString().slice(0, 10);
}

function getInitials(name) {
  return String(name || 'RK')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0].toUpperCase())
    .join('');
}

function extractYoutubeThumbPreview(url) {
  const m = String(url || '').match(
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([A-Za-z0-9_-]{11})/
  );
  return m?.[1] ? `https://i.ytimg.com/vi/${m[1]}/hqdefault.jpg` : '';
}

const ManagerTraining = () => {
  const [mode, setMode] = useState('profiles'); // profiles | rollcall | curriculum
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [enrollments, setEnrollments] = useState([]);
  const [unassignedRookies, setUnassignedRookies] = useState([]);
  const [centres, setCentres] = useState([]);
  const [skills, setSkills] = useState([]);
  const [videos, setVideos] = useState([]);
  const [scope, setScope] = useState(null);

  // Profile Filters
  const [search, setSearch] = useState('');
  const [serviceFilter, setServiceFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [centreFilter, setCentreFilter] = useState('ALL');

  // Selected Profile Workspace (Master -> Detail)
  const [selectedProfileRef, setSelectedProfileRef] = useState(null); // { type: 'enrollment' | 'unassigned', id: string }

  // Attendance controls inside Profile Workspace & Roll-call
  const [selectedAttDate, setSelectedAttDate] = useState(getTodayIso());
  const [attRemarks, setAttRemarks] = useState('');
  const [savingAtt, setSavingAtt] = useState(false);

  // Schedule / Approve / Direct Enroll Modal
  const [scheduleModal, setScheduleModal] = useState(null); // { mode: 'approve' | 'edit' | 'direct', enrollment?, rookie? }
  const [scheduleForm, setScheduleForm] = useState({
    skillId: '',
    centreId: '',
    startDate: getTodayIso(),
    dailyStartTime: '10:00',
    dailyEndTime: '13:00',
    weeklyOffDay: 0,
  });

  // Grade Test Modal
  const [gradeModal, setGradeModal] = useState(null); // { enrollment, test }
  const [gradeForm, setGradeForm] = useState({
    practicalMarks: 35,
    theoryMarks: 22,
    disciplineMarks: 16,
    result: 'PASS',
    extraDaysAdded: 0,
    adminNotes: '',
    closeAsFailed: false,
  });

  // Dropout Modal
  const [dropoutModal, setDropoutModal] = useState(null);
  const [dropoutReason, setDropoutReason] = useState('');

  // Curriculum controls
  const [skillSearch, setSkillSearch] = useState('');
  const [editingSkill, setEditingSkill] = useState(null);
  const [skillDraft, setSkillDraft] = useState({
    isTrainingAvailable: true,
    trainingDays: 25,
    minAttendancePct: 80,
    trainingUnavailableReason: '',
  });
  const [videoForm, setVideoForm] = useState({
    skillId: '',
    title: '',
    channelName: '',
    youtubeUrl: '',
    durationLabel: '',
    description: '',
  });
  const [submitting, setSubmitting] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await requestApi('/api/manager/training/overview');
      setEnrollments(data.enrollments || []);
      setUnassignedRookies(data.unassignedRookies || []);
      setCentres(data.centres || []);
      setSkills(data.skills || []);
      setVideos(data.videos || []);
      if (data.scope) setScope(data.scope);
    } catch (err) {
      setError(err.message || 'Could not load training overview');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    const unsub = subscribeRealtimeEvent('notification:new', (p) => {
      if (p?.actionUrl === '/manager/training' || String(p?.title || '').toLowerCase().includes('rookie')) {
        loadAll();
      }
    });
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Unified Rookie Directory List (Enrollments + Unassigned Rookies)
  const unifiedProfiles = useMemo(() => {
    const list = enrollments.map((e) => ({
      key: `enr-${e.id}`,
      type: 'enrollment',
      id: e.id,
      code: e.enrollmentCode,
      workerCode: e.workerProfile?.workerCode,
      fullName: e.workerProfile?.user?.fullName || 'Rookie Worker',
      phone: e.workerProfile?.user?.phone || '',
      email: e.workerProfile?.user?.email || '',
      city: e.workerProfile?.user?.city || e.workerProfile?.city || '',
      skillId: e.skillId,
      skillName: e.skill?.name || '',
      categoryName: e.skill?.category?.name || '',
      centreId: e.centreId || '',
      centreName: e.centre?.name || '',
      status: e.status,
      isAtRisk: Boolean(e.metrics?.isAtRisk),
      enrollment: e,
      rookie: null,
    }));

    for (const r of unassignedRookies) {
      const topApp = r.skillApplications?.[0] || r.approvedSkills?.[0];
      list.push({
        key: `rookie-${r.id}`,
        type: 'unassigned',
        id: r.id,
        code: r.workerCode,
        workerCode: r.workerCode,
        fullName: r.user?.fullName || 'New Rookie',
        phone: r.user?.phone || '',
        email: r.user?.email || '',
        city: r.user?.city || r.city || '',
        skillId: topApp?.skillId || '',
        skillName: topApp?.skill?.name || 'No Skill Selected Yet',
        categoryName: topApp?.skill?.category?.name || 'Onboarding',
        centreId: '',
        centreName: 'Not Assigned',
        status: 'NO_REQUEST',
        isAtRisk: false,
        enrollment: null,
        rookie: r,
      });
    }
    return list;
  }, [enrollments, unassignedRookies]);

  const filteredProfiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return unifiedProfiles.filter((p) => {
      if (serviceFilter !== 'ALL' && p.skillId !== serviceFilter) return false;
      if (centreFilter !== 'ALL' && p.centreId !== centreFilter) return false;
      if (statusFilter === 'AT_RISK') {
        if (!p.isAtRisk) return false;
      } else if (statusFilter !== 'ALL' && p.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        p.fullName.toLowerCase().includes(q) ||
        p.phone.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        String(p.code || '').toLowerCase().includes(q) ||
        String(p.workerCode || '').toLowerCase().includes(q) ||
        p.skillName.toLowerCase().includes(q)
      );
    });
  }, [unifiedProfiles, search, serviceFilter, statusFilter, centreFilter]);

  const selectedProfile = useMemo(() => {
    if (!selectedProfileRef) return null;
    return unifiedProfiles.find(
      (p) => p.type === selectedProfileRef.type && p.id === selectedProfileRef.id
    ) || null;
  }, [unifiedProfiles, selectedProfileRef]);

  const activeTrainees = useMemo(
    () =>
      enrollments.filter((e) => {
        if (e.status !== 'IN_TRAINING' && e.status !== 'APPROVED_SCHEDULED') return false;
        if (centreFilter !== 'ALL' && e.centreId !== centreFilter) return false;
        return true;
      }),
    [enrollments, centreFilter]
  );

  const stats = useMemo(() => {
    const pending = enrollments.filter((e) => e.status === 'REQUESTED').length;
    const active = enrollments.filter((e) => e.status === 'IN_TRAINING' || e.status === 'APPROVED_SCHEDULED').length;
    const atRisk = enrollments.filter((e) => e.metrics?.isAtRisk).length;
    return {
      totalRookies: unifiedProfiles.length,
      active,
      pending,
      atRisk,
    };
  }, [unifiedProfiles, enrollments]);

  const filteredSkills = useMemo(() => {
    const q = skillSearch.trim().toLowerCase();
    if (!q) return skills;
    return skills.filter(
      (s) => s.name.toLowerCase().includes(q) || (s.category?.name || '').toLowerCase().includes(q)
    );
  }, [skills, skillSearch]);

  // ── Actions ───────────────────────────────────────────────────────────────

  const handleMarkAttendance = async (enrollmentId, dateIso, status, remarksText = '') => {
    setSavingAtt(true);
    setError('');
    setSuccess('');
    try {
      await requestApi(`/api/manager/training/enrollments/${enrollmentId}/attendance`, {
        method: 'POST',
        body: {
          attendanceDate: dateIso,
          status,
          remarks: remarksText.trim() || undefined,
        },
      });
      setAttRemarks('');
      setSuccess(`Attendance marked as ${status} for ${dateIso}.`);
      await loadAll();
    } catch (err) {
      setError(err.message || 'Could not mark attendance');
    } finally {
      setSavingAtt(false);
    }
  };

  const openScheduleModal = (modalMode, profileObj) => {
    const eligibleSkills = skills.filter((s) => s.isTrainingAvailable);
    if (modalMode === 'approve' && profileObj.enrollment) {
      const enr = profileObj.enrollment;
      setScheduleForm({
        skillId: enr.skillId,
        centreId: enr.centreId || centres[0]?.id || '',
        startDate: getTodayIso(),
        dailyStartTime: '10:00',
        dailyEndTime: '13:00',
        weeklyOffDay: 0,
      });
      setScheduleModal({ mode: 'approve', enrollment: enr });
    } else if (modalMode === 'edit' && profileObj.enrollment) {
      const enr = profileObj.enrollment;
      setScheduleForm({
        skillId: enr.skillId,
        centreId: enr.centreId || centres[0]?.id || '',
        startDate: enr.startDateIso || getTodayIso(),
        dailyStartTime: enr.dailyStartTime || '10:00',
        dailyEndTime: enr.dailyEndTime || '13:00',
        weeklyOffDay: enr.weeklyOffDay ?? 0,
      });
      setScheduleModal({ mode: 'edit', enrollment: enr });
    } else if (modalMode === 'direct' && profileObj.rookie) {
      const appliedSkillId = profileObj.rookie.skillApplications?.[0]?.skillId;
      const defaultSkill = eligibleSkills.find((s) => s.id === appliedSkillId) || eligibleSkills[0];
      setScheduleForm({
        skillId: defaultSkill?.id || '',
        centreId: centres[0]?.id || '',
        startDate: getTodayIso(),
        dailyStartTime: '10:00',
        dailyEndTime: '13:00',
        weeklyOffDay: 0,
      });
      setScheduleModal({ mode: 'direct', rookie: profileObj.rookie });
    }
  };

  const handleScheduleSubmit = async (e) => {
    e.preventDefault();
    if (!scheduleModal) return;
    setSubmitting(true);
    setError('');
    setSuccess('');
    try {
      if (scheduleModal.mode === 'approve') {
        await requestApi(`/api/manager/training/enrollments/${scheduleModal.enrollment.id}/approve`, {
          method: 'POST',
          body: {
            centreId: scheduleForm.centreId,
            startDate: scheduleForm.startDate,
            dailyStartTime: scheduleForm.dailyStartTime,
            dailyEndTime: scheduleForm.dailyEndTime,
            weeklyOffDay: Number(scheduleForm.weeklyOffDay),
          },
        });
        setSuccess('Training approved and daily batch schedule assigned.');
      } else if (scheduleModal.mode === 'edit') {
        await requestApi(`/api/manager/training/enrollments/${scheduleModal.enrollment.id}/schedule`, {
          method: 'PATCH',
          body: {
            centreId: scheduleForm.centreId,
            startDate: scheduleForm.startDate,
            dailyStartTime: scheduleForm.dailyStartTime,
            dailyEndTime: scheduleForm.dailyEndTime,
            weeklyOffDay: Number(scheduleForm.weeklyOffDay),
          },
        });
        setSuccess('Training centre and daily time slot updated.');
      } else if (scheduleModal.mode === 'direct') {
        const res = await requestApi('/api/manager/training/enrollments/direct-schedule', {
          method: 'POST',
          body: {
            workerProfileId: scheduleModal.rookie.id,
            skillId: scheduleForm.skillId,
            centreId: scheduleForm.centreId,
            startDate: scheduleForm.startDate,
            dailyStartTime: scheduleForm.dailyStartTime,
            dailyEndTime: scheduleForm.dailyEndTime,
            weeklyOffDay: Number(scheduleForm.weeklyOffDay),
          },
        });
        setSuccess('Rookie directly enrolled and scheduled.');
        if (res.enrollment?.id) {
          setSelectedProfileRef({ type: 'enrollment', id: res.enrollment.id });
        }
      }
      setScheduleModal(null);
      await loadAll();
    } catch (err) {
      setError(err.message || 'Could not save training schedule');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRejectRequest = async (enr) => {
    const reason = window.prompt(`Reason to decline ${enr.workerProfile?.user?.fullName}'s request:`, 'Batch capacity full or incomplete documents.');
    if (!reason) return;
    setError('');
    setSuccess('');
    try {
      await requestApi(`/api/manager/training/enrollments/${enr.id}/reject`, {
        method: 'POST',
        body: { reason },
      });
      setSuccess(`Declined ${enr.enrollmentCode}.`);
      await loadAll();
    } catch (err) {
      setError(err.message || 'Could not decline request');
    }
  };

  const openGradeModal = (enrollment, test) => {
    setGradeModal({ enrollment, test });
    setGradeForm({
      practicalMarks: test.practicalMarks ?? 35,
      theoryMarks: test.theoryMarks ?? 22,
      disciplineMarks: test.disciplineMarks ?? 16,
      result: test.result !== 'PENDING' ? test.result : 'PASS',
      extraDaysAdded: 0,
      adminNotes: test.adminNotes || '',
      closeAsFailed: false,
    });
  };

  const handleGradeSubmit = async (e) => {
    e.preventDefault();
    if (!gradeModal) return;
    setSubmitting(true);
    setError('');
    setSuccess('');
    try {
      await requestApi(`/api/manager/training/tests/${gradeModal.test.id}/grade`, {
        method: 'POST',
        body: {
          practicalMarks: Number(gradeForm.practicalMarks),
          theoryMarks: Number(gradeForm.theoryMarks),
          disciplineMarks: Number(gradeForm.disciplineMarks),
          result: gradeForm.result,
          extraDaysAdded: Number(gradeForm.extraDaysAdded || 0),
          adminNotes: gradeForm.adminNotes,
          closeAsFailed: Boolean(gradeForm.closeAsFailed),
        },
      });
      setSuccess(
        `Saved marks for ${gradeModal.enrollment.workerProfile?.user?.fullName}${Number(gradeForm.extraDaysAdded) > 0 ? ` (+${gradeForm.extraDaysAdded} extra days added)` : ''}.`
      );
      setGradeModal(null);
      await loadAll();
    } catch (err) {
      setError(err.message || 'Could not save test marks');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDropoutSubmit = async (e) => {
    e.preventDefault();
    if (!dropoutModal) return;
    setSubmitting(true);
    setError('');
    setSuccess('');
    try {
      await requestApi(`/api/manager/training/enrollments/${dropoutModal.id}/drop-out`, {
        method: 'POST',
        body: { reason: dropoutReason || 'Left mid-training without completion' },
      });
      setSuccess(`${dropoutModal.enrollmentCode} permanently marked DROPPED_OUT and disabled.`);
      setDropoutModal(null);
      setDropoutReason('');
      await loadAll();
    } catch (err) {
      setError(err.message || 'Could not disable enrollment');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePromoteToJunior = async (enr) => {
    setError('');
    setSuccess('');
    try {
      await requestApi(`/api/manager/training/enrollments/${enr.id}/promote-junior`, {
        method: 'POST',
      });
      setSuccess(`${enr.workerProfile?.user?.fullName} promoted to JUNIOR Worker for ${enr.skill?.name}!`);
      await loadAll();
    } catch (err) {
      setError(err.message || 'Could not promote Rookie to Junior');
    }
  };

  const handleSaveSkillConfig = async (skillId) => {
    setSubmitting(true);
    setError('');
    setSuccess('');
    try {
      await requestApi(`/api/manager/training/skills/${skillId}`, {
        method: 'PATCH',
        body: {
          isTrainingAvailable: Boolean(skillDraft.isTrainingAvailable),
          trainingDays: Number(skillDraft.trainingDays),
          minAttendancePct: Number(skillDraft.minAttendancePct),
          trainingUnavailableReason: skillDraft.trainingUnavailableReason || null,
        },
      });
      setEditingSkill(null);
      setSuccess('Updated service training settings.');
      await loadAll();
    } catch (err) {
      setError(err.message || 'Could not update service settings');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddVideo = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setSuccess('');
    try {
      await requestApi('/api/manager/training/videos', {
        method: 'POST',
        body: {
          skillId: videoForm.skillId || null,
          title: videoForm.title,
          channelName: videoForm.channelName || undefined,
          youtubeUrl: videoForm.youtubeUrl,
          durationLabel: videoForm.durationLabel || undefined,
          description: videoForm.description || undefined,
        },
      });
      setVideoForm({ skillId: '', title: '', channelName: '', youtubeUrl: '', durationLabel: '', description: '' });
      setSuccess('Added YouTube training video with poster thumbnail.');
      await loadAll();
    } catch (err) {
      setError(err.message || 'Could not add video');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteVideo = async (videoId) => {
    setError('');
    setSuccess('');
    try {
      await requestApi(`/api/manager/training/videos/${videoId}`, { method: 'DELETE' });
      setSuccess('Video removed.');
      await loadAll();
    } catch (err) {
      setError(err.message || 'Could not delete video');
    }
  };

  const previewThumb = extractYoutubeThumbPreview(videoForm.youtubeUrl);

  return (
    <div className="page-content ta-page">
      {/* Header */}
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          {scope?.city && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '3px 10px', borderRadius: '999px', background: '#dbeafe', color: '#1e40af', fontSize: '0.74rem', fontWeight: 700, marginBottom: '6px' }}>
              <HiOutlineMapPin size={14} />
              <span>{scope.city}{scope.managedCentre?.name ? ` · ${scope.managedCentre.name}` : ' · City Territory'}</span>
            </div>
          )}
          <h1 className="page-title">Rookie Training Academy (Manager Hub)</h1>
          <p className="page-subtitle">
            Manage your territory Rookies: daily centre schedules, attendance calendars, weekly/final tests, extra days, and Junior promotions.
          </p>
        </div>
        <button type="button" className="btn btn-outline btn-sm" onClick={loadAll}>
          <HiOutlineArrowPath size={16} /> Refresh
        </button>
      </div>

      {/* KPI Cards */}
      <div className="ta-kpi-grid">
        <div className="ta-kpi-card">
          <div className="ta-kpi-icon" style={{ background: '#eff6ff', color: '#1d4ed8' }}>
            <HiOutlineUserGroup />
          </div>
          <div>
            <div className="ta-kpi-label">Total Rookie Profiles</div>
            <div className="ta-kpi-value">{stats.totalRookies}</div>
            <div className="ta-kpi-sub">All enrolled &amp; onboarding Rookies</div>
          </div>
        </div>
        <div className="ta-kpi-card">
          <div className="ta-kpi-icon" style={{ background: '#ecfdf5', color: '#047857' }}>
            <HiOutlineAcademicCap />
          </div>
          <div>
            <div className="ta-kpi-label">Active In-Training</div>
            <div className="ta-kpi-value">{stats.active}</div>
            <div className="ta-kpi-sub">Daily centre batches running</div>
          </div>
        </div>
        <div className="ta-kpi-card">
          <div className="ta-kpi-icon" style={{ background: '#fffbeb', color: '#b45309' }}>
            <HiOutlineClock />
          </div>
          <div>
            <div className="ta-kpi-label">Pending Approval</div>
            <div className="ta-kpi-value">{stats.pending}</div>
            <div className="ta-kpi-sub">Need centre &amp; daily time slot</div>
          </div>
        </div>
        <div className="ta-kpi-card">
          <div className="ta-kpi-icon" style={{ background: '#fef2f2', color: '#dc2626' }}>
            <HiOutlineExclamationTriangle />
          </div>
          <div>
            <div className="ta-kpi-label">At-Risk Trainees</div>
            <div className="ta-kpi-value">{stats.atRisk}</div>
            <div className="ta-kpi-sub">3+ consecutive absences or low %</div>
          </div>
        </div>
      </div>

      {error && (
        <div style={{ background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca', padding: '12px 16px', borderRadius: '12px', fontSize: '0.88rem', fontWeight: 600 }}>
          {error}
        </div>
      )}
      {success && (
        <div style={{ background: '#ecfdf5', color: '#065f46', border: '1px solid #a7f3d0', padding: '12px 16px', borderRadius: '12px', fontSize: '0.88rem', fontWeight: 600 }}>
          {success}
        </div>
      )}

      {/* Mode Switcher */}
      <div className="ta-tabs">
        <button
          type="button"
          className={`ta-tab ${mode === 'profiles' ? 'active' : ''}`}
          onClick={() => setMode('profiles')}
        >
          <HiOutlineUserGroup size={17} /> Rookie Profiles ({unifiedProfiles.length})
        </button>
        <button
          type="button"
          className={`ta-tab ${mode === 'rollcall' ? 'active' : ''}`}
          onClick={() => { setMode('rollcall'); setSelectedProfileRef(null); }}
        >
          <HiOutlineCalendarDays size={17} /> Quick Daily Roll-Call ({activeTrainees.length})
        </button>
        <button
          type="button"
          className={`ta-tab ${mode === 'curriculum' ? 'active' : ''}`}
          onClick={() => { setMode('curriculum'); setSelectedProfileRef(null); }}
        >
          <HiOutlinePlayCircle size={17} /> Services &amp; YouTube Videos ({videos.length})
        </button>
      </div>

      {loading ? (
        <SkeletonList count={4} />
      ) : (
        <>
          {/* ── MODE 1: ROOKIE PROFILES (MASTER -> DETAIL WORKSPACE) ────── */}
          {mode === 'profiles' && (
            selectedProfile ? (
              /* ── SELECTED ROOKIE PROFILE WORKSPACE ───────────────────────── */
              <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
                <div>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => setSelectedProfileRef(null)}
                  >
                    <HiOutlineArrowLeft size={16} /> Back to All Rookie Profiles
                  </button>
                </div>

                {/* Profile Hero Card */}
                <div className="ta-hero-banner">
                  <div style={{ display: 'flex', gap: '16px', alignItems: 'flex-start', flex: '1 1 420px' }}>
                    <div className="ta-avatar" style={{ width: '56px', height: '56px', fontSize: '1.2rem', background: 'rgba(255,255,255,0.18)', border: '2px solid rgba(255,255,255,0.35)' }}>
                      {getInitials(selectedProfile.fullName)}
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#93c5fd', letterSpacing: '0.04em' }}>
                          {selectedProfile.code} {selectedProfile.workerCode && selectedProfile.workerCode !== selectedProfile.code ? `· ${selectedProfile.workerCode}` : ''}
                        </span>
                        <span className={`pill ${STATUS_BADGE[selectedProfile.status]?.cls || 's-info'}`}>
                          {STATUS_BADGE[selectedProfile.status]?.label || selectedProfile.status}
                        </span>
                        {selectedProfile.isAtRisk && (
                          <span className="pill s-bad">At Risk ({selectedProfile.enrollment?.consecutiveAbsences} consec. absent)</span>
                        )}
                      </div>
                      <h2 style={{ margin: '4px 0', fontSize: '1.4rem', fontWeight: 800, color: '#fff' }}>
                        {selectedProfile.fullName}
                      </h2>
                      <div style={{ fontSize: '0.84rem', color: '#dbeafe' }}>
                        {selectedProfile.phone} · {selectedProfile.email} · {selectedProfile.city}
                      </div>

                      {/* Schedule Tiles */}
                      {selectedProfile.enrollment ? (
                        <div className="ta-schedule-strip">
                          <div className="ta-schedule-tile">
                            <div className="ta-schedule-tile-label">Training Service</div>
                            <div className="ta-schedule-tile-val">{selectedProfile.skillName}</div>
                          </div>
                          <div className="ta-schedule-tile">
                            <div className="ta-schedule-tile-label">Assigned Centre</div>
                            <div className="ta-schedule-tile-val">
                              {selectedProfile.enrollment.centre?.name || 'Pending Assignment'}
                            </div>
                          </div>
                          <div className="ta-schedule-tile">
                            <div className="ta-schedule-tile-label">Daily Batch Time</div>
                            <div className="ta-schedule-tile-val">
                              {selectedProfile.enrollment.dailyStartTime
                                ? `${selectedProfile.enrollment.dailyStartTime} – ${selectedProfile.enrollment.dailyEndTime}`
                                : 'Not Scheduled Yet'}
                            </div>
                          </div>
                          <div className="ta-schedule-tile">
                            <div className="ta-schedule-tile-label">Training Duration</div>
                            <div className="ta-schedule-tile-val">
                              {selectedProfile.enrollment.startDateIso
                                ? `Day ${selectedProfile.enrollment.metrics?.currentDayNumber}/${selectedProfile.enrollment.metrics?.totalPlannedDays} (${selectedProfile.enrollment.startDateIso} → ${selectedProfile.enrollment.expectedEndDateIso})`
                                : `${selectedProfile.enrollment.baseDays} Days`}
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div style={{ marginTop: '10px', fontSize: '0.86rem', color: '#fef08a' }}>
                          This Rookie has not requested a training batch yet. Click "Assign Training Batch" to enroll them directly.
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right Action Buttons */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', minWidth: '210px' }}>
                    {selectedProfile.type === 'unassigned' && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        style={{ background: '#22c55e', borderColor: '#22c55e', color: '#052e16', fontWeight: 800 }}
                        onClick={() => openScheduleModal('direct', selectedProfile)}
                      >
                        <HiOutlinePlusCircle size={16} /> Assign Training Batch
                      </button>
                    )}

                    {selectedProfile.enrollment?.status === 'REQUESTED' && (
                      <>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          style={{ background: '#22c55e', borderColor: '#22c55e', color: '#052e16', fontWeight: 800 }}
                          onClick={() => openScheduleModal('approve', selectedProfile)}
                        >
                          <HiOutlineCheckCircle size={16} /> Approve &amp; Set Time Slot
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          style={{ color: '#fecaca', borderColor: 'rgba(254,202,202,0.5)' }}
                          onClick={() => handleRejectRequest(selectedProfile.enrollment)}
                        >
                          Decline Request
                        </button>
                      </>
                    )}

                    {(selectedProfile.enrollment?.status === 'IN_TRAINING' || selectedProfile.enrollment?.status === 'APPROVED_SCHEDULED') && (
                      <>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          style={{ color: '#fff', borderColor: 'rgba(255,255,255,0.4)' }}
                          onClick={() => openScheduleModal('edit', selectedProfile)}
                        >
                          <HiOutlinePencilSquare size={16} /> Edit Centre / Time Slot
                        </button>
                        <button
                          type="button"
                          disabled={!selectedProfile.enrollment.metrics?.readyForJuniorPromotion}
                          className="btn btn-primary btn-sm"
                          style={{
                            background: selectedProfile.enrollment.metrics?.readyForJuniorPromotion ? '#22c55e' : 'rgba(255,255,255,0.16)',
                            borderColor: 'transparent',
                            color: selectedProfile.enrollment.metrics?.readyForJuniorPromotion ? '#052e16' : '#cbd5e1',
                            fontWeight: 800,
                          }}
                          onClick={() => handlePromoteToJunior(selectedProfile.enrollment)}
                        >
                          <HiOutlineTrophy size={16} /> Promote to Junior
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          style={{ color: '#fecaca', borderColor: 'rgba(252,165,165,0.5)' }}
                          onClick={() => {
                            setDropoutModal(selectedProfile.enrollment);
                            setDropoutReason('');
                          }}
                        >
                          <HiOutlineNoSymbol size={16} /> Mark Dropped Out
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Readiness Checklist & Workspace if Enrollment Exists */}
                {selectedProfile.enrollment && (
                  <>
                    <div className="ta-panel" style={{ padding: '14px 18px', display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center', justifyContent: 'space-between' }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
                        <strong style={{ fontSize: '0.84rem', color: '#0f172a' }}>Junior Promotion Checklist:</strong>
                        <span className={`pill ${selectedProfile.enrollment.metrics?.allVideosCompleted ? 's-ok' : 's-warn'}`}>
                          1. YouTube Videos: {selectedProfile.enrollment.metrics?.completedVideosCount}/{selectedProfile.enrollment.metrics?.requiredVideosCount}
                        </span>
                        <span className={`pill ${selectedProfile.enrollment.metrics?.attendanceMet ? 's-ok' : 's-bad'}`}>
                          2. Attendance: {selectedProfile.enrollment.metrics?.attendancePct}% (Min {selectedProfile.enrollment.minAttendancePct}%)
                        </span>
                        <span className={`pill ${selectedProfile.enrollment.metrics?.finalTestPassed ? 's-ok' : 's-info'}`}>
                          3. Final Test: {selectedProfile.enrollment.metrics?.finalTestPassed ? 'Passed ✓' : 'Pending'}
                        </span>
                      </div>
                      {selectedProfile.enrollment.previousDropoutsCount > 0 && (
                        <span className="pill s-bad">Previous Dropouts: {selectedProfile.enrollment.previousDropoutsCount}</span>
                      )}
                    </div>

                    <div className="ta-workspace-grid">
                      {/* LEFT COLUMN: ATTENDANCE MANAGEMENT & CALENDAR */}
                      <div className="ta-panel" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                          <div>
                            <h3 style={{ margin: 0, fontWeight: 800, fontSize: '1.05rem', color: '#0f172a' }}>
                              Attendance Calendar &amp; Daily Marking
                            </h3>
                            <p style={{ margin: '2px 0 0', fontSize: '0.78rem', color: '#64748b' }}>
                              Click any date on the calendar (or pick date below) to mark Present, Late, Absent, or Holiday.
                            </p>
                          </div>
                          <div style={{ textAlign: 'right' }}>
                            <div style={{ fontSize: '1.2rem', fontWeight: 800, color: selectedProfile.enrollment.metrics?.attendanceMet ? '#16a34a' : '#dc2626' }}>
                              {selectedProfile.enrollment.metrics?.attendancePct}%
                            </div>
                            <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                              {selectedProfile.enrollment.metrics?.presentDays}P · {selectedProfile.enrollment.metrics?.lateDays}L · {selectedProfile.enrollment.metrics?.absentDays}A · {selectedProfile.enrollment.metrics?.holidayDays}H
                            </div>
                          </div>
                        </div>

                        {/* Interactive Date Marker Controls */}
                        {(selectedProfile.enrollment.status === 'IN_TRAINING' || selectedProfile.enrollment.status === 'APPROVED_SCHEDULED') && (
                          <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
                              <div>
                                <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#475569', display: 'block', marginBottom: '3px' }}>Selected Date</label>
                                <input
                                  type="date"
                                  max={getTodayIso()}
                                  min={selectedProfile.enrollment.startDateIso || undefined}
                                  value={selectedAttDate}
                                  onChange={(e) => setSelectedAttDate(e.target.value)}
                                  className="input-field"
                                  style={{ padding: '6px 10px', minHeight: '36px' }}
                                />
                              </div>
                              <div style={{ flex: 1, minWidth: '160px' }}>
                                <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#475569', display: 'block', marginBottom: '3px' }}>Remarks (Optional)</label>
                                <input
                                  type="text"
                                  value={attRemarks}
                                  onChange={(e) => setAttRemarks(e.target.value)}
                                  placeholder="e.g. Arrived on time / Late 15 mins"
                                  className="input-field"
                                  style={{ padding: '6px 10px', minHeight: '36px' }}
                                />
                              </div>
                            </div>

                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                              {[
                                { st: 'PRESENT', label: 'Present ✓', bg: '#16a34a', color: '#fff' },
                                { st: 'LATE', label: 'Late', bg: '#d97706', color: '#fff' },
                                { st: 'ABSENT', label: 'Absent ✕', bg: '#dc2626', color: '#fff' },
                                { st: 'EXCUSED_LEAVE', label: 'Excused', bg: '#0284c7', color: '#fff' },
                                { st: 'CENTRE_HOLIDAY', label: 'Holiday', bg: '#475569', color: '#fff' },
                              ].map((btn) => (
                                <button
                                  key={btn.st}
                                  type="button"
                                  disabled={savingAtt}
                                  onClick={() => handleMarkAttendance(selectedProfile.enrollment.id, selectedAttDate, btn.st, attRemarks)}
                                  className="btn btn-sm"
                                  style={{ background: btn.bg, color: btn.color, border: 'none', fontWeight: 700 }}
                                >
                                  {btn.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {selectedProfile.enrollment.startDateIso ? (
                          <TrainingAttendanceCalendar
                            startDateIso={selectedProfile.enrollment.startDateIso}
                            expectedEndDateIso={selectedProfile.enrollment.expectedEndDateIso}
                            weeklyOffDay={selectedProfile.enrollment.weeklyOffDay}
                            attendances={selectedProfile.enrollment.attendances}
                            editable={selectedProfile.enrollment.status === 'IN_TRAINING' || selectedProfile.enrollment.status === 'APPROVED_SCHEDULED'}
                            onSelectDate={(iso) => setSelectedAttDate(iso)}
                          />
                        ) : (
                          <div style={{ padding: '24px', textAlign: 'center', color: '#64748b', background: '#f8fafc', borderRadius: '12px' }}>
                            Approve and set a Start Date to activate the Attendance Calendar.
                          </div>
                        )}
                      </div>

                      {/* RIGHT COLUMN: TESTS, EXTENSIONS & VIDEOS */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
                        {/* Weekly & Final Tests */}
                        <div className="ta-panel">
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
                            <h3 style={{ margin: 0, fontWeight: 800, fontSize: '1.05rem', color: '#0f172a' }}>
                              Weekly &amp; Final Tests
                            </h3>
                            <span style={{ fontSize: '0.76rem', color: '#64748b' }}>
                              {selectedProfile.enrollment.extraDaysAdded > 0
                                ? `+${selectedProfile.enrollment.extraDaysAdded}d extended (Max 21d)`
                                : 'Can add extra days during tests'}
                            </span>
                          </div>

                          {selectedProfile.enrollment.tests?.length === 0 ? (
                            <div style={{ padding: '20px', textAlign: 'center', color: '#64748b', background: '#f8fafc', borderRadius: '12px' }}>
                              Weekly and Final test schedule will appear once batch is approved.
                            </div>
                          ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                              {selectedProfile.enrollment.tests.map((t) => {
                                const badge = TEST_BADGE[t.result] || TEST_BADGE.PENDING;
                                const isFinal = t.testType === 'FINAL_TEST';
                                const isLocked = t.isUnlocked === false && t.result === 'PENDING';
                                return (
                                  <div
                                    key={t.id}
                                    style={{
                                      padding: '12px 14px',
                                      borderRadius: '12px',
                                      border: isFinal ? '1.5px solid #93c5fd' : '1px solid #e2e8f0',
                                      background: isLocked ? '#f1f5f9' : isFinal ? '#eff6ff' : '#f8fafc',
                                      opacity: isLocked ? 0.85 : 1,
                                      display: 'flex',
                                      justifyContent: 'space-between',
                                      alignItems: 'center',
                                      flexWrap: 'wrap',
                                      gap: '10px',
                                    }}
                                  >
                                    <div>
                                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                        <strong style={{ fontSize: '0.9rem', color: '#0f172a' }}>
                                          {isFinal ? 'Final Certification Test' : `Week ${t.weekNumber} Test`}
                                        </strong>
                                        <span className={`pill ${isLocked ? 's-warn' : badge.cls}`}>
                                          {isLocked
                                            ? (t.unlocksInDays > 0 ? `Locked · ${t.unlocksInDays}d left` : 'Locked')
                                            : badge.label}
                                        </span>
                                        {t.extraDaysAdded > 0 && (
                                          <span className="pill s-warn">+{t.extraDaysAdded}d</span>
                                        )}
                                      </div>
                                      <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: '3px' }}>
                                        {isLocked ? 'Unlocks on:' : 'Date:'} <strong>{t.scheduledDateIso || String(t.scheduledDate).slice(0, 10)}</strong>
                                        {t.totalMarks !== null && t.totalMarks !== undefined && (
                                          <span style={{ marginLeft: '10px', color: '#0f172a', fontWeight: 700 }}>
                                            Score: {t.totalMarks}/100 (P:{t.practicalMarks} T:{t.theoryMarks} D:{t.disciplineMarks})
                                          </span>
                                        )}
                                      </div>
                                      {isLocked && t.lockReason && (
                                        <div style={{ fontSize: '0.74rem', color: '#92400e', marginTop: '3px' }}>{t.lockReason}</div>
                                      )}
                                      {t.adminNotes && (
                                        <div style={{ fontSize: '0.76rem', color: '#334155', marginTop: '3px' }}>"{t.adminNotes}"</div>
                                      )}
                                    </div>

                                    {(selectedProfile.enrollment.status === 'IN_TRAINING' || selectedProfile.enrollment.status === 'APPROVED_SCHEDULED') && (
                                      <button
                                        type="button"
                                        disabled={isLocked}
                                        title={isLocked ? (t.lockReason || 'Locked until scheduled week completes') : 'Grade test or extend training days'}
                                        className="btn btn-outline btn-sm"
                                        onClick={() => openGradeModal(selectedProfile.enrollment, t)}
                                      >
                                        {isLocked ? 'Locked' : t.result === 'PENDING' ? 'Grade / Extend' : 'Edit Marks'}
                                      </button>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {/* Videos Watched by Rookie */}
                        <div className="ta-panel">
                          <h3 style={{ margin: '0 0 12px', fontWeight: 800, fontSize: '1.05rem', color: '#0f172a' }}>
                            YouTube Training Videos ({selectedProfile.enrollment.metrics?.completedVideosCount}/{selectedProfile.enrollment.metrics?.requiredVideosCount} Watched)
                          </h3>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                            {(selectedProfile.enrollment.videoProgressList || []).map((v) => (
                              <div key={v.id} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '8px', border: '1px solid #e2e8f0', borderRadius: '10px' }}>
                                <img src={v.thumbnailUrl} alt={v.title} style={{ width: '76px', height: '44px', objectFit: 'cover', borderRadius: '6px', flexShrink: 0 }} />
                                <div style={{ flex: 1, minWidth: 0 }}>
                                  <div style={{ fontWeight: 700, fontSize: '0.82rem', color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                    {v.title}
                                  </div>
                                  <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                                    {v.isCore ? 'Core Mandatory' : selectedProfile.skillName} · {v.channelName}
                                  </div>
                                </div>
                                <span className={`pill ${v.isCompleted ? 's-ok' : 's-warn'}`}>
                                  {v.isCompleted ? `Watched (${v.openedCount}x)` : 'Pending'}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </div>
            ) : (
              /* ── ROOKIE PROFILES DIRECTORY & FILTERS ───────────────────── */
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div className="ta-filter-bar">
                  <div style={{ position: 'relative' }}>
                    <HiOutlineMagnifyingGlass size={17} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search Rookie name, phone, code (TRN/SC-W)..."
                      className="input-field"
                      style={{ paddingLeft: '36px' }}
                    />
                  </div>

                  <select
                    value={serviceFilter}
                    onChange={(e) => setServiceFilter(e.target.value)}
                    className="input-field"
                  >
                    <option value="ALL">All Services / Skills</option>
                    {skills.filter((s) => s.isTrainingAvailable).map((s) => (
                      <option key={s.id} value={s.id}>{s.name} ({s.category?.name})</option>
                    ))}
                  </select>

                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="input-field"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="IN_TRAINING">In Training</option>
                    <option value="REQUESTED">Pending Approval</option>
                    <option value="APPROVED_SCHEDULED">Scheduled</option>
                    <option value="AT_RISK">At Risk (Low Attendance)</option>
                    <option value="NO_REQUEST">No Training Request Yet</option>
                    <option value="COMPLETED_PROMOTED">Promoted to Junior</option>
                    <option value="DROPPED_OUT">Disabled (Dropout)</option>
                    <option value="FAILED_CLOSED">Closed (Failed)</option>
                  </select>

                  <select
                    value={centreFilter}
                    onChange={(e) => setCentreFilter(e.target.value)}
                    className="input-field"
                  >
                    <option value="ALL">All Training Centres</option>
                    {centres.map((c) => (
                      <option key={c.id} value={c.id}>{c.name} ({c.city})</option>
                    ))}
                  </select>

                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      setSearch('');
                      setServiceFilter('ALL');
                      setStatusFilter('ALL');
                      setCentreFilter('ALL');
                    }}
                  >
                    <HiOutlineFunnel size={15} /> Reset
                  </button>
                </div>

                <div style={{ fontSize: '0.82rem', color: '#475569', fontWeight: 600 }}>
                  Showing <strong>{filteredProfiles.length}</strong> of <strong>{unifiedProfiles.length}</strong> Rookie profile(s) — click any profile to open their attendance calendar, time slot, and tests.
                </div>

                {filteredProfiles.length === 0 ? (
                  <div className="ta-panel" style={{ textAlign: 'center', color: '#64748b', padding: '36px' }}>
                    No Rookie profiles match your current filters.
                  </div>
                ) : (
                  <div className="ta-profile-grid">
                    {filteredProfiles.map((p) => {
                      const badge = STATUS_BADGE[p.status] || STATUS_BADGE.NO_REQUEST;
                      const enr = p.enrollment;
                      const pct = enr?.metrics?.attendancePct ?? null;
                      const dayPct = enr?.metrics?.totalPlannedDays
                        ? Math.min(100, Math.round(((enr.metrics.currentDayNumber || 0) / enr.metrics.totalPlannedDays) * 100))
                        : 0;

                      return (
                        <div
                          key={p.key}
                          className="ta-profile-card"
                          onClick={() => setSelectedProfileRef({ type: p.type, id: p.id })}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => e.key === 'Enter' && setSelectedProfileRef({ type: p.type, id: p.id })}
                        >
                          <div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px' }}>
                              <div style={{ display: 'flex', gap: '12px', alignItems: 'center', minWidth: 0 }}>
                                <div className="ta-avatar">{getInitials(p.fullName)}</div>
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ fontWeight: 800, fontSize: '1rem', color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                    {p.fullName}
                                  </div>
                                  <div style={{ fontSize: '0.76rem', color: '#64748b' }}>
                                    {p.code} · {p.phone} · {p.city}
                                  </div>
                                </div>
                              </div>
                              <span className={`pill ${badge.cls}`} style={{ whiteSpace: 'nowrap' }}>{badge.label}</span>
                            </div>

                            <div style={{ marginTop: '12px', padding: '10px 12px', background: '#f8fafc', borderRadius: '10px', fontSize: '0.8rem', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                              <div><strong>Service:</strong> {p.skillName} <span style={{ color: '#64748b' }}>({p.categoryName})</span></div>
                              {enr?.centre ? (
                                <div>
                                  <strong>Batch:</strong> {enr.centre.name} · <strong>{enr.dailyStartTime}–{enr.dailyEndTime}</strong>
                                </div>
                              ) : (
                                <div style={{ color: '#64748b' }}><strong>Batch:</strong> Not scheduled yet</div>
                              )}
                            </div>

                            {enr && enr.startDateIso && (
                              <div style={{ marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem', fontWeight: 700, color: '#334155' }}>
                                  <span>Day {enr.metrics?.currentDayNumber}/{enr.metrics?.totalPlannedDays}</span>
                                  <span style={{ color: enr.metrics?.attendanceMet ? '#16a34a' : '#dc2626' }}>
                                    Attendance: {pct}% (Min {enr.minAttendancePct}%)
                                  </span>
                                </div>
                                <div className="ta-progress-track">
                                  <div className="ta-progress-fill" style={{ width: `${dayPct}%` }} />
                                </div>
                              </div>
                            )}

                            {p.isAtRisk && (
                              <div style={{ marginTop: '8px', fontSize: '0.75rem', fontWeight: 700, color: '#dc2626' }}>
                                ⚠ At Risk: {enr?.consecutiveAbsences} consecutive absences
                              </div>
                            )}
                          </div>

                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '10px', borderTop: '1px solid #f1f5f9', fontSize: '0.8rem', fontWeight: 700, color: '#1e40af' }}>
                            <span>
                              {enr ? `Videos: ${enr.metrics?.completedVideosCount}/${enr.metrics?.requiredVideosCount}` : 'Onboarding Rookie'}
                            </span>
                            <span>Open Profile &amp; Manage →</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )
          )}

          {/* ── MODE 2: TODAY'S QUICK ROLL-CALL ─────────────────────────── */}
          {mode === 'rollcall' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div className="ta-panel" style={{ padding: '14px 18px', display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center' }}>
                  <label style={{ fontSize: '0.82rem', fontWeight: 700 }}>
                    Date:
                    <input
                      type="date"
                      max={getTodayIso()}
                      value={selectedAttDate}
                      onChange={(e) => setSelectedAttDate(e.target.value)}
                      className="input-field"
                      style={{ marginLeft: '8px', width: 'auto', display: 'inline-block' }}
                    />
                  </label>
                  <select
                    value={centreFilter}
                    onChange={(e) => setCentreFilter(e.target.value)}
                    className="input-field"
                    style={{ width: 'auto' }}
                  >
                    <option value="ALL">All Centres</option>
                    {centres.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>1-click attendance for active batches</span>
              </div>

              {activeTrainees.length === 0 ? (
                <div className="ta-panel" style={{ textAlign: 'center', color: '#64748b', padding: '32px' }}>
                  No active trainees in this centre filter.
                </div>
              ) : (
                <div className="ta-table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Rookie</th>
                        <th>Service &amp; Slot</th>
                        <th>Attendance %</th>
                        <th>On {selectedAttDate}</th>
                        <th>Quick Mark</th>
                        <th>Profile</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeTrainees.map((e) => {
                        const dayRec = (e.attendances || []).find((a) => String(a.attendanceDate).slice(0, 10) === selectedAttDate);
                        return (
                          <tr key={e.id}>
                            <td>
                              <div style={{ fontWeight: 700 }}>{e.workerProfile?.user?.fullName}</div>
                              <div style={{ fontSize: '0.74rem', color: '#64748b' }}>{e.enrollmentCode}</div>
                            </td>
                            <td>
                              <div style={{ fontWeight: 600 }}>{e.skill?.name}</div>
                              <div style={{ fontSize: '0.74rem', color: '#475569' }}>{e.centre?.name} · {e.dailyStartTime}–{e.dailyEndTime}</div>
                            </td>
                            <td>
                              <strong style={{ color: e.metrics?.attendanceMet ? '#16a34a' : '#dc2626' }}>{e.metrics?.attendancePct}%</strong>
                              <span style={{ fontSize: '0.74rem', color: '#64748b', marginLeft: '6px' }}>({e.metrics?.presentDays}P/{e.metrics?.absentDays}A)</span>
                            </td>
                            <td>
                              {dayRec ? (
                                <span className={`pill ${dayRec.status === 'PRESENT' ? 's-ok' : dayRec.status === 'ABSENT' ? 's-bad' : 's-warn'}`}>
                                  {dayRec.status}
                                </span>
                              ) : (
                                <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>Not marked</span>
                              )}
                            </td>
                            <td>
                              <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                                {[
                                  { st: 'PRESENT', label: 'P' },
                                  { st: 'LATE', label: 'L' },
                                  { st: 'ABSENT', label: 'A' },
                                  { st: 'CENTRE_HOLIDAY', label: 'Hol' },
                                ].map((b) => (
                                  <button
                                    key={b.st}
                                    type="button"
                                    disabled={savingAtt}
                                    onClick={() => handleMarkAttendance(e.id, selectedAttDate, b.st)}
                                    className={`btn ${dayRec?.status === b.st ? 'btn-primary' : 'btn-outline'} btn-sm`}
                                    style={{ padding: '4px 10px', minHeight: '28px', fontSize: '0.74rem' }}
                                  >
                                    {b.label}
                                  </button>
                                ))}
                              </div>
                            </td>
                            <td>
                              <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                onClick={() => {
                                  setMode('profiles');
                                  setSelectedProfileRef({ type: 'enrollment', id: e.id });
                                }}
                              >
                                Open Profile
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ── MODE 3: SERVICES & YOUTUBE VIDEOS ───────────────────────── */}
          {mode === 'curriculum' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              <div className="ta-panel">
                <h3 style={{ margin: '0 0 12px', fontWeight: 800, fontSize: '1.05rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <HiOutlinePlayCircle size={22} style={{ color: '#dc2626' }} />
                  Add YouTube Training Video (Auto Poster Thumbnail)
                </h3>
                <form onSubmit={handleAddVideo} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '12px' }}>
                  <div>
                    <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Target Skill</label>
                    <select value={videoForm.skillId} onChange={(e) => setVideoForm({ ...videoForm, skillId: e.target.value })} className="input-field">
                      <option value="">Core Mandatory (All Rookies)</option>
                      {skills.filter((s) => s.isTrainingAvailable).map((s) => (
                        <option key={s.id} value={s.id}>{s.category?.name} — {s.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Video Title *</label>
                    <input required value={videoForm.title} onChange={(e) => setVideoForm({ ...videoForm, title: e.target.value })} placeholder="e.g. Split AC Gas Charging Practical" className="input-field" />
                  </div>
                  <div>
                    <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>YouTube URL *</label>
                    <input required value={videoForm.youtubeUrl} onChange={(e) => setVideoForm({ ...videoForm, youtubeUrl: e.target.value })} placeholder="https://www.youtube.com/watch?v=..." className="input-field" />
                  </div>
                  <div>
                    <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Channel &amp; Duration</label>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <input value={videoForm.channelName} onChange={(e) => setVideoForm({ ...videoForm, channelName: e.target.value })} placeholder="Channel" className="input-field" />
                      <input value={videoForm.durationLabel} onChange={(e) => setVideoForm({ ...videoForm, durationLabel: e.target.value })} placeholder="15:30" className="input-field" style={{ maxWidth: '88px' }} />
                    </div>
                  </div>
                  <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                    {previewThumb ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <img src={previewThumb} alt="Poster preview" style={{ width: '96px', height: '54px', objectFit: 'cover', borderRadius: '8px', border: '1px solid #cbd5e1' }} />
                        <span style={{ fontSize: '0.78rem', color: '#166534', fontWeight: 700 }}>Poster Thumbnail Ready ✓</span>
                      </div>
                    ) : (
                      <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Paste any YouTube video URL to preview poster thumbnail</span>
                    )}
                    <button type="submit" className="btn btn-primary btn-sm" disabled={submitting}>
                      <HiOutlinePlusCircle size={16} /> Add Video
                    </button>
                  </div>
                </form>

                <div className="ta-video-grid" style={{ marginTop: '18px' }}>
                  {videos.map((v) => (
                    <div key={v.id} className="ta-video-card">
                      <a href={v.youtubeUrl} target="_blank" rel="noopener noreferrer" style={{ display: 'block', aspectRatio: '16 / 9', background: '#0f172a', position: 'relative' }}>
                        <img src={v.thumbnailUrl} alt={v.title} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      </a>
                      <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: '6px', flex: 1, justifyContent: 'space-between' }}>
                        <div>
                          <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#2563eb' }}>{v.skill ? v.skill.name : 'Core Mandatory'}</div>
                          <div style={{ fontWeight: 700, fontSize: '0.84rem', color: '#0f172a' }}>{v.title}</div>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <a href={v.youtubeUrl} target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.74rem', color: '#2563eb', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            Open YouTube <HiOutlineArrowTopRightOnSquare size={13} />
                          </a>
                          <button type="button" className="btn-icon-sm danger" onClick={() => handleDeleteVideo(v.id)} title="Remove video">
                            <HiOutlineTrash size={14} />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* 82 Skills Training Days */}
              <div className="ta-panel">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
                  <h3 style={{ margin: 0, fontWeight: 800, fontSize: '1.05rem' }}>Service Training Days &amp; Eligibility ({skills.length} Skills)</h3>
                  <input type="text" value={skillSearch} onChange={(e) => setSkillSearch(e.target.value)} placeholder="Search skill or category..." className="input-field" style={{ maxWidth: '260px' }} />
                </div>
                <div className="ta-table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Category</th>
                        <th>Skill</th>
                        <th>Status</th>
                        <th>Days</th>
                        <th>Min Attendance</th>
                        <th>Edit</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredSkills.map((s) => {
                        const isEdit = editingSkill === s.id;
                        return (
                          <tr key={s.id}>
                            <td style={{ fontSize: '0.78rem', color: '#64748b' }}>{s.category?.name}</td>
                            <td style={{ fontWeight: 700 }}>{s.name}</td>
                            <td>
                              {isEdit ? (
                                <select value={skillDraft.isTrainingAvailable ? 'YES' : 'NO'} onChange={(e) => setSkillDraft({ ...skillDraft, isTrainingAvailable: e.target.value === 'YES' })} className="input-field" style={{ padding: '4px 8px', minHeight: '32px' }}>
                                  <option value="YES">Training Available</option>
                                  <option value="NO">No Training Available</option>
                                </select>
                              ) : s.isTrainingAvailable ? (
                                <span className="pill s-ok">Available</span>
                              ) : (
                                <span className="pill s-bad" title={s.trainingUnavailableReason || ''}>No Training</span>
                              )}
                            </td>
                            <td>
                              {isEdit ? (
                                <input type="number" min={0} max={120} disabled={!skillDraft.isTrainingAvailable} value={skillDraft.isTrainingAvailable ? skillDraft.trainingDays : 0} onChange={(e) => setSkillDraft({ ...skillDraft, trainingDays: Number(e.target.value) })} className="input-field" style={{ width: '76px', padding: '4px 8px', minHeight: '32px' }} />
                              ) : (
                                <strong>{s.isTrainingAvailable ? `${s.trainingDays}d` : '—'}</strong>
                              )}
                            </td>
                            <td>
                              {isEdit ? (
                                <input type="number" min={50} max={100} value={skillDraft.minAttendancePct} onChange={(e) => setSkillDraft({ ...skillDraft, minAttendancePct: Number(e.target.value) })} className="input-field" style={{ width: '76px', padding: '4px 8px', minHeight: '32px' }} />
                              ) : (
                                `${s.minAttendancePct}%`
                              )}
                            </td>
                            <td>
                              {isEdit ? (
                                <div style={{ display: 'flex', gap: '6px' }}>
                                  <button type="button" className="btn btn-primary btn-sm" onClick={() => handleSaveSkillConfig(s.id)} disabled={submitting}>Save</button>
                                  <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditingSkill(null)}>Cancel</button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  className="btn btn-outline btn-sm"
                                  onClick={() => {
                                    setEditingSkill(s.id);
                                    setSkillDraft({
                                      isTrainingAvailable: s.isTrainingAvailable,
                                      trainingDays: s.trainingDays || 25,
                                      minAttendancePct: s.minAttendancePct || 80,
                                      trainingUnavailableReason: s.trainingUnavailableReason || '',
                                    });
                                  }}
                                >
                                  Edit
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* ── MODAL: SCHEDULE / EDIT / DIRECT ASSIGN ──────────────────────── */}
      {scheduleModal && createPortal(
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div className="ta-panel" style={{ width: 'min(480px, 100%)', position: 'relative' }}>
            <button type="button" onClick={() => setScheduleModal(null)} style={{ position: 'absolute', top: '14px', right: '14px', border: 'none', background: 'transparent', cursor: 'pointer' }}>
              <HiOutlineXMark size={22} />
            </button>
            <h3 style={{ margin: '0 0 6px', fontWeight: 800 }}>
              {scheduleModal.mode === 'edit' ? 'Edit Centre & Daily Time Slot' : scheduleModal.mode === 'direct' ? 'Assign Training Batch Directly' : 'Approve & Schedule Training'}
            </h3>
            <p style={{ margin: '0 0 14px', fontSize: '0.84rem', color: '#475569' }}>
              {scheduleModal.enrollment?.workerProfile?.user?.fullName || scheduleModal.rookie?.user?.fullName}
            </p>
            <form onSubmit={handleScheduleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {scheduleModal.mode === 'direct' && (
                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Select Training Service</label>
                  <select required value={scheduleForm.skillId} onChange={(e) => setScheduleForm({ ...scheduleForm, skillId: e.target.value })} className="input-field">
                    {skills.filter((s) => s.isTrainingAvailable).map((s) => (
                      <option key={s.id} value={s.id}>{s.name} ({s.trainingDays} Days · {s.category?.name})</option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label style={{ fontSize: '0.8rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Training Centre</label>
                <select required value={scheduleForm.centreId} onChange={(e) => setScheduleForm({ ...scheduleForm, centreId: e.target.value })} className="input-field">
                  {centres.map((c) => (
                    <option key={c.id} value={c.id}>{c.name} ({c.city})</option>
                  ))}
                </select>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Start Date</label>
                  <input type="date" required value={scheduleForm.startDate} onChange={(e) => setScheduleForm({ ...scheduleForm, startDate: e.target.value })} className="input-field" />
                </div>
                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Weekly Off</label>
                  <select value={scheduleForm.weeklyOffDay} onChange={(e) => setScheduleForm({ ...scheduleForm, weeklyOffDay: Number(e.target.value) })} className="input-field">
                    {WEEKDAY_NAMES.map((name, idx) => (
                      <option key={name} value={idx}>{name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Daily Start Time</label>
                  <input type="time" required value={scheduleForm.dailyStartTime} onChange={(e) => setScheduleForm({ ...scheduleForm, dailyStartTime: e.target.value })} className="input-field" />
                </div>
                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Daily End Time</label>
                  <input type="time" required value={scheduleForm.dailyEndTime} onChange={(e) => setScheduleForm({ ...scheduleForm, dailyEndTime: e.target.value })} className="input-field" />
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' }}>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setScheduleModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary btn-sm" disabled={submitting}>
                  {submitting ? 'Saving...' : 'Save Batch Schedule'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* ── MODAL: GRADE TEST & EXTEND DAYS ─────────────────────────────── */}
      {gradeModal && createPortal(
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div className="ta-panel" style={{ width: 'min(500px, 100%)', position: 'relative' }}>
            <button type="button" onClick={() => setGradeModal(null)} style={{ position: 'absolute', top: '14px', right: '14px', border: 'none', background: 'transparent', cursor: 'pointer' }}>
              <HiOutlineXMark size={22} />
            </button>
            <h3 style={{ margin: '0 0 4px', fontWeight: 800 }}>
              {gradeModal.test.testType === 'FINAL_TEST' ? 'Grade Final Certification Test' : `Grade Week ${gradeModal.test.weekNumber} Test`}
            </h3>
            <p style={{ margin: '0 0 14px', fontSize: '0.83rem', color: '#475569' }}>
              {gradeModal.enrollment.workerProfile?.user?.fullName} · Attendance: <strong>{gradeModal.enrollment.metrics?.attendancePct}%</strong>
            </p>
            <form onSubmit={handleGradeSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }}>
                <div>
                  <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Practical (/50)</label>
                  <input type="number" min={0} max={50} required value={gradeForm.practicalMarks} onChange={(e) => setGradeForm({ ...gradeForm, practicalMarks: e.target.value })} className="input-field" />
                </div>
                <div>
                  <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Theory (/30)</label>
                  <input type="number" min={0} max={30} required value={gradeForm.theoryMarks} onChange={(e) => setGradeForm({ ...gradeForm, theoryMarks: e.target.value })} className="input-field" />
                </div>
                <div>
                  <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Discipline (/20)</label>
                  <input type="number" min={0} max={20} required value={gradeForm.disciplineMarks} onChange={(e) => setGradeForm({ ...gradeForm, disciplineMarks: e.target.value })} className="input-field" />
                </div>
              </div>
              <div style={{ fontSize: '0.86rem', fontWeight: 800, color: '#1e40af', background: '#eff6ff', padding: '8px 12px', borderRadius: '8px' }}>
                Total Marks: {Number(gradeForm.practicalMarks) + Number(gradeForm.theoryMarks) + Number(gradeForm.disciplineMarks)} / 100
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Result</label>
                  <select value={gradeForm.result} onChange={(e) => setGradeForm({ ...gradeForm, result: e.target.value })} className="input-field">
                    <option value="PASS">PASS</option>
                    <option value="NEEDS_EXTENSION">NEEDS EXTENSION</option>
                    <option value="FAIL">FAIL</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>
                    Add Extra Days (Remaining cap: {gradeModal.enrollment.metrics?.remainingExtensionDays}d)
                  </label>
                  <select value={gradeForm.extraDaysAdded} onChange={(e) => setGradeForm({ ...gradeForm, extraDaysAdded: Number(e.target.value) })} className="input-field">
                    <option value={0}>0 Days</option>
                    <option value={3}>+3 Days</option>
                    <option value={5}>+5 Days</option>
                    <option value={7}>+7 Days</option>
                  </select>
                </div>
              </div>
              <div>
                <label style={{ fontSize: '0.78rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Trainer Notes</label>
                <textarea rows={2} value={gradeForm.adminNotes} onChange={(e) => setGradeForm({ ...gradeForm, adminNotes: e.target.value })} className="input-field" />
              </div>
              {gradeModal.test.testType === 'FINAL_TEST' && gradeForm.result === 'FAIL' && (
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', color: '#991b1b', fontWeight: 700 }}>
                  <input type="checkbox" checked={gradeForm.closeAsFailed} onChange={(e) => setGradeForm({ ...gradeForm, closeAsFailed: e.target.checked })} />
                  Permanently close as FAILED_CLOSED
                </label>
              )}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setGradeModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary btn-sm" disabled={submitting}>Save Marks</button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* ── MODAL: PERMANENT DROPOUT ────────────────────────────────────── */}
      {dropoutModal && createPortal(
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div className="ta-panel" style={{ width: 'min(450px, 100%)', position: 'relative' }}>
            <h3 style={{ margin: '0 0 8px', fontWeight: 800, color: '#991b1b', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <HiOutlineExclamationTriangle size={22} /> Disable Training (Dropout)
            </h3>
            <p style={{ fontSize: '0.84rem', color: '#475569', margin: '0 0 12px' }}>
              Marking <strong>{dropoutModal.workerProfile?.user?.fullName}</strong> as <strong>DROPPED_OUT</strong> permanently disables this request.
            </p>
            <form onSubmit={handleDropoutSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <textarea required rows={3} value={dropoutReason} onChange={(e) => setDropoutReason(e.target.value)} placeholder="Reason for dropout..." className="input-field" />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setDropoutModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary btn-sm" style={{ background: '#dc2626', borderColor: '#dc2626' }} disabled={submitting}>
                  Permanently Disable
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

export default ManagerTraining;
