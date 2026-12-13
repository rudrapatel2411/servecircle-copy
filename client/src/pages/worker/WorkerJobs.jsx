import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import {
  HiOutlineMapPin,
  HiOutlineCalendarDays,
  HiOutlineClock,
  HiOutlineBriefcase,
  HiOutlineCheckCircle,
  HiOutlineKey,
  HiOutlineCamera,
  HiOutlineBanknotes,
  HiOutlinePhone,
  HiOutlineBolt,
  HiOutlineEye,
  HiOutlineUserGroup,
} from 'react-icons/hi2';
import WorkerAuthPrompt from './WorkerAuthPrompt';
import WorkerAccessGuard from './WorkerAccessGuard';
import { useWorkerAuth } from './useWorkerAuth';
import WorkerDutySwitch from '../../components/WorkerDutySwitch';
import WorkerJobRouteMap from '../../components/WorkerJobRouteMap';
import ServiceProofPhotoCapture from '../../components/ServiceProofPhotoCapture';
import SeniorJuniorCompanionPanel, {
  JuniorHistoryModal,
  SeniorJuniorReviewBox,
} from '../../components/SeniorJuniorCompanionPanel';
import {
  acknowledgeSupervisedJob,
  collectCodPayment,
  fetchSeniorMyJuniors,
  fetchWorkerJobsBundle,
  rateCustomer,
  respondToJobRequest,
  sendWorkerHeartbeat,
  submitJuniorMentorshipReview,
  submitQuoteRevision,
  updateWorkerJobStatus,
  updateWorkerWorkflowState,
  verifyWorkerOtp,
} from './workerApi';
import { subscribeRealtimeEvent } from '../../utils/realtimeClient';
import { fetchWorkerB2BJobs, updateWorkerB2BJobStatus } from '../../utils/b2bApi';
import { getSmartBrowserLocation } from '../../utils/geolocationHelper';
import { formatDate, formatInr } from './workerHelpers';
import { getWorkerCategory } from '../../utils/workerCategoryHelper';
import { getQuotationPresetsForJob } from '../../utils/quotationPresets';
import '../Dashboard.css';
import './WorkerPages.css';

const SPECIALIZED_JOB_SHORTCUTS = {
  'Travel & Commute': { path: '/worker/travel-commute', label: 'Travel Operations Cockpit', icon: '🚖', color: '#0d9488' },
  'Food Kitchen': { path: '/worker/food-kitchen', label: 'Culinary Operations Cockpit', icon: '🍳', color: '#ea580c' },
  'Pet Services': { path: '/worker/pet-services', label: 'Pet Operations Cockpit', icon: '🐾', color: '#db2777' },
  'Health & Wellness': { path: '/worker/health-wellness', label: 'Health Clinical Cockpit', icon: '🩺', color: '#0284c7' },
  'Society Management': { path: '/worker/society-management', label: 'Society Operations Cockpit', icon: '🏢', color: '#16a34a' },
  'Property & Society': { path: '/worker/society-management', label: 'Society Operations Cockpit', icon: '🏢', color: '#16a34a' },
  'Packers & Movers': { path: '/worker/relocation', label: 'Relocation Cockpit', icon: '🚚', color: '#2563eb' },
  'Events Hub': { path: '/worker/events', label: 'Event Production Cockpit', icon: '🎭', color: '#6366f1' },
};

const TABS = [
  { key: 'active', label: 'Active & Upcoming' },
  { key: 'requests', label: 'Incoming Requests' },
  { key: 'completed', label: 'Completed' },
  { key: 'myJuniors', label: 'My Juniors Team', seniorOnly: true },
  { key: 'supervised', label: 'Supervised Jobs' },
];

const ACTIVE_STATUSES = ['ACCEPTED', 'CONFIRMED', 'ASSIGNED', 'EN_ROUTE', 'ARRIVED', 'OTP_VERIFIED', 'IN_PROGRESS'];

const WorkerJobs = () => {
  const { t } = useTranslation();
  const {
    token,
    user,
    isAuthenticated,
    dutyStatus,
    dutyStatusUpdatedAt,
    workerStatus,
    workerAccess,
    updateDuty,
    signIn,
    authError,
    authLoading,
  } = useWorkerAuth();

  const workerCategory = getWorkerCategory(user);
  const specializedShortcut = SPECIALIZED_JOB_SHORTCUTS[workerCategory];

  const [searchParams] = useSearchParams();
  const isJuniorOnly = Boolean(workerAccess?.canAccessSupervisedJobs && !workerAccess?.canAccessIndependentJobs);
  const [activeTab, setActiveTab] = useState(() => {
    const qTab = searchParams.get('tab');
    if (qTab && TABS.some((tb) => tb.key === qTab)) return qTab;
    return isJuniorOnly ? 'supervised' : 'active';
  });

  useEffect(() => {
    const qTab = searchParams.get('tab');
    if (qTab && TABS.some((tb) => tb.key === qTab)) {
      setActiveTab(qTab);
    }
  }, [searchParams]);
  const [bundle, setBundle] = useState({ pendingRequests: [], jobs: [], supervisedJobs: [], supervisedProgress: null, presence: null });
  const [myJuniorsData, setMyJuniorsData] = useState({ loading: false, categories: [], juniors: [], filter: 'ALL', search: '' });
  const [viewJuniorId, setViewJuniorId] = useState(null);
  const [b2bAssignments, setB2bAssignments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [toast, setToast] = useState('');

  // Per-booking controls
  const [otpInputs, setOtpInputs] = useState({});
  const [quoteForms, setQuoteForms] = useState({});
  const [completionNotes, setCompletionNotes] = useState({});
  const [juniorReviews, setJuniorReviews] = useState({});
  const [customerRatings, setCustomerRatings] = useState({});
  const [liveWorkerCoords, setLiveWorkerCoords] = useState(null);
  const [gpsRefreshing, setGpsRefreshing] = useState(false);

  const defaultJuniorReviewDraft = {
    rating: 5,
    tags: ['Good Work Quality', 'Polite & Respectful Behaviour'],
    customNote: '',
    recommendation: 'APPROVE',
    extraJobsAdded: 5,
  };

  const loadJobsInFlightRef = useRef(null);
  const loadJobsQueuedRef = useRef(false);
  const debounceTimerRef = useRef(null);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 5000);
  };

  const loadMyJuniors = async () => {
    if (!token || isJuniorOnly) return;
    setMyJuniorsData((prev) => ({ ...prev, loading: true }));
    try {
      const res = await fetchSeniorMyJuniors(token);
      setMyJuniorsData((prev) => ({
        ...prev,
        loading: false,
        categories: res.categories || [],
        juniors: res.juniors || [],
      }));
    } catch {
      setMyJuniorsData((prev) => ({ ...prev, loading: false }));
    }
  };

  const loadJobs = async () => {
    if (!token) return;
    if (loadJobsInFlightRef.current) {
      loadJobsQueuedRef.current = true;
      return loadJobsInFlightRef.current;
    }
    const runner = (async () => {
      try {
        const [res, b2bRes] = await Promise.all([
          fetchWorkerJobsBundle(token),
          fetchWorkerB2BJobs().catch(() => ({ assignments: [] })),
        ]);
        setB2bAssignments(b2bRes?.assignments || []);
        setBundle({
          pendingRequests: res.pendingRequests || [],
          jobs: res.jobs || [],
          supervisedJobs: res.supervisedJobs || [],
          supervisedProgress: res.supervisedProgress || null,
          presence: res.presence || null,
        });
        if (
          res.presence?.latitude != null &&
          res.presence?.longitude != null &&
          res.presence?.locationPermissionState !== 'denied'
        ) {
          setLiveWorkerCoords((prev) =>
            prev?.ts && res.presence?.locationUpdatedAt && prev.ts > new Date(res.presence.locationUpdatedAt).getTime()
              ? prev
              : {
                latitude: Number(res.presence.latitude),
                longitude: Number(res.presence.longitude),
                accuracyMeters: res.presence.locationAccuracyM ?? null,
                ts: res.presence.locationUpdatedAt ? new Date(res.presence.locationUpdatedAt).getTime() : Date.now(),
              }
          );
        }
      } catch (err) {
        showToast(err.message || 'Could not load worker jobs');
      } finally {
        setLoading(false);
        loadJobsInFlightRef.current = null;
        if (loadJobsQueuedRef.current) {
          loadJobsQueuedRef.current = false;
          loadJobs();
        }
      }
    })();
    loadJobsInFlightRef.current = runner;
    return runner;
  };

  const refreshWorkerGps = async ({ silent = false } = {}) => {
    if (!token) return null;
    if (!silent) setGpsRefreshing(true);
    try {
      const loc = await getSmartBrowserLocation();
      const next = {
        latitude: loc.latitude,
        longitude: loc.longitude,
        accuracyMeters: loc.accuracyMeters,
        ts: Date.now(),
      };
      setLiveWorkerCoords(next);
      window.dispatchEvent(
        new CustomEvent('servecircle:worker-gps-updated', {
          detail: {
            permission: 'granted',
            lat: loc.latitude,
            lng: loc.longitude,
            accuracyM: loc.accuracyMeters,
            updatedAt: new Date(next.ts).toISOString(),
          },
        })
      );
      await sendWorkerHeartbeat(token, {
        latitude: loc.latitude,
        longitude: loc.longitude,
        accuracyMeters: loc.accuracyMeters,
        locationPermissionState: 'granted',
      }).catch(() => { });
      if (!silent) showToast('Live GPS location synced on map.');
      return next;
    } catch (err) {
      if (!silent) showToast(err?.message || 'Unable to detect browser GPS location.');
      return null;
    } finally {
      if (!silent) setGpsRefreshing(false);
    }
  };

  useEffect(() => {
    loadJobs();
    const refresh = () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = setTimeout(() => {
        loadJobs();
      }, 250);
    };
    const onGpsUpdate = (e) => {
      if (e.detail?.lat != null && e.detail?.lng != null) {
        setLiveWorkerCoords({
          latitude: Number(e.detail.lat),
          longitude: Number(e.detail.lng),
          accuracyMeters: e.detail.accuracyM ?? null,
          ts: Date.now(),
        });
      }
    };
    window.addEventListener('servecircle:worker-job-updated', refresh);
    window.addEventListener('servecircle:worker-gps-updated', onGpsUpdate);
    const unsubs = [
      'booking:fast_request',
      'booking:advance_request',
      'booking:emergency_assigned',
      'booking:junior_assigned',
      'booking:junior_acknowledged',
      'booking:request_removed',
      'booking:status_updated',
      'booking:quote_decided',
      'booking:payment_updated',
      'worker:promoted_senior',
      'worker:junior_review_hold',
    ].map((evt) => subscribeRealtimeEvent(evt, refresh));

    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      window.removeEventListener('servecircle:worker-job-updated', refresh);
      window.removeEventListener('servecircle:worker-gps-updated', onGpsUpdate);
      unsubs.forEach((u) => u());
    };
  }, [token]);

  useEffect(() => {
    if (token && !isJuniorOnly && workerAccess?.canAccessIndependentJobs) {
      loadMyJuniors();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, isJuniorOnly, workerAccess?.canAccessIndependentJobs]);

  const runAction = async (id, fn, msg) => {
    setBusyId(id);
    try {
      await fn();
      await loadJobs();
      if (msg) showToast(msg);
    } catch (err) {
      showToast(err.message || 'Operation failed');
    } finally {
      setBusyId('');
    }
  };

  const advanceTravelStage = async (jobId, stage, msg) => {
    setBusyId(jobId);
    try {
      let coords = liveWorkerCoords;
      try {
        const fresh = await getSmartBrowserLocation();
        coords = {
          latitude: fresh.latitude,
          longitude: fresh.longitude,
          accuracyMeters: fresh.accuracyMeters,
          ts: Date.now(),
        };
        setLiveWorkerCoords(coords);
      } catch {
        // Fallback to last known coords cleanly if browser GPS times out
      }
      const gpsPayload =
        coords && Number.isFinite(coords.latitude) && Number.isFinite(coords.longitude)
          ? {
            latitude: coords.latitude,
            longitude: coords.longitude,
            ...(typeof coords.accuracyMeters === 'number' ? { accuracyMeters: coords.accuracyMeters } : {}),
          }
          : {};
      await updateWorkerJobStatus(token, jobId, stage, gpsPayload);
      await loadJobs();
      if (msg) showToast(msg);
    } catch (err) {
      showToast(err.message || 'Operation failed');
    } finally {
      setBusyId('');
    }
  };

  const activeJobs = useMemo(
    () =>
      (bundle.jobs || []).filter(
        (j) => ACTIVE_STATUSES.includes(j.status) || (j.status === 'COMPLETED' && j.paymentStatus === 'CASH_PENDING')
      ),
    [bundle.jobs]
  );

  useEffect(() => {
    if (!token || activeJobs.length === 0) return;
    if (liveWorkerCoords?.latitude == null || liveWorkerCoords?.longitude == null) {
      refreshWorkerGps({ silent: true });
    }
  }, [token, activeJobs.length]);

  const completedJobs = useMemo(
    () => (bundle.jobs || []).filter((j) => ['COMPLETED', 'CLOSED'].includes(j.status)),
    [bundle.jobs]
  );

  if (!isAuthenticated) {
    return (
      <div className="page-content">
        <WorkerAuthPrompt
          onSignIn={signIn}
          loading={authLoading}
          error={authError}
          title={t('worker.signInJobs', 'Sign in to view your jobs')}
          subtitle={t('worker.signInJobsSub', 'Use your worker account to view job requests.')}
        />
      </div>
    );
  }

  return (
    <div className="page-content" style={{ paddingBottom: '80px' }}>
      {toast && (
        <div className="sc-toast success">
          <HiOutlineCheckCircle style={{ fontSize: '1.25rem' }} />
          <span>{toast}</span>
        </div>
      )}

      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px', flexWrap: 'wrap' }}>
        <div>
          <h1 className="page-title">{t('worker.jobRequests', 'Jobs & Dispatch Cockpit')}</h1>
          <p className="page-subtitle">
            Approved Categories: <strong>{(workerAccess?.approvedCategories || []).join(', ') || workerCategory}</strong>
            {bundle.presence?.isOccupied ? ' · Currently Occupied on Active FAST Job' : ''}
          </p>
        </div>
      </div>

      <WorkerDutySwitch
        token={token}
        currentStatus={dutyStatus}
        lastUpdated={dutyStatusUpdatedAt}
        isVerified={Boolean(user?.isApprovedWorker)}
        workerStatus={workerStatus}
        onStatusChange={updateDuty}
      />

      {bundle.presence?.cooldownUntil && new Date(bundle.presence.cooldownUntil) > new Date() && (
        <div
          className="glass"
          style={{
            padding: '14px 18px',
            borderRadius: '14px',
            marginBottom: '16px',
            background: '#fef2f2',
            border: '1px solid #fca5a5',
            color: '#991b1b',
            fontSize: '0.88rem',
            fontWeight: 600,
          }}
        >
          ⏳ <strong>Cancellation Cooldown Active</strong> until{' '}
          {new Date(bundle.presence.cooldownUntil).toLocaleTimeString('en-IN')} (Strikes:{' '}
          {bundle.presence.arrivedCancelStrikes || 0}). Cancelling at ARRIVED without OTP reduces matching priority.
        </div>
      )}

      {specializedShortcut && (
        <div
          className="glass"
          style={{
            padding: '16px 20px',
            borderRadius: '18px',
            marginBottom: '20px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
            flexWrap: 'wrap',
            borderLeft: `4px solid ${specializedShortcut.color}`,
          }}
        >
          <div>
            <strong>{specializedShortcut.icon} {specializedShortcut.label}</strong>
            <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: 'var(--ink2)' }}>
              Open your dedicated {workerCategory} console.
            </p>
          </div>
          <Link to={specializedShortcut.path} className="btn btn-primary btn-sm">
            Open Console
          </Link>
        </div>
      )}

      {b2bAssignments.length > 0 && (
        <div className="glass" style={{ padding: '18px 20px', borderRadius: '20px', marginBottom: '20px', borderLeft: '4px solid #2563eb' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
            <strong style={{ fontSize: '1rem', color: '#0f172a' }}>Assigned B2B Society & Enterprise Jobs ({b2bAssignments.length})</strong>
            <span className="badge badge-primary">Admin Dispatched</span>
          </div>
          <div className="sc-auto-grid-wide">
            {b2bAssignments.map((a) => {
              const wo = a.workOrder || {};
              return (
                <div key={a.id} style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '14px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                    <strong style={{ color: '#2563eb', fontSize: '0.8rem' }}>{wo.orderCode} · {a.roleLabel}</strong>
                    <span className={`badge ${a.status === 'COMPLETED' ? 'badge-success' : 'badge-warning'}`}>{a.status}</span>
                  </div>
                  <div style={{ fontWeight: 800, fontSize: '0.96rem', color: '#0f172a' }}>{wo.serviceName}</div>
                  <div style={{ fontSize: '0.82rem', color: '#475569', display: 'grid', gap: '3px' }}>
                    <div><strong>Org:</strong> {wo.orgNameSnapshot} ({wo.locationLabel})</div>
                    <div><HiOutlineMapPin style={{ verticalAlign: 'middle' }} /> {wo.fullSiteAddress}</div>
                    <div>
                      <HiOutlinePhone style={{ verticalAlign: 'middle', color: '#16a34a' }} /> POC: <strong>{wo.contactName}</strong> —{' '}
                      <a href={`tel:${wo.contactPhone}`} style={{ color: '#1d4ed8', fontWeight: 700 }}>{wo.contactPhone}</a>
                    </div>
                    <div><HiOutlineClock style={{ verticalAlign: 'middle' }} /> {wo.executionDate} · {wo.timeSlot}</div>
                    {wo.accessInstructions && <div><strong>Notes:</strong> {wo.accessInstructions}</div>}
                    <div><strong>Your Payout Share:</strong> <span className="sc-tnum" style={{ color: '#047857', fontWeight: 800 }}>{formatInr(a.payoutInr || 0)}</span></div>
                  </div>
                  {a.status !== 'COMPLETED' && a.status !== 'DECLINED' && (
                    <div className="sc-actions-wrap" style={{ marginTop: '6px' }}>
                      {a.status === 'ASSIGNED' && (
                        <>
                          <button type="button" className="btn btn-primary btn-sm" disabled={busyId === a.id} onClick={() => runAction(a.id, () => updateWorkerB2BJobStatus(a.id, { status: 'ACCEPTED' }), 'B2B job accepted!')}>
                            Accept Job
                          </button>
                          <button type="button" className="btn btn-outline btn-sm" disabled={busyId === a.id} onClick={() => runAction(a.id, () => updateWorkerB2BJobStatus(a.id, { status: 'DECLINED' }), 'Job declined.')}>
                            Decline
                          </button>
                        </>
                      )}
                      {a.status === 'ACCEPTED' && (
                        <button type="button" className="btn btn-primary btn-sm" disabled={busyId === a.id} onClick={() => runAction(a.id, () => updateWorkerB2BJobStatus(a.id, { status: 'EN_ROUTE' }), 'Marked En Route.')}>
                          Start Travel (En Route)
                        </button>
                      )}
                      {a.status === 'EN_ROUTE' && (
                        <button type="button" className="btn btn-primary btn-sm" disabled={busyId === a.id} onClick={() => runAction(a.id, () => updateWorkerB2BJobStatus(a.id, { status: 'ARRIVED' }), 'Marked Arrived at site.')}>
                          Arrived at Site
                        </button>
                      )}
                      {a.status === 'ARRIVED' && (
                        <button type="button" className="btn btn-primary btn-sm" disabled={busyId === a.id} onClick={() => runAction(a.id, () => updateWorkerB2BJobStatus(a.id, { status: 'IN_PROGRESS' }), 'Work started.')}>
                          Start Work
                        </button>
                      )}
                      {a.status === 'IN_PROGRESS' && (
                        <button type="button" className="btn btn-primary btn-sm" disabled={busyId === a.id} onClick={() => runAction(a.id, () => updateWorkerB2BJobStatus(a.id, { status: 'COMPLETED', completionNote: 'Completed cleanly on site.' }), 'B2B work order completed & invoiced!')}>
                          Complete Work Order
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="tabs-row" style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '20px' }}>
        {TABS.filter((tab) => !tab.seniorOnly || (!isJuniorOnly && workerAccess?.canAccessIndependentJobs)).map((tab) => {
          const count =
            tab.key === 'active'
              ? activeJobs.length
              : tab.key === 'requests'
                ? bundle.pendingRequests.length
                : tab.key === 'completed'
                  ? completedJobs.length
                  : tab.key === 'myJuniors'
                    ? myJuniorsData.juniors.length
                    : bundle.supervisedJobs.length;
          return (
            <button
              key={tab.key}
              type="button"
              className={`btn ${activeTab === tab.key ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => setActiveTab(tab.key)}
            >
              {tab.label} ({count})
            </button>
          );
        })}
      </div>

      {loading && <div className="glass" style={{ padding: '32px', textAlign: 'center' }}>Loading jobs...</div>}

      {/* TAB 1: Incoming Pending Requests */}
      {!loading && activeTab === 'requests' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(340px, 100%), 1fr))', gap: '16px' }}>
          {bundle.pendingRequests.length === 0 ? (
            <div className="glass" style={{ padding: '36px 20px', borderRadius: '20px', textAlign: 'center', gridColumn: '1 / -1' }}>
              <HiOutlineBriefcase size={34} style={{ color: 'var(--blue)', marginBottom: '8px' }} />
              <h3 style={{ margin: '0 0 6px' }}>No pending job requests right now</h3>
              <p style={{ margin: 0, color: 'var(--ink2)', fontSize: '0.88rem' }}>
                Go Online with fresh GPS to receive incoming FAST requests for your approved Senior skills.
              </p>
            </div>
          ) : (
            bundle.pendingRequests.map((req) => (
              <div key={req.requestId} className="glass" style={{ padding: '20px', borderRadius: '20px', border: '1.5px solid #2563eb' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <span className="pill s-info"><HiOutlineBolt /> {req.bookingMode}</span>
                  <strong style={{ color: '#047857' }}>Est. {formatInr(req.estimatedEarning || 0)}</strong>
                </div>
                <h3 style={{ margin: '0 0 4px' }}>{req.serviceName}</h3>
                <div style={{ fontSize: '0.8rem', color: 'var(--ink-3)', marginBottom: '10px' }}>
                  {req.bookingCode} · {req.requiredSkillName}
                </div>
                <div style={{ fontSize: '0.84rem', color: 'var(--ink2)', display: 'flex', flexDirection: 'column', gap: '4px', marginBottom: '14px' }}>
                  <span><HiOutlineMapPin /> {req.approxLocation} {req.distanceKm != null ? `(${req.distanceKm.toFixed(1)} km)` : ''}</span>
                  {req.scheduledStartAt && <span><HiOutlineCalendarDays /> {new Date(req.scheduledStartAt).toLocaleString('en-IN')}</span>}
                  <span><HiOutlineClock /> Expires: {new Date(req.expiresAt).toLocaleTimeString('en-IN')}</span>
                  <span>Work: {req.workDescription}</span>
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    style={{ flex: 1 }}
                    disabled={busyId === req.bookingId}
                    onClick={() =>
                      runAction(
                        req.bookingId,
                        () =>
                          req.bookingMode === 'ADVANCE'
                            ? respondToJobRequest(token, req.bookingId, 'advance', { decision: 'REJECT' })
                            : respondToJobRequest(token, req.bookingId, 'ignore'),
                        'Request dismissed.'
                      )
                    }
                  >
                    {req.bookingMode === 'ADVANCE' ? 'Decline' : 'Ignore'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ flex: 1.6 }}
                    disabled={busyId === req.bookingId || !workerAccess?.canAccessIndependentJobs}
                    onClick={() =>
                      runAction(
                        req.bookingId,
                        () =>
                          req.bookingMode === 'ADVANCE'
                            ? respondToJobRequest(token, req.bookingId, 'advance', { decision: 'ACCEPT' })
                            : respondToJobRequest(token, req.bookingId, 'accept'),
                        req.bookingMode === 'ADVANCE'
                          ? 'ADVANCE request accepted — awaiting customer demo payment.'
                          : 'FAST booking accepted and assigned to you!'
                      )
                    }
                  >
                    {workerAccess?.canAccessIndependentJobs ? 'Accept Job' : 'Senior Required'}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 2: Active Execution Cockpit */}
      {!loading && activeTab === 'active' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          {activeJobs.length === 0 ? (
            <div className="glass" style={{ padding: '40px 24px', borderRadius: '20px', textAlign: 'center' }}>
              <HiOutlineBriefcase size={36} style={{ color: 'var(--blue)', marginBottom: '10px' }} />
              <h3 style={{ margin: '0 0 6px' }}>No active jobs in progress</h3>
              <p style={{ margin: 0, color: 'var(--ink2)', fontSize: '0.9rem' }}>
                Accept an incoming request from popups, Incoming Requests tab, or Schedule (ADVANCE).
              </p>
            </div>
          ) : (
            activeJobs.map((job) => {
              const wf = job.service?.workflowConfig || {};
              const wfSteps = wf.steps || [];
              const completedSteps = Array.isArray(job.workflowState?.completedSteps) ? job.workflowState.completedSteps : [];
              const pendingQuote = (job.quotations || []).find((q) => q.status === 'PENDING');
              const quoteDraft = quoteForms[job.id] || { reason: '', label: '', category: 'PART', amount: '', items: [] };
              const presetParts = getQuotationPresetsForJob(job);
              const selectedItems = Array.isArray(quoteDraft.items) ? quoteDraft.items : [];
              const draftTotal =
                selectedItems.reduce((sum, it) => sum + (Number(it.amount) || 0), 0) +
                (quoteDraft.label && Number(quoteDraft.amount) > 0 ? Number(quoteDraft.amount) : 0);

              return (
                <div key={job.id} className="glass" style={{ padding: '22px', borderRadius: '22px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
                    <div>
                      <span style={{ fontSize: '0.78rem', fontWeight: 700, color: job.isEmergency ? '#b91c1c' : 'var(--blue)' }}>
                        {job.isEmergency ? '🚨 ADMIN EMERGENCY DISPATCH · ' : ''}
                        {job.bookingCode} · {job.bookingMode} · {job.category?.name}
                      </span>
                      <h3 style={{ margin: '4px 0 0' }}>{job.service?.name}</h3>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <span className="pill s-info">{job.status}</span>
                      <strong>Total: {formatInr(job.totalAmount)}</strong>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px', fontSize: '0.84rem', background: 'rgba(255,255,255,0.55)', padding: '12px', borderRadius: '14px' }}>
                    <div>
                      <strong>Customer Contact:</strong> {job.customer?.fullName}{' '}
                      {job.customer?.phone && (
                        <a
                          href={`tel:${job.customer.phone}`}
                          style={{ display: 'inline-block', marginTop: '2px', color: '#047857', fontWeight: 700, textDecoration: 'none' }}
                        >
                          <HiOutlinePhone style={{ verticalAlign: 'middle' }} /> {job.customer.phone}
                        </a>
                      )}
                    </div>
                    <div>
                      <strong>Full Address:</strong> {job.address}
                      {job.addressComponents?.houseNumber && (
                        <span style={{ display: 'block', fontSize: '0.78rem', color: 'var(--ink-2)' }}>
                          House/Flat: {job.addressComponents.houseNumber}
                          {job.addressComponents?.landmark ? ` · Landmark: ${job.addressComponents.landmark}` : ''}
                        </span>
                      )}
                    </div>
                    <div>
                      <strong>Issue &amp; Service Details:</strong> {job.problemDescription}
                      {job.serviceTier && (
                        <span style={{ display: 'block', fontSize: '0.78rem', color: 'var(--ink-2)', marginTop: '2px' }}>
                          Tier: <strong>{String(job.serviceTier).toUpperCase()}</strong>
                        </span>
                      )}
                      {job.serviceRequirements && Object.keys(job.serviceRequirements).length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '4px' }}>
                          {Object.entries(job.serviceRequirements)
                            .filter(([, v]) => v !== '' && v !== null && v !== undefined)
                            .map(([k, v]) => (
                              <span key={k} className="pill s-info" style={{ fontSize: '0.7rem', padding: '2px 8px' }}>
                                {k.replace(/([A-Z])/g, ' $1').replace(/_/g, ' ')}: {String(v)}
                              </span>
                            ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {['ACCEPTED', 'CONFIRMED', 'ASSIGNED', 'EN_ROUTE', 'ARRIVED', 'OTP_VERIFIED', 'IN_PROGRESS'].includes(job.status) && (
                    <WorkerJobRouteMap
                      customerLat={job.latitude}
                      customerLng={job.longitude}
                      workerLat={liveWorkerCoords?.latitude ?? bundle.presence?.latitude}
                      workerLng={liveWorkerCoords?.longitude ?? bundle.presence?.longitude}
                      fallbackDistanceKm={job.estimatedDistanceKm}
                      addressLabel={job.address}
                      jobStatus={job.status}
                      enRouteAt={job.enRouteAt}
                      onRefreshGps={() => refreshWorkerGps({ silent: false })}
                      gpsBusy={gpsRefreshing}
                    />
                  )}

                  {workerAccess?.canAccessIndependentJobs &&
                    ['ACCEPTED', 'CONFIRMED', 'ASSIGNED', 'EN_ROUTE', 'ARRIVED', 'OTP_VERIFIED', 'IN_PROGRESS'].includes(job.status) && (
                      <SeniorJuniorCompanionPanel
                        token={token}
                        job={job}
                        onUpdated={loadJobs}
                        onNotify={showToast}
                      />
                    )}

                  {/* Step 1: Travel / Arrival Actions */}
                  {['ACCEPTED', 'CONFIRMED', 'ASSIGNED'].includes(job.status) && (
                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={busyId === job.id}
                        onClick={() => advanceTravelStage(job.id, 'EN_ROUTE', 'Journey started (En Route).')}
                      >
                        Ready to Go — Start Journey
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={busyId === job.id}
                        onClick={() =>
                          advanceTravelStage(job.id, 'ARRIVED', 'Marked Arrived — OTP sent to customer.')
                        }
                      >
                        Mark Arrived
                      </button>
                    </div>
                  )}

                  {job.status === 'EN_ROUTE' && (
                    <div>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={busyId === job.id}
                        onClick={() =>
                          advanceTravelStage(job.id, 'ARRIVED', 'Marked Arrived — ask customer for Service OTP.')
                        }
                      >
                        Mark Arrived (Send Start OTP)
                      </button>
                    </div>
                  )}

                  {/* Step 2: Verify Customer OTP & Start Work */}
                  {job.status === 'ARRIVED' && (
                    <div style={{ padding: '14px', borderRadius: '14px', background: '#eff6ff', border: '1px solid #93c5fd', display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                      <HiOutlineKey style={{ fontSize: '1.2rem', color: '#1d4ed8' }} />
                      <input
                        className="input-field"
                        style={{ maxWidth: '180px' }}
                        placeholder="Enter 4-digit Start OTP"
                        value={otpInputs[job.id] || ''}
                        onChange={(e) => setOtpInputs((o) => ({ ...o, [job.id]: e.target.value }))}
                      />
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={busyId === job.id || !(otpInputs[job.id] || '').trim()}
                        onClick={() =>
                          runAction(
                            job.id,
                            () => verifyWorkerOtp(token, job.id, otpInputs[job.id], true),
                            'Start OTP verified & service started!'
                          )
                        }
                      >
                        Verify & Start Service
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        style={{ borderColor: '#dc2626', color: '#b91c1c' }}
                        disabled={busyId === job.id}
                        onClick={async () => {
                          if (
                            !window.confirm(
                              'Warning: Cancelling at ARRIVED without Service OTP records a strike, lowers your matching priority, and can trigger a temporary cooldown. Continue?'
                            )
                          ) {
                            return;
                          }
                          await runAction(
                            job.id,
                            async () => {
                              const res = await fetch(`/api/bookings/${encodeURIComponent(job.id)}/cancel`, {
                                method: 'POST',
                                headers: {
                                  'Content-Type': 'application/json',
                                  Authorization: `Bearer ${token}`,
                                },
                                body: JSON.stringify({ reason: 'Worker cancelled after arrival without OTP' }),
                              });
                              const data = await res.json();
                              if (!res.ok) throw new Error(data.error || 'Could not cancel booking');
                              return data;
                            },
                            'Booking cancelled. Post-arrival strike recorded.'
                          );
                        }}
                      >
                        Cancel (Strike Warning)
                      </button>
                    </div>
                  )}

                  {/* Step 3: Capture Optional/Required Before Photo & Start Service */}
                  {job.status === 'OTP_VERIFIED' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                      <ServiceProofPhotoCapture
                        token={token}
                        job={job}
                        busy={busyId === job.id}
                        allowBefore
                        allowAfter={false}
                        onNotify={showToast}
                        onUploaded={loadJobs}
                      />
                      <div>
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={busyId === job.id}
                          onClick={() =>
                            runAction(job.id, () => updateWorkerJobStatus(token, job.id, 'IN_PROGRESS', {}), 'Service execution started!')
                          }
                        >
                          Start Doorstep Service
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Step 4: Execution Checklist, Photos, Quotations & Complete */}
                  {job.status === 'IN_PROGRESS' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                      {wfSteps.length > 0 && (
                        <div style={{ padding: '14px', borderRadius: '14px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                          <strong style={{ fontSize: '0.86rem' }}>{wf.title || 'Execution Checklist'}</strong>
                          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '8px' }}>
                            {wfSteps.map((st) => {
                              const checked = completedSteps.includes(st.key);
                              return (
                                <label key={st.key} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', cursor: 'pointer' }}>
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => {
                                      const nextSteps = checked
                                        ? completedSteps.filter((x) => x !== st.key)
                                        : [...completedSteps, st.key];
                                      runAction(
                                        job.id,
                                        () => updateWorkerWorkflowState(token, job.id, { completedSteps: nextSteps }),
                                        `Updated checklist (${nextSteps.length}/${wfSteps.length}).`
                                      );
                                    }}
                                  />
                                  {st.label}
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Proof Photos (Before & After via Camera / Gallery) */}
                      <ServiceProofPhotoCapture
                        token={token}
                        job={job}
                        busy={busyId === job.id}
                        allowBefore
                        allowAfter
                        onNotify={showToast}
                        onUploaded={loadJobs}
                      />

                      {/* Extra Work Quotation Revision with Work-Related Part Options */}
                      <div style={{ padding: '14px', borderRadius: '14px', background: '#fefce8', border: '1px solid #fde047' }}>
                        <strong style={{ fontSize: '0.86rem' }}>Need Extra Parts / Work Approval?</strong>
                        {pendingQuote && (
                          <p style={{ margin: '6px 0', fontSize: '0.8rem', color: '#854d0e' }}>
                            Quote v{pendingQuote.version} (+₹{pendingQuote.extraAmount}) pending customer approval.
                          </p>
                        )}

                        <div style={{ marginTop: '8px' }}>
                          <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#854d0e', marginBottom: '6px' }}>
                            Suggested {job.service?.name || job.category?.name} Parts & Work Options (click to add/remove):
                          </div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                            {presetParts.map((preset) => {
                              const isAdded = selectedItems.some((it) => it.label === preset.label);
                              return (
                                <button
                                  key={preset.label}
                                  type="button"
                                  onClick={() => {
                                    const nextItems = isAdded
                                      ? selectedItems.filter((it) => it.label !== preset.label)
                                      : [...selectedItems, { label: preset.label, category: preset.category, amount: preset.amount }];
                                    const nextReason =
                                      quoteDraft.reason?.trim() ||
                                      preset.reason ||
                                      `Extra parts/work for ${job.service?.name || 'service'}`;
                                    setQuoteForms((q) => ({
                                      ...q,
                                      [job.id]: { ...quoteDraft, reason: nextReason, items: nextItems },
                                    }));
                                  }}
                                  style={{
                                    padding: '5px 10px',
                                    borderRadius: '999px',
                                    fontSize: '0.75rem',
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                    border: `1.5px solid ${isAdded ? '#1E40AF' : '#eab308'}`,
                                    background: isAdded ? '#1E40AF' : '#ffffff',
                                    color: isAdded ? '#ffffff' : '#713f12',
                                  }}
                                >
                                  {isAdded ? '✓ ' : '+ '}
                                  {preset.label} (₹{preset.amount})
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {selectedItems.length > 0 && (
                          <div style={{ marginTop: '10px', padding: '10px', borderRadius: '10px', background: '#ffffff', border: '1px solid #fde68a' }}>
                            <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                              Selected Parts / Work Items ({selectedItems.length})
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                              {selectedItems.map((it, idx) => (
                                <div key={`${it.label}-${idx}`} style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                                  <span style={{ flex: 1, minWidth: '150px', fontSize: '0.8rem', fontWeight: 600 }}>
                                    {it.label} <span style={{ color: '#64748b' }}>({it.category})</span>
                                  </span>
                                  <input
                                    type="number"
                                    min={1}
                                    className="input-field"
                                    style={{ maxWidth: '95px', padding: '4px 8px', fontSize: '0.8rem' }}
                                    value={it.amount}
                                    onChange={(e) => {
                                      const next = selectedItems.map((row, rIdx) =>
                                        rIdx === idx ? { ...row, amount: Math.max(0, Number(e.target.value) || 0) } : row
                                      );
                                      setQuoteForms((q) => ({ ...q, [job.id]: { ...quoteDraft, items: next } }));
                                    }}
                                  />
                                  <button
                                    type="button"
                                    className="btn btn-outline btn-sm"
                                    onClick={() => {
                                      const next = selectedItems.filter((_, rIdx) => rIdx !== idx);
                                      setQuoteForms((q) => ({ ...q, [job.id]: { ...quoteDraft, items: next } }));
                                    }}
                                  >
                                    Remove
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '10px' }}>
                          <input
                            className="input-field"
                            style={{ flex: 1.5, minWidth: '150px' }}
                            placeholder="Reason (auto-filled or custom)"
                            value={quoteDraft.reason}
                            onChange={(e) =>
                              setQuoteForms((q) => ({ ...q, [job.id]: { ...quoteDraft, reason: e.target.value } }))
                            }
                          />
                          <input
                            className="input-field"
                            style={{ flex: 1, minWidth: '130px' }}
                            placeholder="Custom item (optional)"
                            value={quoteDraft.label}
                            onChange={(e) =>
                              setQuoteForms((q) => ({ ...q, [job.id]: { ...quoteDraft, label: e.target.value } }))
                            }
                          />
                          <select
                            className="input-field"
                            style={{ maxWidth: '105px' }}
                            value={quoteDraft.category || 'PART'}
                            onChange={(e) =>
                              setQuoteForms((q) => ({ ...q, [job.id]: { ...quoteDraft, category: e.target.value } }))
                            }
                          >
                            <option value="PART">Part</option>
                            <option value="LABOUR">Labour</option>
                            <option value="OTHER">Other</option>
                          </select>
                          <input
                            type="number"
                            className="input-field"
                            style={{ maxWidth: '100px' }}
                            placeholder="₹ Amount"
                            value={quoteDraft.amount}
                            onChange={(e) =>
                              setQuoteForms((q) => ({ ...q, [job.id]: { ...quoteDraft, amount: e.target.value } }))
                            }
                          />
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={busyId === job.id || !quoteDraft.reason?.trim() || draftTotal <= 0}
                            onClick={() => {
                              const payloadItems = [
                                ...selectedItems.filter((it) => Number(it.amount) > 0),
                                ...(quoteDraft.label?.trim() && Number(quoteDraft.amount) > 0
                                  ? [{ label: quoteDraft.label.trim(), category: quoteDraft.category || 'PART', amount: Math.round(Number(quoteDraft.amount)) }]
                                  : []),
                              ];
                              runAction(
                                job.id,
                                async () => {
                                  await submitQuoteRevision(token, job.id, {
                                    reason: quoteDraft.reason.trim(),
                                    items: payloadItems,
                                  });
                                  setQuoteForms((q) => ({
                                    ...q,
                                    [job.id]: { reason: '', label: '', category: 'PART', amount: '', items: [] },
                                  }));
                                },
                                `Quotation (+₹${draftTotal}) sent to customer!`
                              );
                            }}
                          >
                            Send Quote {draftTotal > 0 ? `(₹${draftTotal})` : ''}
                          </button>
                        </div>
                      </div>

                      {/* Compulsory Junior Review when a Junior companion is paired */}
                      {job.supervisedJunior && (
                        <SeniorJuniorReviewBox
                          value={juniorReviews[job.id] || defaultJuniorReviewDraft}
                          onChange={(nextVal) =>
                            setJuniorReviews((prev) => ({ ...prev, [job.id]: nextVal }))
                          }
                          juniorName={job.supervisedJunior.user?.fullName || 'Junior Companion'}
                          currentCompleted={
                            job.supervisedJunior.approvedSkills?.find((s) => s.currentLevel === 'JUNIOR')?.supervisedJobsCompleted ??
                            job.supervisedJunior.approvedSkills?.[0]?.supervisedJobsCompleted ??
                            myJuniorsData.juniors.find((x) => x.workerProfileId === job.supervisedJunior.id)?.supervisedJobsCompleted ??
                            0
                          }
                          requiredCount={
                            Math.max(
                              20,
                              job.supervisedJunior.approvedSkills?.find((s) => s.currentLevel === 'JUNIOR')?.supervisedJobsRequired ??
                              job.supervisedJunior.approvedSkills?.[0]?.supervisedJobsRequired ??
                              myJuniorsData.juniors.find((x) => x.workerProfileId === job.supervisedJunior.id)?.supervisedJobsRequired ??
                              20
                            )
                          }
                          compact
                        />
                      )}

                      {/* Complete Job */}
                      {(() => {
                        const missingBefore = Boolean(
                          wf.requiresBeforePhoto && !(job.proofs || []).some((p) => p.stage === 'BEFORE_SERVICE')
                        );
                        const missingAfter = Boolean(
                          wf.requiresAfterPhoto && !(job.proofs || []).some((p) => p.stage === 'AFTER_SERVICE')
                        );
                        const missingPhotoNotice = missingBefore && missingAfter
                          ? 'Upload required Before & After service photos above before completing.'
                          : missingBefore
                            ? 'Upload required Before Service photo above before completing.'
                            : missingAfter
                              ? 'Upload required After Service photo above before completing.'
                              : '';
                        return (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            {missingPhotoNotice && (
                              <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#92400e', background: '#fffbeb', border: '1px solid #fde68a', padding: '8px 12px', borderRadius: '10px' }}>
                                📷 {missingPhotoNotice}
                              </div>
                            )}
                            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                              <input
                                className="input-field"
                                style={{ flex: 1, minWidth: '200px' }}
                                placeholder="Completion notes & test reading..."
                                value={completionNotes[job.id] || ''}
                                onChange={(e) => setCompletionNotes((n) => ({ ...n, [job.id]: e.target.value }))}
                              />
                              <button
                                type="button"
                                className="btn btn-primary"
                                disabled={busyId === job.id || Boolean(missingPhotoNotice)}
                                onClick={() => {
                                  const draftReview = job.supervisedJunior
                                    ? juniorReviews[job.id] || defaultJuniorReviewDraft
                                    : undefined;
                                  if (
                                    draftReview &&
                                    (!draftReview.tags || draftReview.tags.length === 0) &&
                                    !(draftReview.customNote || '').trim()
                                  ) {
                                    showToast('Select at least 1 review option or type a manual note for your Junior companion first.');
                                    return;
                                  }
                                  runAction(
                                    job.id,
                                    () =>
                                      updateWorkerJobStatus(token, job.id, 'COMPLETED', {
                                        completionNotes: completionNotes[job.id] || 'Completed as per checklist',
                                        ...(draftReview ? { juniorReview: draftReview } : {}),
                                      }),
                                    job.supervisedJunior
                                      ? 'Service completed & compulsory Junior review saved!'
                                      : 'Service marked COMPLETED! Occupancy released.'
                                  );
                                }}
                              >
                                {job.supervisedJunior
                                  ? 'Submit Junior Review & Complete Service'
                                  : 'Complete Service & Settle Payment'}
                              </button>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  {/* Step 5: Cash Demo Collection if selected by customer */}
                  {job.status === 'COMPLETED' && job.paymentStatus === 'CASH_PENDING' && (
                    <div style={{ padding: '14px', borderRadius: '14px', background: '#ecfdf5', border: '1px solid #86efac', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                      <div>
                        <strong style={{ color: '#047857' }}><HiOutlineBanknotes style={{ verticalAlign: 'middle' }} /> Collect Cash (Demo) ₹{job.totalAmount}</strong>
                        <p style={{ margin: '4px 0 0', fontSize: '0.8rem', color: '#065f46' }}>
                          Customer chose Cash Demo settlement. Click below after receiving cash on site to record in Earnings Ledger.
                        </p>
                      </div>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={busyId === job.id}
                        onClick={() =>
                          runAction(job.id, () => collectCodPayment(token, job.id), 'Cash collection confirmed & booking closed!')
                        }
                      >
                        Confirm Cash Collected
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 3: Completed History */}
      {!loading && activeTab === 'completed' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(320px, 100%), 1fr))', gap: '16px' }}>
          {completedJobs.length === 0 ? (
            <div className="glass" style={{ padding: '32px', borderRadius: '20px', textAlign: 'center', gridColumn: '1 / -1' }}>
              No completed jobs yet.
            </div>
          ) : (
            completedJobs.map((j) => {
              const jrReview = j.workflowState?.juniorReview || null;
              const needsCompulsoryJuniorReview = Boolean(
                j.supervisedJunior && (!jrReview || j.workflowState?.juniorReviewPending)
              );
              const jrRow = j.supervisedJunior
                ? myJuniorsData.juniors.find((x) => x.workerProfileId === j.supervisedJunior.id)
                : null;
              const jrCompletedDirect =
                j.supervisedJunior?.approvedSkills?.find((s) => s.currentLevel === 'JUNIOR')?.supervisedJobsCompleted ??
                j.supervisedJunior?.approvedSkills?.[0]?.supervisedJobsCompleted ??
                jrRow?.supervisedJobsCompleted ??
                0;
              const jrRequiredDirect = Math.max(
                20,
                j.supervisedJunior?.approvedSkills?.find((s) => s.currentLevel === 'JUNIOR')?.supervisedJobsRequired ??
                j.supervisedJunior?.approvedSkills?.[0]?.supervisedJobsRequired ??
                jrRow?.supervisedJobsRequired ??
                20
              );
              return (
                <div key={j.id} className="glass" style={{ padding: '18px', borderRadius: '18px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span className="pill s-ok">{j.status}</span>
                    <strong>{formatInr(j.totalAmount)}</strong>
                  </div>
                  <div>
                    <h4 style={{ margin: '0 0 4px' }}>{j.service?.name}</h4>
                    <div style={{ fontSize: '0.8rem', color: 'var(--ink-3)' }}>
                      {j.bookingCode} · Payment: {j.paymentStatus} · {formatDate(j.completedAt || j.createdAt)}
                    </div>
                  </div>

                  {j.supervisedJunior && (
                    <div style={{ fontSize: '0.8rem', background: '#f8fafc', padding: '8px 10px', borderRadius: '10px', border: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <span>
                        Junior Companion: <strong>{j.supervisedJunior.user?.fullName}</strong> ({j.supervisedJunior.workerCode})
                      </span>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        style={{ padding: '2px 8px', fontSize: '0.72rem' }}
                        onClick={() => setViewJuniorId(j.supervisedJunior.id)}
                      >
                        <HiOutlineEye style={{ marginRight: '3px' }} /> View
                      </button>
                    </div>
                  )}

                  {needsCompulsoryJuniorReview && (
                    <SeniorJuniorReviewBox
                      compact
                      value={juniorReviews[j.id] || defaultJuniorReviewDraft}
                      onChange={(nextVal) =>
                        setJuniorReviews((prev) => ({ ...prev, [j.id]: nextVal }))
                      }
                      juniorName={j.supervisedJunior.user?.fullName || 'Junior Worker'}
                      currentCompleted={jrCompletedDirect}
                      requiredCount={jrRequiredDirect}
                      busy={busyId === j.id}
                      submitLabel="Save Compulsory Junior Review"
                      onSubmit={(reviewPayload) => {
                        if (
                          (!reviewPayload.tags || reviewPayload.tags.length === 0) &&
                          !(reviewPayload.customNote || '').trim()
                        ) {
                          showToast('Select at least 1 review option or type feedback before saving.');
                          return;
                        }
                        runAction(
                          j.id,
                          async () => {
                            const res = await submitJuniorMentorshipReview(token, j.id, reviewPayload);
                            if (res?.promotedToSenior) {
                              showToast(`${j.supervisedJunior.user?.fullName} completed 20 services & is now SENIOR!`);
                            } else if (res?.heldExtension) {
                              showToast(`Hold recorded (+${reviewPayload.extraJobsAdded || 5} extra services).`);
                            }
                          },
                          'Compulsory Junior review saved!'
                        );
                      }}
                    />
                  )}

                  {jrReview && !needsCompulsoryJuniorReview && (
                    <div
                      style={{
                        fontSize: '0.78rem',
                        padding: '8px 10px',
                        borderRadius: '10px',
                        background: jrReview.recommendation === 'HOLD_EXTENSION' ? '#fef2f2' : '#f0fdf4',
                        border: jrReview.recommendation === 'HOLD_EXTENSION' ? '1px solid #fecaca' : '1px solid #bbf7d0',
                      }}
                    >
                      <strong>
                        Junior Review (#{jrReview.serviceNumberAtReview}): {jrReview.rating}/5 ★ ·{' '}
                        {jrReview.recommendation === 'HOLD_EXTENSION'
                          ? `Hold (+${jrReview.extraJobsAdded || 5} services)`
                          : 'Approved ✓'}
                      </strong>
                      {jrReview.customNote && (
                        <div style={{ marginTop: '3px', color: '#334155', fontStyle: 'italic' }}>
                          &ldquo;{jrReview.customNote}&rdquo;
                        </div>
                      )}
                    </div>
                  )}

                  {j.review?.workerToCustomerRating ? (
                    <div style={{ fontSize: '0.8rem', color: '#15803d', fontWeight: 700 }}>
                      Customer Rated: {j.review.workerToCustomerRating}/5 ★
                    </div>
                  ) : (
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                      <select
                        className="input-field"
                        style={{ maxWidth: '110px' }}
                        value={customerRatings[j.id]?.rating || 5}
                        onChange={(e) =>
                          setCustomerRatings((r) => ({ ...r, [j.id]: { ...r[j.id], rating: Number(e.target.value) } }))
                        }
                      >
                        {[5, 4, 3, 2, 1].map((n) => (
                          <option key={n} value={n}>{n} ★</option>
                        ))}
                      </select>
                      <input
                        className="input-field"
                        style={{ flex: 1, minWidth: '130px' }}
                        placeholder="Customer feedback..."
                        value={customerRatings[j.id]?.note || ''}
                        onChange={(e) =>
                          setCustomerRatings((r) => ({ ...r, [j.id]: { ...r[j.id], note: e.target.value } }))
                        }
                      />
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={busyId === j.id}
                        onClick={() =>
                          runAction(
                            j.id,
                            () =>
                              rateCustomer(
                                token,
                                j.id,
                                customerRatings[j.id]?.rating || 5,
                                customerRatings[j.id]?.note || ''
                              ),
                            'Customer experience rated!'
                          )
                        }
                      >
                        Rate Customer
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB: Senior's Category Juniors Team (20-Service Roster & History View) */}
      {!loading && activeTab === 'myJuniors' && !isJuniorOnly && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div className="glass" style={{ padding: '18px 20px', borderRadius: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <div>
              <h3 style={{ margin: '0 0 4px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <HiOutlineUserGroup style={{ color: '#2563eb' }} /> Junior Team Under Your Category ({myJuniorsData.juniors.length})
              </h3>
              <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--ink-2)' }}>
                Categories: <strong>{(myJuniorsData.categories || []).map((c) => c.name).join(', ') || workerCategory}</strong> · Click <strong>View</strong> on any Junior to see every service, Senior mentor, day/date/time, and reviews toward the 20-service Senior threshold.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                className="input-field"
                style={{ minWidth: '200px' }}
                placeholder="Search Junior name, code, skill..."
                value={myJuniorsData.search}
                onChange={(e) => setMyJuniorsData((prev) => ({ ...prev, search: e.target.value }))}
              />
              <button type="button" className="btn btn-outline btn-sm" onClick={loadMyJuniors}>
                Refresh Roster
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {[
              { key: 'ALL', label: `All Juniors (${myJuniorsData.juniors.length})` },
              {
                key: 'ONLINE_FREE',
                label: `On Duty · Free (${myJuniorsData.juniors.filter((j) => j.availabilityState === 'ONLINE_FREE').length})`,
              },
              {
                key: 'ONLINE_BUSY',
                label: `Busy with Senior (${myJuniorsData.juniors.filter((j) => j.availabilityState === 'ONLINE_BUSY').length})`,
              },
              {
                key: 'OFFLINE',
                label: `Off Duty (${myJuniorsData.juniors.filter((j) => j.availabilityState === 'OFFLINE').length})`,
              },
            ].map((f) => (
              <button
                key={f.key}
                type="button"
                className={`btn btn-sm ${myJuniorsData.filter === f.key ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => setMyJuniorsData((prev) => ({ ...prev, filter: f.key }))}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(320px, 100%), 1fr))', gap: '14px' }}>
            {myJuniorsData.juniors
              .filter((jr) => {
                if (myJuniorsData.filter !== 'ALL' && jr.availabilityState !== myJuniorsData.filter) return false;
                const q = myJuniorsData.search.trim().toLowerCase();
                if (!q) return true;
                return (
                  jr.fullName.toLowerCase().includes(q) ||
                  jr.workerCode.toLowerCase().includes(q) ||
                  (jr.primarySkillName || '').toLowerCase().includes(q) ||
                  (jr.city || '').toLowerCase().includes(q)
                );
              })
              .map((jr) => {
                const pct = Math.min(100, Math.round(((jr.supervisedJobsCompleted || 0) / (jr.supervisedJobsRequired || 20)) * 100));
                return (
                  <div key={jr.workerProfileId} className="glass" style={{ padding: '16px', borderRadius: '18px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                      <div>
                        <strong style={{ fontSize: '0.98rem', color: '#0f172a' }}>{jr.fullName}</strong>
                        <div style={{ fontSize: '0.78rem', color: '#475569' }}>
                          {jr.workerCode} · {jr.primarySkillName} · {jr.city || 'India'}
                        </div>
                      </div>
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
                            ? `Busy${jr.busyWithSeniorName ? ` · ${jr.busyWithSeniorName}` : ''}`
                            : 'Off Duty'}
                      </span>
                    </div>

                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem', fontWeight: 700, marginBottom: '4px' }}>
                        <span>20-Service Progression</span>
                        <span style={{ color: '#1d4ed8' }}>{jr.supervisedJobsCompleted} / {jr.supervisedJobsRequired || 20}</span>
                      </div>
                      <div style={{ height: '7px', borderRadius: '999px', background: '#e2e8f0', overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: `${pct}%`, background: pct >= 100 ? '#16a34a' : '#2563eb' }} />
                      </div>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.76rem', color: '#475569', flexWrap: 'wrap', gap: '6px' }}>
                      <span>History Logs: <strong>{jr.totalSupervisedHistoryCount || 0}</strong></span>
                      {jr.pendingReviewCount > 0 && (
                        <span style={{ color: '#b45309', fontWeight: 800 }}>⚠ {jr.pendingReviewCount} Pending Review</span>
                      )}
                      <span>{jr.yearsOfExperience || 0} yrs exp · {jr.ratingAvg ? `${jr.ratingAvg.toFixed(1)} ★` : 'New'}</span>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginTop: '2px' }}>
                      {jr.phone ? (
                        <a href={`tel:${jr.phone}`} className="btn btn-outline btn-sm">
                          <HiOutlinePhone /> {jr.phone}
                        </a>
                      ) : <span />}
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => setViewJuniorId(jr.workerProfileId)}
                      >
                        <HiOutlineEye style={{ marginRight: '4px' }} /> View Full History
                      </button>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* TAB 4: Supervised Jobs (Junior progression + Senior companion briefing) */}
      {!loading && activeTab === 'supervised' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {bundle.supervisedProgress && (
            <div className="glass" style={{ padding: '18px 20px', borderRadius: '20px', borderLeft: `4px solid ${bundle.supervisedProgress.isPromotedToSenior ? '#16a34a' : '#2563eb'}` }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '8px' }}>
                <div>
                  <strong style={{ fontSize: '1rem', color: '#0f172a' }}>
                    {bundle.supervisedProgress.isPromotedToSenior
                      ? '🎉 Promoted to SENIOR Worker! Independent Jobs Unlocked'
                      : '20-Service Supervised Mentorship Tracker (Junior ➔ Senior)'}
                  </strong>
                  <div style={{ fontSize: '0.8rem', color: 'var(--ink-2)', marginTop: '2px' }}>
                    Complete 20 supervised services alongside verified Senior Mentors and pass Senior reviews after each service to auto-convert into a Senior worker.
                  </div>
                </div>
                <span className={`pill ${bundle.supervisedProgress.isPromotedToSenior ? 's-ok' : 's-info'}`} style={{ fontSize: '0.84rem', fontWeight: 800 }}>
                  {bundle.supervisedProgress.completed} / {bundle.supervisedProgress.required || 20} Services
                </span>
              </div>
              <div style={{ height: '9px', borderRadius: '999px', background: '#e2e8f0', overflow: 'hidden', marginBottom: '8px' }}>
                <div
                  style={{
                    height: '100%',
                    width: `${Math.min(100, Math.round(((bundle.supervisedProgress.completed || 0) / (bundle.supervisedProgress.required || 20)) * 100))}%`,
                    background: bundle.supervisedProgress.isPromotedToSenior ? '#16a34a' : '#2563eb',
                  }}
                />
              </div>
              {bundle.supervisedProgress.mentorNotes && (
                <div style={{ fontSize: '0.78rem', color: '#334155', background: '#f8fafc', padding: '7px 10px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                  <strong>Latest Senior Mentor Note:</strong> {bundle.supervisedProgress.mentorNotes}
                </div>
              )}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(360px, 100%), 1fr))', gap: '16px' }}>
            {bundle.supervisedJobs.length === 0 ? (
              <div className="glass" style={{ padding: '32px', borderRadius: '20px', textAlign: 'center', gridColumn: '1 / -1' }}>
                <HiOutlineBriefcase size={34} style={{ color: 'var(--blue)', marginBottom: '8px' }} />
                <h3 style={{ margin: '0 0 6px' }}>No supervised field jobs assigned yet</h3>
                <p style={{ margin: 0, color: 'var(--ink2)', fontSize: '0.88rem' }}>
                  Keep your Duty switch <strong>ON DUTY</strong> so Senior workers in your category can directly send customer site addresses and service details to you.
                </p>
              </div>
            ) : (
              bundle.supervisedJobs.map((sj) => {
                const companion = sj.workflowState?.juniorCompanion || {};
                const jrReview = sj.workflowState?.juniorReview || null;
                const ackStatus = companion.juniorAckStatus || 'NOTIFIED';
                const isActiveStage = ['ACCEPTED', 'CONFIRMED', 'ASSIGNED', 'EN_ROUTE', 'ARRIVED', 'OTP_VERIFIED', 'IN_PROGRESS'].includes(sj.status);
                const isCompleted = ['COMPLETED', 'CLOSED'].includes(sj.status);
                return (
                  <div key={sj.id} className="glass" style={{ padding: '20px', borderRadius: '20px', border: isActiveStage ? '1.5px solid #2563eb' : '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <span className={`pill ${isCompleted ? 's-ok' : 's-info'}`}>{sj.status}</span>
                        <span className="pill" style={{ background: '#f1f5f9', color: '#334155' }}>{sj.bookingMode}</span>
                      </div>
                      <strong>{sj.bookingCode}</strong>
                    </div>

                    <div>
                      <h3 style={{ margin: '0 0 4px', fontSize: '1.08rem' }}>{sj.service?.name}</h3>
                      <div style={{ fontSize: '0.8rem', color: 'var(--ink-3)' }}>
                        {sj.category?.name} · Skill: <strong>{sj.requiredSkill?.name || sj.service?.name}</strong>
                      </div>
                    </div>

                    <div style={{ background: 'rgba(255,255,255,0.72)', padding: '12px', borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '0.84rem', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span>
                          Senior Mentor: <strong>{sj.assignedWorker?.user?.fullName || companion.seniorName || 'Assigned Senior'}</strong>
                          {sj.assignedWorker?.workerCode ? ` (${sj.assignedWorker.workerCode})` : ''}
                        </span>
                        {(sj.assignedWorker?.user?.phone || companion.seniorPhone) && (
                          <a
                            href={`tel:${sj.assignedWorker?.user?.phone || companion.seniorPhone}`}
                            style={{ color: '#047857', fontWeight: 700, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                          >
                            <HiOutlinePhone /> Call Senior ({sj.assignedWorker?.user?.phone || companion.seniorPhone})
                          </a>
                        )}
                      </div>
                      <div>
                        <HiOutlineMapPin style={{ verticalAlign: 'middle', color: '#2563eb' }} />{' '}
                        <strong>Direct Customer Address:</strong> {sj.directAddress || sj.address}
                        {sj.addressComponents?.landmark ? ` · Landmark: ${sj.addressComponents.landmark}` : ''}
                      </div>
                      {sj.customer?.fullName && (
                        <div>
                          <strong>Customer:</strong> {sj.customer.fullName}
                          {sj.customer?.phone ? ` (${sj.customer.phone})` : ''}
                        </div>
                      )}
                      <div>
                        <HiOutlineCalendarDays style={{ verticalAlign: 'middle', color: '#2563eb' }} />{' '}
                        <strong>Timing:</strong>{' '}
                        {sj.scheduledStartAt ? new Date(sj.scheduledStartAt).toLocaleString('en-IN') : 'Immediate Dispatch (FAST)'}
                      </div>
                      <div>
                        <strong>Work Scope:</strong> {sj.problemDescription || 'Customer service execution with Senior Mentor'}
                      </div>
                    </div>

                    {companion.mentorNote && (
                      <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '12px', padding: '12px', fontSize: '0.83rem', color: '#1e3a8a' }}>
                        <strong style={{ display: 'block', marginBottom: '4px', fontSize: '0.76rem', textTransform: 'uppercase' }}>
                          Senior Mentor Dispatch Instructions
                        </strong>
                        {companion.mentorNote}
                      </div>
                    )}

                    {isActiveStage && (
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                        <button
                          type="button"
                          className={`btn btn-sm ${ackStatus === 'ACKNOWLEDGED' ? 'btn-outline' : 'btn-primary'}`}
                          disabled={busyId === sj.id || ackStatus === 'ACKNOWLEDGED' || ackStatus === 'WITH_SENIOR'}
                          onClick={() =>
                            runAction(
                              sj.id,
                              () => acknowledgeSupervisedJob(token, sj.id, 'ACKNOWLEDGED'),
                              'Confirmed to Senior Mentor: Ready to Accompany!'
                            )
                          }
                        >
                          {ackStatus === 'ACKNOWLEDGED' || ackStatus === 'WITH_SENIOR'
                            ? 'Ready Confirmed ✓'
                            : 'Confirm & Ready to Accompany'}
                        </button>
                        <button
                          type="button"
                          className={`btn btn-sm ${ackStatus === 'WITH_SENIOR' ? 'btn-primary' : 'btn-outline'}`}
                          disabled={busyId === sj.id || ackStatus === 'WITH_SENIOR'}
                          onClick={() =>
                            runAction(
                              sj.id,
                              () => acknowledgeSupervisedJob(token, sj.id, 'WITH_SENIOR'),
                              'Senior notified: Joined on Site!'
                            )
                          }
                        >
                          {ackStatus === 'WITH_SENIOR' ? 'Joined Senior on Site ✓' : 'Mark Joined with Senior'}
                        </button>
                      </div>
                    )}

                    {isCompleted && jrReview && (
                      <div
                        style={{
                          fontSize: '0.8rem',
                          padding: '10px 12px',
                          borderRadius: '12px',
                          background: jrReview.recommendation === 'HOLD_EXTENSION' ? '#fef2f2' : '#dcfce7',
                          border: jrReview.recommendation === 'HOLD_EXTENSION' ? '1px solid #fecaca' : '1px solid #86efac',
                          color: jrReview.recommendation === 'HOLD_EXTENSION' ? '#991b1b' : '#15803d',
                        }}
                      >
                        <strong>
                          {jrReview.recommendation === 'HOLD_EXTENSION'
                            ? `⚠ Hold (+${jrReview.extraJobsAdded || 5} Extra Services Needed) · Rating: ${jrReview.rating}/5 ★`
                            : `✓ Approved (#${jrReview.serviceNumberAtReview}) · Senior Rating: ${jrReview.rating}/5 ★`}
                        </strong>
                        {Array.isArray(jrReview.tags) && jrReview.tags.length > 0 && (
                          <div style={{ marginTop: '4px', fontSize: '0.76rem' }}>
                            Feedback Tags: {jrReview.tags.join(', ')}
                          </div>
                        )}
                        {jrReview.customNote && (
                          <div style={{ marginTop: '4px', fontSize: '0.78rem', fontStyle: 'italic' }}>
                            &ldquo;{jrReview.customNote}&rdquo;
                          </div>
                        )}
                      </div>
                    )}

                    {isCompleted && !jrReview && (
                      <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#b45309', background: '#fef3c7', padding: '8px 12px', borderRadius: '10px' }}>
                        ⏳ Completed with Senior Mentor — Waiting for Senior&apos;s compulsory review.
                      </div>
                    )}
                  </div>
                );
              })
            )}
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
};

export default function GuardedWorkerJobs() {
  return (
    <WorkerAccessGuard capability="canAccessJobRequests" title="Job Requests Locked">
      <WorkerJobs />
    </WorkerAccessGuard>
  );
}
