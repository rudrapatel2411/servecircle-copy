import { Fragment, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  HiOutlineMagnifyingGlass,
  HiOutlineFunnel,
  HiOutlineEye,
  HiOutlineCog6Tooth,
  HiOutlineCreditCard,
  HiOutlineBolt,
  HiOutlineShieldCheck,
} from 'react-icons/hi2';
import {
  cancelCustomerBooking,
  dispatchWorkerToBooking,
  fetchAdminBookingDetail,
  fetchAdminBookings,
  fetchAdminCatalogConfig,
  fetchAdminConfigs,
  fetchAdminPayments,
  fetchAdminReviews,
  moderateAdminReview,
  pairJuniorToBooking,
  refundDemoPayment,
  updateAdminConfig,
  updateAdminServiceConfig,
  upsertAdminPlanEntitlement,
} from '../../utils/bookingApi';
import { playAlertSound, subscribeRealtimeEvent, triggerAlertVibration } from '../../utils/realtimeClient';
import LocationMapPicker from '../../components/LocationMapPicker';
import Pagination from '../../components/Pagination';
import { SkeletonList, SkeletonTable } from '../../components/ui';
import '../Dashboard.css';
import './AdminPages.css';

const AdminBookings = () => {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const focusBookingId = searchParams.get('bookingId');
  const [activeSection, setActiveSection] = useState('bookings'); // bookings | catalog | configs | payments
  const [toast, setToast] = useState('');

  // Tab 1: Bookings & Matching Diagnostics
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [modeFilter, setModeFilter] = useState('ALL');
  const [emergencyOnly, setEmergencyOnly] = useState(false);
  const [showAllWorkersInDetail, setShowAllWorkersInDetail] = useState(false);
  const [dispatchingWorkerId, setDispatchingWorkerId] = useState('');
  const [search, setSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [bookings, setBookings] = useState([]);
  const [expandedId, setExpandedId] = useState(null);
  const [detailBundle, setDetailBundle] = useState(null);
  const [juniorSelection, setJuniorSelection] = useState('');
  const [loadingBookings, setLoadingBookings] = useState(true);

  // Tab 2: Service & Subscription Entitlements
  const [catalogCfg, setCatalogCfg] = useState({ plans: [], services: [] });
  const [svcSearch, setSvcSearch] = useState('');
  const [loadingCatalog, setLoadingCatalog] = useState(false);

  // Tab 3: PlatformConfig JSON
  const [configs, setConfigs] = useState([]);
  const [configDrafts, setConfigDrafts] = useState({});

  // Tab 4: Demo Payments & Review Moderation
  const [payments, setPayments] = useState([]);
  const [reviews, setReviews] = useState([]);

  const showNotice = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 4500);
  };

  const loadBookings = () => {
    setLoadingBookings(true);
    fetchAdminBookings({
      status: statusFilter,
      bookingMode: modeFilter,
      isEmergency: emergencyOnly,
      search: search.trim() || undefined,
    })
      .then((list) => {
        setBookings(list);
        const targetId = focusBookingId || list.find((item) => item.isEmergency && item.status === 'SEARCHING')?.id;
        if (targetId && !expandedId) {
          openAndInspectBooking(targetId);
        }
      })
      .catch(() => setBookings([]))
      .finally(() => setLoadingBookings(false));
  };

  useEffect(() => {
    loadBookings();
  }, [statusFilter, modeFilter, emergencyOnly, focusBookingId]);

  useEffect(() => {
    const u1 = subscribeRealtimeEvent('booking:status_updated', () => {
      if (activeSection === 'bookings') loadBookings();
    });
    const u2 = subscribeRealtimeEvent('booking:emergency_request', (p) => {
      playAlertSound('URGENT');
      triggerAlertVibration('URGENT');
      showNotice(`🚨 NEW EMERGENCY REQUEST: ${p?.emergencyScenario || p?.serviceName || p?.bookingCode || ''}`);
      loadBookings();
      if (p?.bookingId) {
        openAndInspectBooking(p.bookingId);
      }
    });
    return () => {
      u1();
      u2();
    };
  }, [activeSection]);

  const openAndInspectBooking = async (bookingId) => {
    setExpandedId(bookingId);
    setDetailBundle(null);
    setShowAllWorkersInDetail(false);
    try {
      const detail = await fetchAdminBookingDetail(bookingId);
      setDetailBundle(detail);
    } catch (err) {
      showNotice(err.message || 'Could not load booking diagnostics');
    }
  };

  const handleDispatchWorker = async (bookingId, worker, forceAssign = false) => {
    setDispatchingWorkerId(worker.workerProfileId);
    try {
      await dispatchWorkerToBooking(bookingId, {
        workerProfileId: worker.workerProfileId,
        forceAssign,
        adminNote: `Direct dispatch by Admin (${worker.fullName})`,
      });
      showNotice(`Dispatched ${worker.fullName} (${worker.workerCode}) directly to customer!`);
      await loadBookings();
      setDetailBundle(await fetchAdminBookingDetail(bookingId));
    } catch (err) {
      showNotice(err.message || 'Failed to dispatch worker');
    } finally {
      setDispatchingWorkerId('');
    }
  };

  const handleExpandBooking = async (bookingId) => {
    if (expandedId === bookingId) {
      setExpandedId(null);
      setDetailBundle(null);
      return;
    }
    setExpandedId(bookingId);
    setDetailBundle(null);
    try {
      const detail = await fetchAdminBookingDetail(bookingId);
      setDetailBundle(detail);
    } catch (err) {
      showNotice(err.message || 'Could not load booking diagnostics');
    }
  };

  const handleLoadCatalogConfig = () => {
    setLoadingCatalog(true);
    fetchAdminCatalogConfig()
      .then((res) => setCatalogCfg({ plans: res.plans || [], services: res.services || [] }))
      .catch(() => {})
      .finally(() => setLoadingCatalog(false));
  };

  const handleLoadConfigs = () => {
    fetchAdminConfigs()
      .then((list) => {
        setConfigs(list);
        const drafts = {};
        for (const c of list) {
          drafts[c.key] = JSON.stringify(c.value, null, 2);
        }
        setConfigDrafts(drafts);
      })
      .catch(() => {});
  };

  const handleLoadPaymentsReviews = () => {
    fetchAdminPayments().then(setPayments).catch(() => {});
    fetchAdminReviews().then(setReviews).catch(() => {});
  };

  useEffect(() => {
    if (activeSection === 'catalog') handleLoadCatalogConfig();
    if (activeSection === 'configs') handleLoadConfigs();
    if (activeSection === 'payments') handleLoadPaymentsReviews();
  }, [activeSection]);

  const filteredBookings = bookings.filter((b) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      String(b.bookingCode || '').toLowerCase().includes(q) ||
      String(b.service?.name || '').toLowerCase().includes(q) ||
      String(b.customer?.fullName || '').toLowerCase().includes(q)
    );
  });

  const filteredServices = (catalogCfg.services || []).filter((s) => {
    if (!svcSearch.trim()) return true;
    const q = svcSearch.trim().toLowerCase();
    return s.name.toLowerCase().includes(q) || s.slug.toLowerCase().includes(q) || s.category?.name?.toLowerCase().includes(q);
  });

  return (
    <div className="page-content" style={{ paddingBottom: '80px' }}>
      {toast && (
        <div className="sc-toast success">
          <span>{toast}</span>
        </div>
      )}

      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 className="page-title">{t('admin.bookings', 'Booking Engine & Plan Config Hub')}</h1>
          <p className="page-subtitle">
            Inspect live matching radius stages, per-worker eligibility diagnostics, service/plan entitlements, and demo settlements.
          </p>
        </div>
      </div>

      {/* Top Navigation Tabs */}
      <div className="tabs-bar" style={{ flexWrap: 'wrap' }}>
        <button className={`tab-btn ${activeSection === 'bookings' ? 'active' : ''}`} onClick={() => setActiveSection('bookings')}>
          <HiOutlineBolt /> Bookings & Matching Diagnostics
        </button>
        <button className={`tab-btn ${activeSection === 'catalog' ? 'active' : ''}`} onClick={() => setActiveSection('catalog')}>
          <HiOutlineShieldCheck /> Service & Plan Entitlements
        </button>
        <button className={`tab-btn ${activeSection === 'configs' ? 'active' : ''}`} onClick={() => setActiveSection('configs')}>
          <HiOutlineCog6Tooth /> Matching & Commercial Rules
        </button>
        <button className={`tab-btn ${activeSection === 'payments' ? 'active' : ''}`} onClick={() => setActiveSection('payments')}>
          <HiOutlineCreditCard /> Payments & Review Moderation
        </button>
      </div>

      {/* SECTION 1: Bookings & Matching Diagnostics */}
      {activeSection === 'bookings' && (
        <>
          {bookings.some((b) => b.isEmergency && b.status === 'SEARCHING') && (
            <div
              className="card"
              style={{
                padding: '16px 20px',
                marginBottom: '16px',
                background: '#fef2f2',
                border: '1.5px solid #fca5a5',
                borderRadius: '16px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '10px' }}>
                <strong style={{ color: '#991b1b', fontSize: '0.96rem' }}>
                  🚨 Live Emergency Dispatch Queue ({bookings.filter((b) => b.isEmergency && b.status === 'SEARCHING').length} awaiting worker)
                </strong>
                <span style={{ fontSize: '0.78rem', color: '#7f1d1d' }}>
                  Select a request below to inspect live nearby workers & dispatch directly
                </span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '10px' }}>
                {bookings
                  .filter((b) => b.isEmergency && b.status === 'SEARCHING')
                  .map((eb) => (
                    <div
                      key={eb.id}
                      style={{
                        background: '#ffffff',
                        border: '1px solid #fecaca',
                        borderRadius: '12px',
                        padding: '12px 14px',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '10px',
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 800, color: '#b91c1c', fontSize: '0.84rem' }}>
                          {eb.bookingCode} · {eb.emergencyScenario || eb.service?.name}
                        </div>
                        <div style={{ fontSize: '0.78rem', color: '#334155', marginTop: '2px' }}>
                          <strong>{eb.customer?.fullName}</strong> {eb.customer?.phone ? `· ${eb.customer.phone}` : ''}
                        </div>
                        <div style={{ fontSize: '0.74rem', color: '#64748b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {eb.address}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        style={{ background: '#dc2626', borderColor: '#dc2626', whiteSpace: 'nowrap' }}
                        onClick={() => openAndInspectBooking(eb.id)}
                      >
                        Dispatch Worker
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          )}

          <div className="admin-toolbar" style={{ flexWrap: 'wrap' }}>
            <div className="search-input-wrap">
              <HiOutlineMagnifyingGlass className="search-icon" />
              <input
                type="text"
                className="search-input"
                placeholder="Search by booking code, service, customer..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setCurrentPage(1);
                }}
              />
            </div>
            <div className="filter-group">
              <HiOutlineFunnel />
              <button
                type="button"
                className={`btn btn-sm ${emergencyOnly ? 'btn-primary' : 'btn-outline'}`}
                style={emergencyOnly ? { background: '#dc2626', borderColor: '#dc2626' } : { color: '#b91c1c', borderColor: '#fca5a5' }}
                onClick={() => {
                  setEmergencyOnly((v) => !v);
                  setCurrentPage(1);
                }}
              >
                🚨 Emergency Only
              </button>
              <select className="filter-select" value={modeFilter} onChange={(e) => setModeFilter(e.target.value)}>
                <option value="ALL">All Modes</option>
                <option value="FAST">FAST</option>
                <option value="ADVANCE">ADVANCE</option>
              </select>
              <select className="filter-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="ALL">All Statuses</option>
                {['SEARCHING', 'NO_WORKER_FOUND', 'PENDING_WORKER_ACCEPTANCE', 'AWAITING_PAYMENT', 'CONFIRMED', 'ACCEPTED', 'EN_ROUTE', 'ARRIVED', 'OTP_VERIFIED', 'IN_PROGRESS', 'COMPLETED', 'CLOSED', 'CANCELLED'].map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
              <button type="button" className="btn btn-outline btn-sm" onClick={loadBookings}>
                Refresh
              </button>
            </div>
          </div>

          <div className="admin-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Mode / Plan</th>
                  <th>Service</th>
                  <th>Customer</th>
                  <th>Assigned Worker</th>
                  <th>Total</th>
                  <th>Status</th>
                  <th>Payment</th>
                  <th>Inspect</th>
                </tr>
              </thead>
              <tbody>
                {!loadingBookings &&
                  filteredBookings.slice((currentPage - 1) * pageSize, currentPage * pageSize).map((b) => (
                    <Fragment key={b.id}>
                      <tr className={expandedId === b.id ? 'row-expanded' : ''} style={b.isEmergency ? { background: '#fff5f5' } : undefined}>
                        <td>
                          <strong>{b.bookingCode}</strong>
                          {b.isEmergency && (
                            <div style={{ fontSize: '0.68rem', fontWeight: 800, color: '#dc2626' }}>
                              🚨 EMERGENCY
                            </div>
                          )}
                        </td>
                        <td>
                          {b.bookingMode}
                          <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                            {b.subscriptionSnapshot?.planCode || 'FREE'}
                            {b.subscriptionSnapshot?.ultraFastUnlocked ? ' (Ultra FAST)' : ''}
                          </div>
                        </td>
                        <td>
                          <div>{b.service?.name}</div>
                          <small style={{ color: '#64748b' }}>{b.category?.name}</small>
                        </td>
                        <td>{b.customer?.fullName}</td>
                        <td>{b.assignedWorker?.user?.fullName || '—'}</td>
                        <td><strong>₹{b.totalAmount}</strong></td>
                        <td><span className="badge badge-primary">{b.status}</span></td>
                        <td><span className="badge badge-warning">{b.paymentStatus}</span></td>
                        <td>
                          <button type="button" className="btn-icon-sm" onClick={() => handleExpandBooking(b.id)}>
                            <HiOutlineEye />
                          </button>
                        </td>
                      </tr>
                      {expandedId === b.id && (
                        <tr className="detail-row">
                          <td colSpan={9} style={{ background: '#f8fafc', padding: '14px' }}>
                            <div className="sc-detail-expansion" style={{ position: 'sticky', left: 0, width: 'min(100%, calc(100vw - 44px))' }}>
                              {!detailBundle ? (
                                <SkeletonList rows={3} />
                              ) : (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', fontSize: '0.84rem' }}>
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
                                  <div>
                                    <strong>Customer:</strong> {detailBundle.booking.customer?.fullName}{' '}
                                    {detailBundle.booking.customer?.phone && (
                                      <a href={`tel:${detailBundle.booking.customer.phone}`} style={{ color: '#1d4ed8', fontWeight: 700, marginLeft: '6px' }}>
                                        📞 {detailBundle.booking.customer.phone}
                                      </a>
                                    )}
                                  </div>
                                  <div><strong>Address:</strong> {detailBundle.booking.address}</div>
                                  <div><strong>Problem:</strong> {detailBundle.booking.problemDescription}</div>
                                  <div><strong>Required Skill:</strong> {detailBundle.booking.requiredSkill?.name || 'Service Skill'}</div>
                                  {detailBundle.booking.matchingSession && (
                                    <div>
                                      <strong>Matching Radar:</strong> {detailBundle.booking.matchingSession.status} · Stage{' '}
                                      {detailBundle.booking.matchingSession.currentStage} ({detailBundle.booking.matchingSession.currentRadiusKm} km)
                                    </div>
                                  )}
                                  {detailBundle.booking.supervisedJunior && (
                                    <div>
                                      <strong>Paired Junior:</strong> {detailBundle.booking.supervisedJunior.user?.fullName} ({detailBundle.booking.supervisedJunior.workerCode})
                                      {detailBundle.booking.workflowState?.juniorReview ? (
                                        <span style={{ display: 'block', fontSize: '0.76rem', color: detailBundle.booking.workflowState.juniorReview.recommendation === 'HOLD_EXTENSION' ? '#b91c1c' : '#15803d', fontWeight: 700 }}>
                                          Review: {detailBundle.booking.workflowState.juniorReview.rating}/5 ★ ·{' '}
                                          {detailBundle.booking.workflowState.juniorReview.recommendation === 'HOLD_EXTENSION'
                                            ? `Hold (+${detailBundle.booking.workflowState.juniorReview.extraJobsAdded || 5} Extra)`
                                            : 'Approved'}
                                          {detailBundle.booking.workflowState.juniorReview.customNote
                                            ? ` — "${detailBundle.booking.workflowState.juniorReview.customNote}"`
                                            : ''}
                                        </span>
                                      ) : detailBundle.booking.status === 'COMPLETED' ? (
                                        <span style={{ display: 'block', fontSize: '0.76rem', color: '#b45309', fontWeight: 700 }}>
                                          ⏳ Compulsory Senior Review Pending
                                        </span>
                                      ) : null}
                                    </div>
                                  )}
                                </div>

                                {Array.isArray(detailBundle.booking.proofs) && detailBundle.booking.proofs.length > 0 && (
                                  <div style={{ marginTop: '0.85rem', padding: '0.85rem', borderRadius: '10px', border: '1px solid #e2e8f0', background: '#f8fafc' }}>
                                    <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#0f172a', marginBottom: '0.6rem' }}>
                                      Before &amp; After Proof Photos ({detailBundle.booking.proofs.length})
                                    </div>
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: '0.6rem' }}>
                                      {detailBundle.booking.proofs.map((proof) => (
                                        <a
                                          key={proof.id}
                                          href={proof.imageUrl}
                                          target="_blank"
                                          rel="noreferrer"
                                          style={{ display: 'block', borderRadius: '8px', overflow: 'hidden', border: '1px solid #cbd5e1', background: '#fff', textDecoration: 'none' }}
                                        >
                                          <img
                                            src={proof.imageUrl}
                                            alt={proof.stage || 'Service proof'}
                                            style={{ width: '100%', height: '84px', objectFit: 'cover', display: 'block' }}
                                          />
                                          <div style={{ padding: '0.35rem 0.45rem' }}>
                                            <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#1e293b' }}>
                                              {proof.stage}
                                            </div>
                                            {proof.caption && (
                                              <div style={{ fontSize: '0.66rem', color: '#64748b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                {proof.caption}
                                              </div>
                                            )}
                                          </div>
                                        </a>
                                      ))}
                                    </div>
                                  </div>
                                )}

                                {typeof detailBundle.booking.latitude === 'number' && typeof detailBundle.booking.longitude === 'number' && (
                                  <div>
                                    <LocationMapPicker
                                      latitude={detailBundle.booking.latitude}
                                      longitude={detailBundle.booking.longitude}
                                      workerLocation={
                                        detailBundle.booking.assignedWorker?.latitude != null
                                          ? {
                                              latitude: detailBundle.booking.assignedWorker.latitude,
                                              longitude: detailBundle.booking.assignedWorker.longitude,
                                            }
                                          : null
                                      }
                                      height="180px"
                                      interactive={false}
                                      showRouteLine={Boolean(detailBundle.booking.assignedWorker?.latitude != null)}
                                      customerLabel="Customer Location"
                                      workerLabel={detailBundle.booking.assignedWorker?.user?.fullName || 'Assigned Worker'}
                                    />
                                  </div>
                                )}

                                {/* Worker Requests Sent */}
                                <div>
                                  <strong>Dispatched Worker Requests ({detailBundle.booking.workerRequests?.length || 0}):</strong>
                                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '6px' }}>
                                    {(detailBundle.booking.workerRequests || []).map((wr) => (
                                      <div key={wr.id} style={{ padding: '6px 10px', borderRadius: '8px', background: '#fff', border: '1px solid #e2e8f0' }}>
                                        <strong>{wr.workerProfile?.user?.fullName}</strong> ({wr.workerProfile?.workerCode}) —{' '}
                                        <span style={{ fontWeight: 700 }}>{wr.status}</span> · Stage {wr.stageNumber}{' '}
                                        {wr.distanceKm != null ? `(${wr.distanceKm.toFixed(1)} km)` : ''}
                                      </div>
                                    ))}
                                  </div>
                                </div>

                                {/* Live Related Workers — Direct Dispatch Roster */}
                                <div>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '6px' }}>
                                    <strong>
                                      {detailBundle.booking.isEmergency
                                        ? '🚨 Live Related Workers — Direct Emergency Dispatch:'
                                        : 'Live Related Workers & Eligibility Diagnostics:'}
                                    </strong>
                                    <button
                                      type="button"
                                      className="btn btn-outline btn-sm"
                                      onClick={() => setShowAllWorkersInDetail((v) => !v)}
                                    >
                                      {showAllWorkersInDetail ? 'Show Matching Service Workers Only' : 'Show All Workers'}
                                    </button>
                                  </div>
                                  <div style={{ maxHeight: '290px', overflowY: 'auto', border: '1px solid #cbd5e1', borderRadius: '12px', background: '#fff' }}>
                                    {(() => {
                                      const allDiag = detailBundle.workerDiagnostics || [];
                                      const relatedOnly = allDiag.filter((wd) => wd.hasExactSkill || wd.hasCategorySkill);
                                      const rows = showAllWorkersInDetail || relatedOnly.length === 0 ? allDiag : relatedOnly;
                                      return rows.map((wd) => {
                                        const isAlreadyAssigned = detailBundle.booking.assignedWorkerId === wd.workerProfileId;
                                        const canDispatchStage = !['COMPLETED', 'CLOSED', 'CANCELLED'].includes(detailBundle.booking.status);
                                        const needsForce = wd.isOccupied && !isAlreadyAssigned;
                                        return (
                                          <div
                                            key={wd.workerProfileId}
                                            style={{
                                              padding: '10px 14px',
                                              borderBottom: '1px solid #f1f5f9',
                                              display: 'flex',
                                              justifyContent: 'space-between',
                                              alignItems: 'center',
                                              gap: '12px',
                                              flexWrap: 'wrap',
                                              background: isAlreadyAssigned ? '#f0fdf4' : wd.hasExactSkill ? '#ffffff' : '#fafafa',
                                            }}
                                          >
                                            <div style={{ minWidth: '240px', flex: 1 }}>
                                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                                <strong>{wd.fullName}</strong>
                                                <span style={{ fontSize: '0.74rem', color: '#475569' }}>({wd.workerCode})</span>
                                                <span
                                                  style={{
                                                    fontSize: '0.68rem',
                                                    fontWeight: 800,
                                                    padding: '2px 7px',
                                                    borderRadius: '999px',
                                                    background: wd.skillLevel === 'SENIOR' ? '#dbeafe' : '#fef3c7',
                                                    color: wd.skillLevel === 'SENIOR' ? '#1e40af' : '#92400e',
                                                  }}
                                                >
                                                  {wd.skillLevel || 'GENERAL'}{wd.matchedSkillName ? ` · ${wd.matchedSkillName}` : ''}
                                                </span>
                                                <span
                                                  style={{
                                                    fontSize: '0.68rem',
                                                    fontWeight: 800,
                                                    padding: '2px 7px',
                                                    borderRadius: '999px',
                                                    background: wd.dutyStatus === 'online' ? '#dcfce7' : '#f1f5f9',
                                                    color: wd.dutyStatus === 'online' ? '#166534' : '#475569',
                                                  }}
                                                >
                                                  {String(wd.dutyStatus || 'offline').toUpperCase()}
                                                </span>
                                                <span
                                                  style={{
                                                    fontSize: '0.68rem',
                                                    fontWeight: 700,
                                                    color: wd.isOccupied ? '#b91c1c' : '#15803d',
                                                  }}
                                                >
                                                  {wd.isOccupied ? 'Occupied' : 'Free'}
                                                </span>
                                              </div>
                                              <div style={{ fontSize: '0.76rem', color: '#475569', marginTop: '4px', display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                                                {wd.phone && (
                                                  <a href={`tel:${wd.phone}`} style={{ color: '#0369a1', fontWeight: 700, textDecoration: 'none' }}>
                                                    📞 {wd.phone}
                                                  </a>
                                                )}
                                                <span>📍 {wd.city}</span>
                                                <span>
                                                  {wd.distanceKm != null ? `${wd.distanceKm.toFixed(2)} km · ETA ~${wd.etaMin} min` : 'GPS pending'}
                                                </span>
                                                <span>{wd.socketConnected ? '🟢 Portal Live' : '⚪ Portal Offline'}</span>
                                                <span>⭐ {Number(wd.ratingAvg || 5).toFixed(1)} ({wd.completedBookingsCount || 0} jobs)</span>
                                              </div>
                                              {!wd.eligibleNow && wd.reasons?.length > 0 && (
                                                <div style={{ fontSize: '0.72rem', color: '#9a3412', marginTop: '2px' }}>
                                                  Note: {wd.reasons.join(' | ')}
                                                </div>
                                              )}
                                            </div>
                                            <div>
                                              {isAlreadyAssigned ? (
                                                <span className="badge badge-success">Assigned Now</span>
                                              ) : canDispatchStage ? (
                                                <button
                                                  type="button"
                                                  className="btn btn-primary btn-sm"
                                                  disabled={dispatchingWorkerId === wd.workerProfileId}
                                                  style={detailBundle.booking.isEmergency ? { background: '#dc2626', borderColor: '#dc2626' } : undefined}
                                                  onClick={() => handleDispatchWorker(b.id, wd, needsForce)}
                                                >
                                                  {dispatchingWorkerId === wd.workerProfileId
                                                    ? 'Dispatching...'
                                                    : needsForce
                                                    ? 'Force Dispatch'
                                                    : 'Dispatch Worker'}
                                                </button>
                                              ) : null}
                                            </div>
                                          </div>
                                        );
                                      });
                                    })()}
                                  </div>
                                </div>

                                {/* Admin Actions: Pair Junior / Cancel */}
                                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                                  {detailBundle.booking.assignedWorkerId && !['COMPLETED', 'CLOSED', 'CANCELLED'].includes(detailBundle.booking.status) && (
                                    <>
                                      <input
                                        className="input-field"
                                        style={{ maxWidth: '280px' }}
                                        placeholder="Junior WorkerProfile UUID to pair..."
                                        value={juniorSelection}
                                        onChange={(e) => setJuniorSelection(e.target.value)}
                                      />
                                      <button
                                        type="button"
                                        className="btn btn-outline btn-sm"
                                        disabled={!juniorSelection.trim()}
                                        onClick={async () => {
                                          try {
                                            await pairJuniorToBooking(b.id, juniorSelection.trim());
                                            showNotice('Paired Junior worker to this supervised job!');
                                            setDetailBundle(await fetchAdminBookingDetail(b.id));
                                          } catch (err) {
                                            showNotice(err.message || 'Could not pair Junior worker');
                                          }
                                        }}
                                      >
                                        Pair Junior (Supervised)
                                      </button>
                                    </>
                                  )}
                                  {!['COMPLETED', 'CLOSED', 'CANCELLED'].includes(detailBundle.booking.status) && (
                                    <button
                                      type="button"
                                      className="btn btn-outline btn-sm"
                                      style={{ color: '#b91c1c', borderColor: '#fecaca' }}
                                      onClick={async () => {
                                        await cancelCustomerBooking(b.id, 'Cancelled by Admin');
                                        showNotice(`Cancelled ${b.bookingCode}`);
                                        loadBookings();
                                      }}
                                    >
                                      Admin Cancel Booking
                                    </button>
                                  )}
                                </div>
                              </div>
                            )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
              </tbody>
            </table>
          </div>

          {filteredBookings.length > 0 && (
            <Pagination
              currentPage={currentPage}
              totalItems={filteredBookings.length}
              pageSize={pageSize}
              pageSizeOptions={[10, 20, 50]}
              onPageChange={(p) => { setCurrentPage(p); setExpandedId(null); }}
              onPageSizeChange={(s) => { setPageSize(s); setCurrentPage(1); }}
              itemName="bookings"
            />
          )}
        </>
      )}

      {/* SECTION 2: Service & Subscription Entitlements */}
      {activeSection === 'catalog' && (
        <div className="card" style={{ padding: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
            <div>
              <h3 style={{ margin: 0 }}>Service Modes & Plan-Wise Entitlements</h3>
              <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: 'var(--ink-3)' }}>
                Control service default modes and per-plan overrides (including Ultra FAST unlocks on ADVANCE-oriented services).
              </p>
            </div>
            <input
              className="input-field"
              style={{ maxWidth: '280px' }}
              placeholder="Filter 114 catalog services..."
              value={svcSearch}
              onChange={(e) => setSvcSearch(e.target.value)}
            />
          </div>

          {loadingCatalog ? (
            <SkeletonTable rows={5} columns={5} />
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Service</th>
                    <th>Category / Skill</th>
                    <th>Default</th>
                    <th>FAST</th>
                    <th>ADVANCE</th>
                    <th>Plan Overrides (e.g. ULTRA FAST Unlock)</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredServices.slice(0, 30).map((svc) => {
                    const ultraPlan = catalogCfg.plans.find((p) => p.code === 'ULTRA');
                    const ultraOverride = (svc.planEntitlements || []).find((e) => e.planId === ultraPlan?.id);
                    const isUltraFastOn = Boolean(ultraOverride?.allowFast && ultraOverride?.ultraFastUnlocked);

                    return (
                      <tr key={svc.id}>
                        <td>
                          <strong>{svc.name}</strong>
                          <div style={{ fontSize: '0.72rem', color: '#64748b' }}>{svc.slug} · ₹{svc.basePrice}</div>
                        </td>
                        <td>{svc.category?.name}</td>
                        <td>{svc.defaultBookingMode}</td>
                        <td>
                          <button
                            type="button"
                            className={`btn btn-sm ${svc.allowFast ? 'btn-primary' : 'btn-outline'}`}
                            onClick={async () => {
                              await updateAdminServiceConfig(svc.id, { allowFast: !svc.allowFast });
                              handleLoadCatalogConfig();
                              showNotice(`Updated ${svc.name} default FAST flag.`);
                            }}
                          >
                            {svc.allowFast ? 'Enabled' : 'Disabled'}
                          </button>
                        </td>
                        <td>
                          <button
                            type="button"
                            className={`btn btn-sm ${svc.allowAdvance ? 'btn-primary' : 'btn-outline'}`}
                            onClick={async () => {
                              await updateAdminServiceConfig(svc.id, { allowAdvance: !svc.allowAdvance });
                              handleLoadCatalogConfig();
                              showNotice(`Updated ${svc.name} default ADVANCE flag.`);
                            }}
                          >
                            {svc.allowAdvance ? 'Enabled' : 'Disabled'}
                          </button>
                        </td>
                        <td>
                          {ultraPlan && (
                            <button
                              type="button"
                              className={`btn btn-sm ${isUltraFastOn ? 'btn-primary' : 'btn-outline'}`}
                              onClick={async () => {
                                await upsertAdminPlanEntitlement({
                                  planId: ultraPlan.id,
                                  serviceId: svc.id,
                                  canAccessService: true,
                                  allowFast: !isUltraFastOn,
                                  allowAdvance: svc.allowAdvance,
                                  ultraFastUnlocked: !isUltraFastOn,
                                });
                                handleLoadCatalogConfig();
                                showNotice(`Updated Ultra FAST override for ${svc.name}`);
                              }}
                            >
                              {isUltraFastOn ? 'Ultra FAST: ON' : 'Ultra FAST: OFF'}
                            </button>
                          )}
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

      {/* SECTION 3: Configurable Matching & Commercial Configs */}
      {activeSection === 'configs' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(340px, 100%), 1fr))', gap: '16px' }}>
          {configs.map((cfg) => (
            <div key={cfg.key} className="card" style={{ padding: '20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <strong style={{ fontSize: '1rem' }}>{cfg.key}</strong>
                {cfg.isDemoSetting && <span className="badge badge-warning">DEFAULT</span>}
              </div>
              <p style={{ margin: '0 0 10px', fontSize: '0.82rem', color: 'var(--ink-3)' }}>{cfg.description}</p>
              <textarea
                rows={9}
                className="input-field"
                style={{ fontFamily: 'monospace', fontSize: '0.8rem' }}
                value={configDrafts[cfg.key] || ''}
                onChange={(e) => setConfigDrafts((d) => ({ ...d, [cfg.key]: e.target.value }))}
              />
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ marginTop: '10px' }}
                onClick={async () => {
                  try {
                    const parsed = JSON.parse(configDrafts[cfg.key]);
                    await updateAdminConfig(cfg.key, parsed);
                    showNotice(`Saved ${cfg.key} configuration.`);
                    handleLoadConfigs();
                  } catch (err) {
                    showNotice(err.message || 'Invalid JSON syntax');
                  }
                }}
              >
                Save Config JSON
              </button>
            </div>
          ))}
        </div>
      )}

      {/* SECTION 4: Demo Payments & Review Moderation */}
      {activeSection === 'payments' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div className="card" style={{ padding: '20px' }}>
            <h3 style={{ marginTop: 0 }}>Demo Payments & Refunds</h3>
            <div className="sc-table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Reference</th>
                  <th>Booking</th>
                  <th>Method / Purpose</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td><strong>{p.referenceCode}</strong></td>
                    <td>{p.booking?.bookingCode}</td>
                    <td>{p.method} · {p.purpose}</td>
                    <td>₹{p.amount}</td>
                    <td>{p.status}</td>
                    <td>
                      {p.status === 'SUCCEEDED' && (
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={async () => {
                            await refundDemoPayment(p.id, 'Admin Demo Refund');
                            showNotice(`Refunded demo payment ${p.referenceCode}`);
                            handleLoadPaymentsReviews();
                          }}
                        >
                          Demo Refund
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {payments.length === 0 && (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', color: 'var(--ink-3)', padding: '20px' }}>
                      No demo payments logged yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            </div>
          </div>

          <div className="card" style={{ padding: '20px' }}>
            <h3 style={{ marginTop: 0 }}>Booking Reviews Moderation</h3>
            <div className="sc-table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Booking</th>
                  <th>Customer → Worker</th>
                  <th>Rating</th>
                  <th>Comment</th>
                  <th>Moderation</th>
                </tr>
              </thead>
              <tbody>
                {reviews.map((r) => (
                  <tr key={r.id}>
                    <td>{r.booking?.bookingCode}</td>
                    <td>{r.customer?.fullName} → {r.workerProfile?.user?.fullName}</td>
                    <td><strong>{r.rating} ★</strong></td>
                    <td>{r.comment || '—'}</td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={async () => {
                          await moderateAdminReview(r.id, !r.isModerated, r.isModerated ? 'Restored by Admin' : 'Flagged by Admin');
                          showNotice(r.isModerated ? 'Review restored.' : 'Review hidden by Admin.');
                          handleLoadPaymentsReviews();
                        }}
                      >
                        {r.isModerated ? 'Unhide Review' : 'Moderate / Hide'}
                      </button>
                    </td>
                  </tr>
                ))}
                {reviews.length === 0 && (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', color: 'var(--ink-3)', padding: '20px' }}>
                      No booking reviews yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminBookings;
