import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import {
  HiOutlineCalendarDays,
  HiOutlineClock,
  HiOutlineMapPin,
  HiOutlineStar,
  HiOutlineEye,
  HiOutlineKey,
  HiOutlineCheckCircle,
  HiOutlineExclamationTriangle,
  HiOutlinePhone,
} from 'react-icons/hi2';
import {
  cancelCustomerBooking,
  convertBookingToAdvance,
  decideBookingQuotation,
  fetchCustomerBookings,
  processBookingDemoPayment,
  regenerateBookingOtp,
  submitBookingComplaint,
  submitBookingReview,
} from '../../utils/bookingApi';
import { playAlertSound, subscribeRealtimeEvent } from '../../utils/realtimeClient';
import LocationMapPicker from '../../components/LocationMapPicker';
import { computeTrackedWorkerPosition } from '../../utils/trackingProgress';
import Pagination from '../../components/Pagination';
import { AlertBanner, StatusPill } from '../../components/ui';
import '../Dashboard.css';
import './CustomerPages.css';

const STATUS_BADGE = {
  SEARCHING: { label: 'Searching Nearby Pros', color: 'warning' },
  NO_WORKER_FOUND: { label: 'No Worker Found', color: 'danger' },
  PENDING_WORKER_ACCEPTANCE: { label: 'Awaiting Specialist', color: 'warning' },
  WORKER_REJECTED: { label: 'Specialist Unavailable', color: 'danger' },
  AWAITING_PAYMENT: { label: 'Worker Accepted — Pay Deposit', color: 'warning' },
  CONFIRMED: { label: 'Confirmed (Scheduled)', color: 'primary' },
  ASSIGNED: { label: 'Assigned', color: 'primary' },
  ACCEPTED: { label: 'Accepted (FAST)', color: 'primary' },
  EN_ROUTE: { label: 'Specialist En Route', color: 'primary' },
  ARRIVED: { label: 'Arrived — Verify OTP', color: 'primary' },
  OTP_VERIFIED: { label: 'OTP Verified', color: 'primary' },
  IN_PROGRESS: { label: 'Work In Progress', color: 'primary' },
  COMPLETED: { label: 'Work Done — Payment Pending', color: 'warning' },
  CLOSED: { label: 'Service Done', color: 'success' },
  CANCELLED: { label: 'Cancelled', color: 'danger' },
};

const ACTIVE_STATUSES = [
  'SEARCHING',
  'PENDING_WORKER_ACCEPTANCE',
  'AWAITING_PAYMENT',
  'CONFIRMED',
  'ASSIGNED',
  'ACCEPTED',
  'EN_ROUTE',
  'ARRIVED',
  'OTP_VERIFIED',
  'IN_PROGRESS',
  'COMPLETED',
];

function defaultConvertLocal() {
  const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
  d.setMinutes(0, 0, 0);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;
}

const BookingHistory = () => {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(6);
  const [expandedId, setExpandedId] = useState(null);
  const [bookings, setBookings] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [toast, setToast] = useState('');

  // Per-booking UI states
  const [payMethods, setPayMethods] = useState({});
  const [payOutcomes, setPayOutcomes] = useState({});
  const [convertDates, setConvertDates] = useState({});
  const [reviewDrafts, setReviewDrafts] = useState({});
  const [complaintDrafts, setComplaintDrafts] = useState({});

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 5000);
  };

  const loadBookings = async () => {
    try {
      const list = await fetchCustomerBookings();
      setBookings(list);
      setError('');
    } catch (err) {
      setError(err.message || 'Unable to fetch bookings');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadBookings();
    const unsubs = [
      'booking:matching_stage',
      'booking:status_updated',
      'booking:otp_ready',
      'booking:quote_received',
      'booking:payment_updated',
      'booking:worker_location',
    ].map((evt) =>
      subscribeRealtimeEvent(evt, (payload) => {
        if (evt === 'booking:worker_location' && payload?.bookingId) {
          setBookings((prev) =>
            prev.map((b) =>
              b.id === payload.bookingId
                ? {
                    ...b,
                    workerLiveLocation: payload,
                    estimatedDistanceKm: payload.distanceKm ?? b.estimatedDistanceKm,
                    estimatedArrivalNote: payload.arrivalNote || b.estimatedArrivalNote,
                  }
                : b
            )
          );
          return;
        }
        playAlertSound(evt === 'booking:otp_ready' || evt === 'booking:quote_received' ? 'URGENT' : 'NORMAL');
        loadBookings();
      })
    );
    return () => unsubs.forEach((u) => u());
  }, []);

  const runAction = async (bookingId, fn, successMsg) => {
    setBusyId(bookingId);
    try {
      await fn();
      await loadBookings();
      if (successMsg) showToast(successMsg);
    } catch (err) {
      showToast(err.message || 'Action failed');
    } finally {
      setBusyId('');
    }
  };

  const tabs = [
    { key: 'all', label: 'All' },
    { key: 'active', label: t('customer.active', 'Active') },
    { key: 'completed', label: t('customer.completed', 'Completed') },
    { key: 'cancelled', label: 'Cancelled / Expired' },
  ];

  const filtered = bookings.filter((b) => {
    const isPaidDone = b.status === 'CLOSED' || ['PAID', 'CASH_COLLECTED'].includes(b.paymentStatus);
    if (activeTab === 'all') return true;
    if (activeTab === 'active') return ACTIVE_STATUSES.includes(b.status) && !isPaidDone;
    if (activeTab === 'completed') return isPaidDone;
    return ['CANCELLED', 'NO_WORKER_FOUND', 'WORKER_REJECTED'].includes(b.status);
  });

  return (
    <div className="page-content" style={{ paddingBottom: '80px' }}>
      {toast && (
        <div className="tc" style={{ top: '24px' }}>
          <div className="gl ts show" role="status">
            <span className="dt ok" />
            <span>{toast}</span>
          </div>
        </div>
      )}

      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 className="page-title">{t('customer.myBookings')}</h1>
          <p className="page-subtitle">
            {bookings.length} total bookings · Live real-time status &amp; Demo payments
          </p>
        </div>
        <Link to="/customer/book" className="pb sz-s" style={{ textDecoration: 'none' }}>
          + New Booking
        </Link>
      </div>

      <div style={{ overflowX: 'auto', marginBottom: '18px', paddingBottom: '2px' }}>
        <div className="seg sk" role="tablist" aria-label="Booking filter tabs" style={{ width: 'max-content', minWidth: '100%' }}>
          {tabs.map((tab) => {
            const count = bookings.filter((b) => {
              const isPaidDone = b.status === 'CLOSED' || ['PAID', 'CASH_COLLECTED'].includes(b.paymentStatus);
              if (tab.key === 'all') return true;
              if (tab.key === 'active') return ACTIVE_STATUSES.includes(b.status) && !isPaidDone;
              if (tab.key === 'completed') return isPaidDone;
              return ['CANCELLED', 'NO_WORKER_FOUND', 'WORKER_REJECTED'].includes(b.status);
            }).length;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.key}
                className={activeTab === tab.key ? 'active' : ''}
                onClick={() => {
                  setActiveTab(tab.key);
                  setCurrentPage(1);
                  setExpandedId(null);
                }}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', whiteSpace: 'nowrap' }}
              >
                <span>{tab.label}</span>
                <span style={{ opacity: 0.78, fontSize: '0.78em' }}>({count})</span>
              </button>
            );
          })}
        </div>
      </div>

      {isLoading && <div className="empty-state"><p>Loading bookings...</p></div>}
      {error && <div className="empty-state"><p>{error}</p></div>}

      <div className="bookings-list">
        {!isLoading &&
          filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize).map((b) => {
            const isPaidDone = b.status === 'CLOSED' || ['PAID', 'CASH_COLLECTED'].includes(b.paymentStatus);
            const cfg =
              b.status === 'COMPLETED' && isPaidDone
                ? { label: 'Service Done', color: 'success' }
                : STATUS_BADGE[b.status] || { label: b.status, color: 'warning' };
            const isExpanded = expandedId === b.id;
            const pendingQuote = (b.quotations || []).find((q) => q.status === 'PENDING');
            const isAdvanceDeposit = b.bookingMode === 'ADVANCE' && b.status === 'AWAITING_PAYMENT';
            const canSettleFinal =
              ['COMPLETED', 'CLOSED'].includes(b.status) && !isPaidDone && b.paymentStatus !== 'CASH_PENDING';
            const defaultMethod = isAdvanceDeposit ? 'ONLINE_DEMO' : payMethods[b.id] || 'ONLINE_DEMO';
            const outcome = payOutcomes[b.id] || 'SUCCESS';
            const remainingDue = isAdvanceDeposit
              ? b.depositRequired || b.totalAmount
              : Math.max(0, b.totalAmount - (b.depositPaid || 0));

            return (
              <div key={b.id} className={`booking-card ${isExpanded ? 'expanded' : ''}`}>
                <div className="booking-card-header" onClick={() => setExpandedId(isExpanded ? null : b.id)}>
                  <div className="booking-card-left">
                    <span className="booking-id">
                      {b.bookingCode} · <strong>{b.bookingMode}</strong>
                      {b.subscriptionSnapshot?.ultraFastUnlocked ? ' (Ultra FAST)' : ''}
                    </span>
                    <h4 className="booking-service">{b.service?.name || 'Service'}</h4>
                    <div className="booking-meta-row">
                      <span>
                        <HiOutlineCalendarDays />{' '}
                        {b.scheduledStartAt
                          ? new Date(b.scheduledStartAt).toLocaleString('en-IN')
                          : new Date(b.createdAt).toLocaleString('en-IN')}
                      </span>
                      <span>
                        <HiOutlineClock /> {b.assignedWorker?.user?.fullName || 'Matching / Unassigned'}
                      </span>
                    </div>
                  </div>
                  <div className="booking-card-right">
                    <StatusPill status={b.status === 'COMPLETED' && !isPaidDone ? 'AWAITING_PAYMENT' : b.status} label={cfg.label} />
                    <span className="booking-amount">₹{b.totalAmount}</span>
                    <HiOutlineEye className="expand-icon" />
                  </div>
                </div>

                {isExpanded && (
                  <div className="booking-card-details" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                    <div className="detail-grid">
                      <div className="detail-item">
                        <span className="detail-label">Assigned Specialist</span>
                        <span className="detail-value">
                          {b.assignedWorker?.user?.fullName || 'Not assigned yet'}
                          {b.assignedWorker?.user?.phone && (
                            <span style={{ display: 'block', color: '#047857', fontWeight: 700, fontSize: '0.82rem' }}>
                              <HiOutlinePhone style={{ verticalAlign: 'middle' }} /> {b.assignedWorker.user.phone}
                            </span>
                          )}
                          {b.assignedWorker && !b.workerContactUnlocked && (
                            <span style={{ display: 'block', fontSize: '0.76rem', color: 'var(--ink-3)' }}>
                              Phone unlocks after ADVANCE demo payment
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="detail-item">
                        <span className="detail-label">Category / Skill</span>
                        <span className="detail-value">
                          {b.category?.name} ({b.requiredSkill?.name})
                        </span>
                      </div>
                      <div className="detail-item">
                        <span className="detail-label">Address</span>
                        <span className="detail-value"><HiOutlineMapPin /> {b.address}</span>
                      </div>
                      <div className="detail-item">
                        <span className="detail-label">Plan Applied (Snapshot)</span>
                        <span className="detail-value">
                          {b.subscriptionSnapshot?.planName || 'Free'} · Discount -₹{b.discountAmount} · Fee ₹{b.platformFee}
                        </span>
                      </div>
                      <div className="detail-item">
                        <span className="detail-label">Payment Status</span>
                        <span className="detail-value">{b.paymentStatus} (Paid ₹{b.depositPaid || 0})</span>
                      </div>
                      {b.estimatedArrivalNote && (
                        <div className="detail-item">
                          <span className="detail-label">Arrival Estimate</span>
                          <span className="detail-value">{b.estimatedArrivalNote}</span>
                        </div>
                      )}
                    </div>

                    {b.workerLiveLocation && ['ACCEPTED', 'CONFIRMED', 'EN_ROUTE', 'ARRIVED', 'OTP_VERIFIED', 'IN_PROGRESS'].includes(b.status) && (() => {
                      const isDoorstepStage = ['ARRIVED', 'OTP_VERIFIED', 'IN_PROGRESS'].includes(b.status);
                      const isLiveGps = b.workerLiveLocation.status === 'LIVE' || isDoorstepStage;
                      const tracked = computeTrackedWorkerPosition({
                        status: b.status,
                        enRouteAt: b.enRouteAt,
                        customerLat: b.latitude,
                        customerLng: b.longitude,
                        workerLat: isLiveGps ? b.workerLiveLocation.latitude : null,
                        workerLng: isLiveGps ? b.workerLiveLocation.longitude : null,
                        fallbackDistanceKm: b.estimatedDistanceKm,
                      });
                      return (
                        <div style={{ padding: '12px', borderRadius: '12px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: '8px', flexWrap: 'wrap', gap: '6px' }}>
                            <strong>Live Specialist Location</strong>
                            <span style={{ color: tracked.workerPosition ? '#15803d' : '#b45309' }}>
                              {tracked.atDoorstep
                                ? 'Arrived at Doorstep · 0.00 km'
                                : tracked.workerPosition && b.workerLiveLocation.updatedAt
                                ? `Live GPS (${new Date(b.workerLiveLocation.updatedAt).toLocaleTimeString('en-IN')})`
                                : 'Location temporarily unavailable'}
                            </span>
                          </div>
                          <LocationMapPicker
                            latitude={b.latitude}
                            longitude={b.longitude}
                            workerLocation={tracked.workerPosition}
                            interactive={false}
                            showRouteLine={Boolean(tracked.workerPosition && !tracked.atDoorstep)}
                            customerLabel="Your House"
                            workerLabel={
                              ['OTP_VERIFIED', 'IN_PROGRESS'].includes(b.status)
                                ? 'Worker (Working Here)'
                                : b.status === 'ARRIVED'
                                ? 'Worker (At Doorstep)'
                                : 'Worker (Live)'
                            }
                            height="180px"
                          />
                        </div>
                      );
                    })()}

                    {/* OTP Verification Card (only when ARRIVED) */}
                    {b.status === 'ARRIVED' && b.otpRecord?.otp && (
                      <div className="gl gl-static al inf" style={{ padding: '16px', borderRadius: '18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
                        <div>
                          <div style={{ fontWeight: 800, color: 'var(--navy, #0B1E4F)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <HiOutlineKey /> Share Start-of-Service OTP with Specialist
                          </div>
                          <div style={{ fontSize: '2rem', fontWeight: 900, letterSpacing: '0.35rem', color: 'var(--primary, #1646D6)', marginTop: '4px' }}>
                            {b.otpRecord.otp}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="sb gl sm sz-s"
                          disabled={busyId === b.id}
                          onClick={() => runAction(b.id, () => regenerateBookingOtp(b.id), 'Generated fresh Service OTP.')}
                        >
                          Regenerate OTP
                        </button>
                      </div>
                    )}

                    {/* Pending Extra-Work Quotation Approval */}
                    {pendingQuote && (
                      <div className="gl gl-static al wn" style={{ padding: '16px', borderRadius: '18px', display: 'block' }}>
                        <strong style={{ color: '#9A5B13' }}>
                          Extra-Work Quotation v{pendingQuote.version} Pending Your Approval (+₹{pendingQuote.extraAmount})
                        </strong>
                        <p style={{ margin: '6px 0', fontSize: '0.85rem' }}>Reason: {pendingQuote.reason}</p>
                        <ul style={{ margin: '6px 0 12px 18px', fontSize: '0.84rem' }}>
                          {(pendingQuote.items || []).map((it, idx) => (
                            <li key={idx}>
                              {it.label} ({it.category}) — ₹{it.amount}
                            </li>
                          ))}
                        </ul>
                        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="pb gn sz-s"
                            disabled={busyId === b.id}
                            onClick={() =>
                              runAction(
                                b.id,
                                () => decideBookingQuotation(b.id, pendingQuote.id, 'APPROVED'),
                                'Quotation approved and added to booking total.'
                              )
                            }
                          >
                            Approve +₹{pendingQuote.extraAmount}
                          </button>
                          <button
                            type="button"
                            className="pb rd sz-s"
                            disabled={busyId === b.id}
                            onClick={() =>
                              runAction(
                                b.id,
                                () => decideBookingQuotation(b.id, pendingQuote.id, 'REJECTED'),
                                'Quotation rejected; original booking total preserved.'
                              )
                            }
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    )}

                    {/* NO_WORKER_FOUND fallback -> Convert explicitly to ADVANCE */}
                    {b.status === 'NO_WORKER_FOUND' && (
                      <div className="gl gl-static al er" style={{ padding: '14px', borderRadius: '18px', display: 'block' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, color: '#991B1B' }}>
                          <HiOutlineExclamationTriangle /> No FAST Specialist Accepted Within Deadline
                        </div>
                        <div style={{ display: 'flex', gap: '10px', marginTop: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                          <input
                            type="datetime-local"
                            className="input-field"
                            style={{ maxWidth: '230px' }}
                            value={convertDates[b.id] || defaultConvertLocal()}
                            onChange={(e) => setConvertDates((d) => ({ ...d, [b.id]: e.target.value }))}
                          />
                          <button
                            type="button"
                            className="pb sz-s"
                            disabled={busyId === b.id}
                            onClick={() =>
                              runAction(
                                b.id,
                                () =>
                                  convertBookingToAdvance(
                                    b.id,
                                    new Date(convertDates[b.id] || defaultConvertLocal()).toISOString()
                                  ),
                                'Converted explicitly into scheduled ADVANCE booking!'
                              )
                            }
                          >
                            Schedule via ADVANCE
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Demo Payment Checkout (ADVANCE deposit OR Final Settlement) */}
                    {(isAdvanceDeposit || canSettleFinal) && (
                      <div className="gl gl-static al vi" style={{ padding: '16px', borderRadius: '18px', display: 'block' }}>
                        <strong style={{ color: '#4C1D95' }}>
                          {isAdvanceDeposit
                            ? `Worker Accepted! Pay Demo ADVANCE Deposit (₹${remainingDue}) to Confirm`
                            : `Service Completed — Demo Settlement Due: ₹${remainingDue}`}
                        </strong>
                        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '10px', alignItems: 'center' }}>
                          {!isAdvanceDeposit && (
                            <select
                              className="input-field"
                              style={{ maxWidth: '180px' }}
                              value={defaultMethod}
                              onChange={(e) => setPayMethods((m) => ({ ...m, [b.id]: e.target.value }))}
                            >
                              <option value="ONLINE_DEMO">Online Demo Pay</option>
                              <option value="CASH_DEMO">Cash to Worker (Demo)</option>
                            </select>
                          )}
                          <select
                            className="input-field"
                            style={{ maxWidth: '180px' }}
                            value={outcome}
                            onChange={(e) => setPayOutcomes((o) => ({ ...o, [b.id]: e.target.value }))}
                          >
                            <option value="SUCCESS">Simulate PASS</option>
                            <option value="FAIL">Simulate FAIL</option>
                          </select>
                          <button
                            type="button"
                            className="pb sz-s"
                            disabled={busyId === b.id}
                            onClick={() =>
                              runAction(
                                b.id,
                                () =>
                                  processBookingDemoPayment(b.id, {
                                    method: isAdvanceDeposit ? 'ONLINE_DEMO' : defaultMethod,
                                    simulateOutcome: outcome,
                                  }),
                                outcome === 'FAIL'
                                  ? 'Simulated payment failure recorded cleanly (status NOT falsely confirmed).'
                                  : 'Demo payment processed!'
                              )
                            }
                          >
                            Pay ₹{remainingDue} (Demo)
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Before / After Photos */}
                    {b.proofs?.length > 0 && (
                      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                        {b.proofs.map((p) => (
                          <div key={p.id} style={{ padding: '8px 12px', borderRadius: '10px', background: '#f8fafc', border: '1px solid #e2e8f0', fontSize: '0.78rem' }}>
                            <strong>{p.stage}</strong>
                            <div style={{ color: 'var(--ink-3)', maxWidth: '220px', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {p.caption || p.imageUrl}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Review form ONLY after payment done (Service Done) */}
                    {isPaidDone && !b.review && b.assignedWorkerId && (
                      <div style={{ padding: '14px', borderRadius: '12px', background: '#f0fdf4', border: '1px solid #bbf7d0' }}>
                        <strong style={{ color: '#166534' }}>Rate Your Specialist (Optional)</strong>
                        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '8px', alignItems: 'center' }}>
                          <select
                            className="input-field"
                            style={{ maxWidth: '120px' }}
                            value={reviewDrafts[b.id]?.rating || 5}
                            onChange={(e) =>
                              setReviewDrafts((r) => ({ ...r, [b.id]: { ...r[b.id], rating: Number(e.target.value) } }))
                            }
                          >
                            {[5, 4, 3, 2, 1].map((n) => (
                              <option key={n} value={n}>{n} ★</option>
                            ))}
                          </select>
                          <input
                            className="input-field"
                            style={{ flex: 1, minWidth: '180px' }}
                            placeholder="Write review feedback..."
                            value={reviewDrafts[b.id]?.comment || ''}
                            onChange={(e) =>
                              setReviewDrafts((r) => ({ ...r, [b.id]: { ...r[b.id], comment: e.target.value } }))
                            }
                          />
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={busyId === b.id}
                            onClick={() =>
                              runAction(
                                b.id,
                                () =>
                                  submitBookingReview(
                                    b.id,
                                    reviewDrafts[b.id]?.rating || 5,
                                    reviewDrafts[b.id]?.comment || ''
                                  ),
                                'Thank you for your review!'
                              )
                            }
                          >
                            Submit Review
                          </button>
                        </div>
                      </div>
                    )}

                    {b.review && (
                      <div style={{ fontSize: '0.85rem', color: '#15803d' }}>
                        <HiOutlineStar style={{ verticalAlign: 'middle' }} /> Your Review: <strong>{b.review.rating}/5</strong> — {b.review.comment || 'No comment'}
                      </div>
                    )}

                    {/* Cancel & Support Complaint Row */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        {(['SEARCHING', 'PENDING_WORKER_ACCEPTANCE', 'AWAITING_PAYMENT', 'CONFIRMED', 'ASSIGNED', 'ACCEPTED', 'EN_ROUTE', 'ARRIVED', 'OTP_VERIFIED', 'IN_PROGRESS'].includes(b.status) ||
                          (b.status === 'COMPLETED' && !isPaidDone)) && (
                          <Link to={`/customer/live-tracking/${b.id}`} className="pb sz-s" style={{ textDecoration: 'none' }}>
                            {b.status === 'COMPLETED' ? 'Complete Payment' : 'Track Live'}
                          </Link>
                        )}
                        {isPaidDone && (
                          <Link to={`/customer/review/${b.id}`} className="sb gl sm sz-s" style={{ textDecoration: 'none' }}>
                            Rate (Optional) &amp; Tax Invoice
                          </Link>
                        )}
                      </div>
                      {['SEARCHING', 'PENDING_WORKER_ACCEPTANCE', 'AWAITING_PAYMENT', 'CONFIRMED', 'ASSIGNED', 'ACCEPTED', 'EN_ROUTE', 'ARRIVED'].includes(b.status) && (
                        <button
                          type="button"
                          className="pb rd sz-s"
                          disabled={busyId === b.id}
                          onClick={() => runAction(b.id, () => cancelCustomerBooking(b.id), 'Booking cancelled cleanly.')}
                        >
                          {busyId === b.id ? 'Updating...' : 'Cancel Booking'}
                        </button>
                      )}

                      <div style={{ display: 'flex', gap: '8px', flex: 1, justifyContent: 'flex-end', minWidth: 'min(240px, 100%)', flexWrap: 'wrap' }}>
                        <input
                          className="input-field"
                          style={{ maxWidth: '240px' }}
                          placeholder="Report issue / complaint..."
                          value={complaintDrafts[b.id] || ''}
                          onChange={(e) => setComplaintDrafts((c) => ({ ...c, [b.id]: e.target.value }))}
                        />
                        <button
                          type="button"
                          className="sb gl sm sz-s"
                          disabled={busyId === b.id || !(complaintDrafts[b.id] || '').trim()}
                          onClick={() =>
                            runAction(
                              b.id,
                              () =>
                                submitBookingComplaint({
                                  bookingId: b.id,
                                  subject: `Issue with ${b.bookingCode}`,
                                  description: complaintDrafts[b.id],
                                }),
                              'Support ticket logged for Admin review.'
                            )
                          }
                        >
                          Raise Ticket
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}

        {!isLoading && filtered.length === 0 && (
          <div className="empty-state">
            <p>No {activeTab} bookings found.</p>
          </div>
        )}
      </div>

      {filtered.length > 0 && (
        <Pagination
          currentPage={currentPage}
          totalItems={filtered.length}
          pageSize={pageSize}
          pageSizeOptions={[6, 12, 24]}
          onPageChange={(page) => {
            setCurrentPage(page);
            setExpandedId(null);
          }}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setCurrentPage(1);
          }}
          itemName="bookings"
        />
      )}
    </div>
  );
};

export default BookingHistory;
