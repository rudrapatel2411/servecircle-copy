import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  HiOutlineArrowLeft,
  HiOutlineCheckCircle,
  HiOutlineClock,
  HiOutlineExclamationTriangle,
  HiOutlineKey,
  HiOutlineMapPin,
  HiOutlinePhone,
  HiOutlineShieldCheck,
  HiOutlineSparkles,
  HiOutlineCamera,
} from 'react-icons/hi2';
import {
  cancelCustomerBooking,
  convertBookingToAdvance,
  decideBookingQuotation,
  fetchCustomerBookingById,
  fetchCustomerBookings,
  processBookingDemoPayment,
  regenerateBookingOtp,
  settleWalletDue,
  submitWarrantyClaim,
  validateBookingCoupon,
} from '../../utils/bookingApi';
import {
  playAlertSound,
  subscribeRealtimeEvent,
  triggerAlertVibration,
} from '../../utils/realtimeClient';
import LocationMapPicker from '../../components/LocationMapPicker';
import { computeTrackedWorkerPosition } from '../../utils/trackingProgress';
import { SkeletonDetail } from '../../components/ui';
import '../Dashboard.css';
import './CustomerPages.css';

const STEPPER_STAGES = [
  { key: 'CONFIRMED', label: 'Confirmed' },
  { key: 'EN_ROUTE', label: 'On the way' },
  { key: 'ARRIVED', label: 'Arrived' },
  { key: 'IN_PROGRESS', label: 'Work In Progress' },
  { key: 'COMPLETED', label: 'Completed' },
];

function getStageIndex(status) {
  if (['ACCEPTED', 'CONFIRMED', 'ASSIGNED'].includes(status)) return 0;
  if (status === 'EN_ROUTE') return 1;
  if (status === 'ARRIVED') return 2;
  if (['OTP_VERIFIED', 'IN_PROGRESS'].includes(status)) return 3;
  if (['COMPLETED', 'CLOSED'].includes(status)) return 4;
  return -1;
}

export default function LiveTracking() {
  const { bookingId } = useParams();
  const navigate = useNavigate();

  const [booking, setBooking] = useState(null);
  const [liveWorkerLoc, setLiveWorkerLoc] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [payMethod, setPayMethod] = useState('UPI_DEMO');
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [couponError, setCouponError] = useState('');
  const [applyingCoupon, setApplyingCoupon] = useState(false);
  const [duePendingInfo, setDuePendingInfo] = useState(null);
  const [claimOpen, setClaimOpen] = useState(false);
  const [claimType, setClaimType] = useState('REWORK');
  const [claimDesc, setClaimDesc] = useState('');
  const [claimAmount, setClaimAmount] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [convertDate, setConvertDate] = useState(() => {
    const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
    d.setMinutes(0, 0, 0);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;
  });

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 5000);
  };

  const loadBooking = async () => {
    try {
      let target = null;
      if (bookingId) {
        target = await fetchCustomerBookingById(bookingId);
      } else {
        const list = await fetchCustomerBookings();
        target =
          list.find((b) =>
            [
              'SEARCHING',
              'PENDING_WORKER_ACCEPTANCE',
              'AWAITING_PAYMENT',
              'ACCEPTED',
              'CONFIRMED',
              'EN_ROUTE',
              'ARRIVED',
              'OTP_VERIFIED',
              'IN_PROGRESS',
              'COMPLETED',
            ].includes(b.status)
          ) || list[0] || null;
      }
      setBooking(target);
      setLiveWorkerLoc((prev) => {
        if (target?.workerLiveLocation?.status === 'LIVE') {
          return target.workerLiveLocation;
        }
        // Keep fresher live socket GPS if we already received it more recently than DB poll,
        // unless permission was explicitly lost/unavailable or DB has no worker coords at all.
        if (
          prev?.status === 'LIVE' &&
          prev.updatedAt &&
          (!target?.workerLiveLocation?.updatedAt ||
            new Date(prev.updatedAt).getTime() > new Date(target.workerLiveLocation.updatedAt).getTime())
        ) {
          return prev;
        }
        return null;
      });
      if (target?.preferredPaymentMode && ['WALLET_DEMO', 'UPI_DEMO', 'CARD_DEMO', 'CASH_DEMO'].includes(target.preferredPaymentMode)) {
        setPayMethod(target.preferredPaymentMode);
      }
      setError('');
    } catch (err) {
      setError(err.message || 'Could not load live tracking details');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBooking();
  }, [bookingId]);

  useEffect(() => {
    if (!booking?.id) return undefined;
    const refreshIfMatch = (payload) => {
      if (!payload?.bookingId || payload.bookingId === booking.id) {
        loadBooking();
      }
    };
    const u1 = subscribeRealtimeEvent('booking:status_updated', (p) => {
      if (p?.bookingId === booking.id) {
        playAlertSound(p?.isEmergency ? 'URGENT' : 'normal');
        triggerAlertVibration();
        loadBooking();
      }
    });
    const u2 = subscribeRealtimeEvent('booking:otp_ready', (p) => {
      if (p?.bookingId === booking.id) {
        playAlertSound('important');
        triggerAlertVibration();
        loadBooking();
      }
    });
    const u3 = subscribeRealtimeEvent('booking:quote_received', (p) => {
      if (p?.bookingId === booking.id) {
        playAlertSound('important');
        loadBooking();
      }
    });
    const u4 = subscribeRealtimeEvent('booking:payment_updated', refreshIfMatch);
    const u5 = subscribeRealtimeEvent('booking:matching_stage', refreshIfMatch);
    const u6 = subscribeRealtimeEvent('booking:worker_location', (p) => {
      if (p?.bookingId === booking.id) {
        setLiveWorkerLoc({
          status: p.status || 'LIVE',
          latitude: p.latitude,
          longitude: p.longitude,
          accuracyM: p.accuracyM,
          updatedAt: p.updatedAt,
        });
      }
    });

    const interval = setInterval(() => {
      if (['SEARCHING', 'ACCEPTED', 'CONFIRMED', 'EN_ROUTE', 'ARRIVED', 'IN_PROGRESS'].includes(booking.status)) {
        loadBooking();
      }
    }, 8000);

    return () => {
      u1(); u2(); u3(); u4(); u5(); u6();
      clearInterval(interval);
    };
  }, [booking?.id, booking?.status]);

  useEffect(() => {
    if (booking?.status !== 'EN_ROUTE') return undefined;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [booking?.status]);

  const trackedLoc = useMemo(() => {
    if (!booking) return { workerPosition: null, distanceKm: null, etaMin: null, atDoorstep: false };
    const isDoorstepStage = ['ARRIVED', 'OTP_VERIFIED', 'IN_PROGRESS'].includes(booking.status);
    const workerCoordsOk = liveWorkerLoc?.status === 'LIVE' || isDoorstepStage;
    return computeTrackedWorkerPosition({
      status: booking.status,
      enRouteAt: booking.enRouteAt,
      customerLat: booking.latitude,
      customerLng: booking.longitude,
      workerLat: workerCoordsOk ? liveWorkerLoc?.latitude : null,
      workerLng: workerCoordsOk ? liveWorkerLoc?.longitude : null,
      fallbackDistanceKm: booking.estimatedDistanceKm,
      nowMs,
    });
  }, [booking, liveWorkerLoc, nowMs]);

  const distanceKm = trackedLoc.distanceKm;
  const etaMin = trackedLoc.etaMin;

  const handleRegenerateOtp = async () => {
    if (!booking) return;
    setBusy(true);
    try {
      await regenerateBookingOtp(booking.id);
      await loadBooking();
      showToast('Fresh Start OTP generated.');
    } catch (err) {
      showToast(err.message || 'Could not regenerate OTP');
    } finally {
      setBusy(false);
    }
  };

  const handleQuoteDecision = async (quoteId, decision) => {
    if (!booking) return;
    setBusy(true);
    try {
      const res = await decideBookingQuotation(
        booking.id,
        quoteId,
        decision,
        decision === 'REJECTED' ? 'Customer declined extra-work quote' : 'Customer approved quote'
      );
      if (res.bookingCancelled && res.pendingDue > 0) {
        setDuePendingInfo({ visitingFeeAmount: res.visitingFeeAmount, pendingDue: res.pendingDue });
      }
      await loadBooking();
      showToast(
        decision === 'APPROVED'
          ? 'Quotation approved! Total bill updated and work continues.'
          : `Quotation declined. Booking cancelled with ₹${res.visitingFeeAmount || 199} Platform Visiting Fee.`
      );
    } catch (err) {
      showToast(err.message || 'Failed to submit quotation decision');
    } finally {
      setBusy(false);
    }
  };

  const handleSettleVisitingDue = async (method) => {
    if (!booking) return;
    setBusy(true);
    try {
      await settleWalletDue(method, booking.id);
      setDuePendingInfo(null);
      await loadBooking();
      showToast('₹199 Platform Visiting Fee settled successfully!');
    } catch (err) {
      showToast(err.message || 'Could not settle visiting fee');
    } finally {
      setBusy(false);
    }
  };

  const handleApplyCoupon = async () => {
    if (!booking) return;
    const code = couponInput.trim().toUpperCase();
    if (!code) {
      setCouponError('Please enter a coupon code.');
      return;
    }
    setApplyingCoupon(true);
    setCouponError('');
    try {
      const res = await validateBookingCoupon(booking.id, code);
      setAppliedCoupon(res);
      showToast(`Coupon ${res.couponCode} applied! You save ₹${res.discountAmount}.`);
    } catch (err) {
      setAppliedCoupon(null);
      setCouponError(err.message || 'Invalid or expired coupon code.');
    } finally {
      setApplyingCoupon(false);
    }
  };

  const handlePaySettlement = async (method = payMethod) => {
    if (!booking) return;
    setBusy(true);
    try {
      const res = await processBookingDemoPayment(booking.id, {
        method,
        simulateOutcome: 'SUCCESS',
        ...(appliedCoupon?.couponCode ? { couponCode: appliedCoupon.couponCode } : {}),
      });
      setAppliedCoupon(null);
      setCouponInput('');
      await loadBooking();
      showToast(res.message || 'Payment processed!');
    } catch (err) {
      showToast(err.message || 'Payment failed');
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async () => {
    if (!booking) return;
    if (booking.status === 'ARRIVED' && !booking.isEmergency) {
      const ok = window.confirm(
        'Worker has already arrived at your doorstep. Cancelling now will charge a compulsory ₹199 Arrival/Visiting Fee (auto-adjusted from your Wallet or added to Pending Due). Continue?'
      );
      if (!ok) return;
    }
    setBusy(true);
    try {
      const res = await cancelCustomerBooking(booking.id, 'Cancelled from live tracking');
      if (res?.pendingDue > 0) {
        setDuePendingInfo({ visitingFeeAmount: res.cancellationFee || 199, pendingDue: res.pendingDue });
      }
      await loadBooking();
      showToast(
        res?.cancellationFee > 0
          ? `Booking cancelled. ₹${res.cancellationFee} Arrival Fee applied.`
          : 'Booking cancelled.'
      );
    } catch (err) {
      showToast(err.message || 'Cancel failed');
    } finally {
      setBusy(false);
    }
  };

  const handleWarrantyClaim = async (e) => {
    e.preventDefault();
    if (!booking || claimDesc.trim().length < 10) {
      showToast('Please describe the issue (at least 10 characters).');
      return;
    }
    setBusy(true);
    try {
      await submitWarrantyClaim(booking.id, {
        claimType,
        description: claimDesc.trim(),
        claimedAmountInr: claimType === 'DAMAGE_COVER' ? Number(claimAmount) || 0 : 0,
      });
      setClaimOpen(false);
      setClaimDesc('');
      setClaimAmount(0);
      await loadBooking();
      showToast('Warranty claim submitted! Admin & support will review shortly.');
    } catch (err) {
      showToast(err.message || 'Could not submit warranty claim');
    } finally {
      setBusy(false);
    }
  };

  const handleConvertAdvance = async () => {
    if (!booking) return;
    setBusy(true);
    try {
      const res = await convertBookingToAdvance(booking.id, new Date(convertDate).toISOString());
      navigate(`/customer/live-tracking/${res.booking.id}`, { replace: true });
    } catch (err) {
      showToast(err.message || 'Conversion failed');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="page-content" style={{ maxWidth: '920px', margin: '0 auto' }}>
        <SkeletonDetail />
      </div>
    );
  }

  if (error || !booking) {
    return (
      <div className="page-content" style={{ maxWidth: '920px', margin: '0 auto' }}>
        <div className="sc-card" style={{ padding: '28px', textAlign: 'center' }}>
          <h2 style={{ marginBottom: '8px' }}>No Active Booking Found</h2>
          <p style={{ color: '#64748b', marginBottom: '16px' }}>{error || 'Create a booking to track your specialist live.'}</p>
          <Link to="/customer/book" className="btn btn-primary">Book a Service</Link>
        </div>
      </div>
    );
  }

  const stageIdx = getStageIndex(booking.status);
  const isStandby = ['SEARCHING', 'PENDING_WORKER_ACCEPTANCE'].includes(booking.status);
  const isArrived = booking.status === 'ARRIVED';
  const isInProgress = ['OTP_VERIFIED', 'IN_PROGRESS'].includes(booking.status);
  const isCompleted = ['COMPLETED', 'CLOSED'].includes(booking.status);
  const isVisitingFeeDue =
    ['cancelled_visiting_fee', 'cancelled_arrival_fee'].includes(booking.subStatus) &&
    booking.paymentStatus === 'UNPAID';
  const pendingQuote = (booking.quotations || []).find((q) => q.status === 'PENDING');
  const balanceDue = Math.max(0, (booking.totalAmount || 0) - (booking.depositPaid || 0));

  return (
    <div className="page-content" style={{ maxWidth: '960px', margin: '0 auto', paddingBottom: '80px' }}>
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <Link to="/customer/bookings" style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--blue)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            <HiOutlineArrowLeft /> Back to My Bookings
          </Link>
          <h1 className="page-title" style={{ marginTop: '4px' }}>{booking.service?.name || 'Service Live Tracking'}</h1>
          <p className="page-subtitle">
            Booking <strong>{booking.bookingCode}</strong> · Mode: <strong>{booking.bookingMode}</strong> · Payment: <strong>{booking.preferredPaymentMode?.replace('_DEMO', '')}</strong>
          </p>
        </div>
        <span className="pill s-info" style={{ fontSize: '0.82rem', fontWeight: 800 }}>
          {booking.isEmergency ? '🚨 EMERGENCY · ' : ''}
          {booking.subStatus === 'cancelled_visiting_fee'
            ? 'CANCELLED (VISITING FEE)'
            : booking.subStatus === 'cancelled_arrival_fee'
            ? 'CANCELLED (ARRIVAL FEE)'
            : booking.status}
        </span>
      </div>

      {toast && (
        <div className="sc-card" style={{ padding: '12px 16px', marginBottom: '14px', background: '#eff6ff', border: '1px solid #bfdbfe', color: '#1e3a8a', fontWeight: 600 }}>
          {toast}
        </div>
      )}

      {booking.isEmergency && isStandby && (
        <div
          className="sc-card"
          style={{
            padding: '16px 20px',
            marginBottom: '16px',
            borderRadius: '18px',
            background: '#fef2f2',
            border: '1.5px solid #fca5a5',
            color: '#7f1d1d',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '10px',
          }}
        >
          <div>
            <strong style={{ display: 'block', fontSize: '0.96rem', color: '#991b1b' }}>
              🚨 Emergency Request Sent Directly to Admin Hub
            </strong>
            <span style={{ fontSize: '0.84rem' }}>
              Admin is viewing live details &amp; location of related workers and will dispatch the nearest specialist right away.
            </span>
          </div>
          <a href="tel:112" className="btn btn-outline btn-sm" style={{ borderColor: '#dc2626', color: '#b91c1c', fontWeight: 800 }}>
            Dial 112
          </a>
        </div>
      )}

      {/* Live Stepper */}
      {stageIdx >= 0 && (
        <div className="sc-card" style={{ padding: '18px 20px', marginBottom: '16px', borderRadius: '18px' }}>
          <div className="sc-tracking-stepper">
            {STEPPER_STAGES.map((st, idx) => {
              const done = idx < stageIdx;
              const current = idx === stageIdx;
              return (
                <div key={st.key} style={{ textAlign: 'center' }}>
                  <div
                    style={{
                      width: '28px',
                      height: '28px',
                      margin: '0 auto 6px',
                      borderRadius: '50%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.78rem',
                      fontWeight: 800,
                      background: done ? '#16a34a' : current ? '#1E40AF' : '#e2e8f0',
                      color: done || current ? '#ffffff' : '#64748b',
                    }}
                  >
                    {done ? '✓' : idx + 1}
                  </div>
                  <div style={{ fontSize: '0.76rem', fontWeight: current ? 800 : 600, color: current ? '#1E40AF' : done ? '#166534' : '#64748b' }}>
                    {st.label}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Map + ETA Banner */}
      <div className="sc-card" style={{ padding: '18px', marginBottom: '16px', borderRadius: '18px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
          <div style={{ fontWeight: 800, fontSize: '0.96rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <HiOutlineMapPin style={{ color: '#1E40AF' }} />
            {isStandby
              ? booking.isEmergency
                ? '🚨 Emergency Queue — Sent Directly to Admin Operations for Immediate Worker Dispatch'
                : `Standby Radar — Searching verified ${booking.category?.name || ''} pros within 15 km`
              : booking.status === 'EN_ROUTE'
              ? 'Specialist On The Way — Live GPS Route'
              : booking.status === 'ARRIVED'
              ? 'Specialist at Doorstep'
              : 'Service Location & Live Tracking'}
          </div>
          {trackedLoc.atDoorstep ? (
            <span className="pill s-success" style={{ fontWeight: 800 }}>
              <HiOutlineCheckCircle /> {['OTP_VERIFIED', 'IN_PROGRESS'].includes(booking.status) ? 'Work In Progress · 0.00 km' : 'Arrived at Doorstep · 0.00 km'}
            </span>
          ) : etaMin != null && distanceKm != null && (
            <span className="pill s-success" style={{ fontWeight: 800 }}>
              <HiOutlineClock /> {distanceKm.toFixed(2)} km · ETA ~{etaMin} min
            </span>
          )}
        </div>

        <LocationMapPicker
          latitude={booking.latitude}
          longitude={booking.longitude}
          workerLocation={!isStandby && !isCompleted && booking.status !== 'CANCELLED' ? trackedLoc.workerPosition : null}
          height="280px"
          interactive={false}
          radarMode={isStandby}
          showRouteLine={Boolean(trackedLoc.workerPosition && !trackedLoc.atDoorstep && !isStandby && !isCompleted && booking.status !== 'CANCELLED')}
          customerLabel="Your House"
          workerLabel={
            ['OTP_VERIFIED', 'IN_PROGRESS'].includes(booking.status)
              ? 'Worker (Working Here)'
              : booking.status === 'ARRIVED'
              ? 'Worker (At Doorstep)'
              : 'Worker (Live)'
          }
        />

        {!isStandby && booking.assignedWorker && !trackedLoc.workerPosition && !isCompleted && booking.status !== 'CANCELLED' && (
          <div style={{ marginTop: '10px', fontSize: '0.82rem', color: '#92400e', background: '#fffbeb', padding: '8px 12px', borderRadius: '8px', border: '1px solid #fde68a' }}>
            Live worker GPS signal temporarily unavailable — your booking remains active.
          </div>
        )}

        <div style={{ marginTop: '10px', fontSize: '0.84rem', color: '#475569' }}>
          <strong>Service Address:</strong> {booking.address}
        </div>
      </div>

      {/* Doorstep Entry Start OTP Card */}
      {booking.status !== 'CANCELLED' && !isCompleted && (
        <div
          className="sc-card"
          style={{
            padding: '18px 20px',
            marginBottom: '16px',
            borderRadius: '18px',
            background: isArrived ? '#eff6ff' : isInProgress ? '#f0fdf4' : '#f8fafc',
            border: `1.5px solid ${isArrived ? '#93c5fd' : isInProgress ? '#86efac' : '#e2e8f0'}`,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
            <div>
              <div style={{ fontSize: '0.75rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em', color: isArrived ? '#1d4ed8' : isInProgress ? '#15803d' : '#64748b' }}>
                <HiOutlineKey style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                Doorstep Entry Start OTP
              </div>
              {isStandby && (
                <div style={{ fontWeight: 700, marginTop: '4px', color: '#475569' }}>
                  Locked — Awaiting Specialist Acceptance
                </div>
              )}
              {['ACCEPTED', 'CONFIRMED', 'ASSIGNED', 'EN_ROUTE'].includes(booking.status) && (
                <div style={{ fontWeight: 700, marginTop: '4px', color: '#334155' }}>
                  Locked until specialist arrives at your doorstep (generated automatically on arrival).
                </div>
              )}
              {isArrived && (
                <div style={{ marginTop: '6px' }}>
                  <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#1e3a8a', marginBottom: '4px' }}>
                    SPECIALIST AT DOORSTEP — SHARE START OTP:
                  </div>
                  <div style={{ fontSize: '1.8rem', fontWeight: 900, letterSpacing: '0.28em', color: '#1e40af' }}>
                    {booking.otpRecord?.otp || '----'}
                  </div>
                </div>
              )}
              {isInProgress && (
                <div style={{ fontWeight: 800, marginTop: '4px', color: '#166534' }}>
                  <HiOutlineCheckCircle style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                  Doorstep Entry Authorized! Service work is in progress.
                </div>
              )}
            </div>
            {isArrived && (
              <button type="button" disabled={busy} onClick={handleRegenerateOtp} className="btn btn-outline btn-sm">
                Regenerate OTP
              </button>
            )}
          </div>
        </div>
      )}

      {/* Assigned Worker Info */}
      {booking.assignedWorker && (
        <div className="sc-card" style={{ padding: '18px 20px', marginBottom: '16px', borderRadius: '18px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
            <div>
              <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Assigned Specialist</div>
              <div style={{ fontSize: '1.08rem', fontWeight: 800 }}>
                {booking.assignedWorker.user?.fullName} ({booking.assignedWorker.workerCode})
              </div>
              <div style={{ fontSize: '0.84rem', color: '#475569' }}>
                Rating: ★ {Number(booking.assignedWorker.ratingAvg || 5).toFixed(1)} · Completed Jobs: {booking.assignedWorker.completedBookingsCount || 0}
              </div>
            </div>
            {booking.assignedWorker.user?.phone ? (
              <span className="pill s-success" style={{ fontWeight: 700 }}>
                <HiOutlinePhone /> {booking.assignedWorker.user.phone}
              </span>
            ) : (
              <span className="pill s-neutral">Contact unlocks on arrival / deposit</span>
            )}
          </div>
          {booking.supervisedJunior && (
            <div style={{ marginTop: '12px', padding: '10px 12px', borderRadius: '12px', background: '#eff6ff', border: '1px solid #bfdbfe', fontSize: '0.84rem', color: '#1e3a8a' }}>
              <strong>Accompanying Certified Junior Companion:</strong>{' '}
              {booking.supervisedJunior.user?.fullName || 'Certified Junior'}{' '}
              {booking.supervisedJunior.workerCode ? `(${booking.supervisedJunior.workerCode})` : ''} — Assisting your Senior Specialist on site under supervised training.
            </div>
          )}
        </div>
      )}

      {/* Pending Extra-Work Quotation */}
      {pendingQuote && (
        <div className="sc-card" style={{ padding: '20px', marginBottom: '16px', borderRadius: '18px', border: '2px solid #f59e0b', background: '#fffbeb' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 800, color: '#92400e', fontSize: '1rem', marginBottom: '8px' }}>
            <HiOutlineExclamationTriangle /> Extra-Work Quotation Approval (v{pendingQuote.version})
          </div>
          <p style={{ fontSize: '0.88rem', color: '#78350f', marginBottom: '10px' }}>
            <strong>Reason:</strong> {pendingQuote.reason}
          </p>
          <div style={{ background: '#ffffff', borderRadius: '10px', padding: '10px 14px', border: '1px solid #fde68a', marginBottom: '12px' }}>
            {(pendingQuote.items || []).map((it, idx) => (
              <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.86rem', padding: '4px 0' }}>
                <span>{it.label} ({it.category})</span>
                <strong>₹{it.amount}</strong>
              </div>
            ))}
            <div style={{ borderTop: '1px solid #e2e8f0', marginTop: '6px', paddingTop: '6px', display: 'flex', justifyContent: 'space-between', fontWeight: 800 }}>
              <span>Extra Amount (+₹{pendingQuote.extraAmount}) · Revised Total</span>
              <span>₹{pendingQuote.revisedTotal}</span>
            </div>
          </div>
          <div style={{ fontSize: '0.8rem', color: '#991b1b', marginBottom: '10px' }}>
            Note: Declining this quotation cancels the booking and charges a mandatory <strong>₹199 Platform Visiting Fee</strong>.
          </div>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <button type="button" disabled={busy} onClick={() => handleQuoteDecision(pendingQuote.id, 'APPROVED')} className="btn btn-primary">
              Approve Quotation (₹{pendingQuote.revisedTotal})
            </button>
            <button type="button" disabled={busy} onClick={() => handleQuoteDecision(pendingQuote.id, 'REJECTED')} className="btn btn-outline" style={{ borderColor: '#dc2626', color: '#b91c1c' }}>
              Decline & Pay ₹199 Visiting Fee
            </button>
          </div>
        </div>
      )}

      {/* Mandatory Visiting Fee Settlement if Wallet Balance Was Insufficient */}
      {(isVisitingFeeDue || duePendingInfo) && (
        <div className="sc-card" style={{ padding: '20px', marginBottom: '16px', borderRadius: '18px', border: '2px solid #dc2626', background: '#fef2f2' }}>
          <h3 style={{ margin: '0 0 6px 0', color: '#991b1b' }}>₹199 Platform Visiting Fee Payment Required</h3>
          <p style={{ fontSize: '0.88rem', color: '#7f1d1d', marginBottom: '12px' }}>
            Remaining visiting fee due: <strong>₹{duePendingInfo?.pendingDue || booking.visitingFeeAmount || 199}</strong>. Please settle now via UPI or Card to unlock new bookings.
          </p>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <button type="button" disabled={busy} onClick={() => handleSettleVisitingDue('UPI_DEMO')} className="btn btn-primary">
              Pay Visiting Fee via UPI
            </button>
            <button type="button" disabled={busy} onClick={() => handleSettleVisitingDue('CARD_DEMO')} className="btn btn-outline">
              Pay Visiting Fee via Card
            </button>
          </div>
        </div>
      )}

      {/* Verified Proof of Work */}
      {(booking.proofs || []).length > 0 && (
        <div className="sc-card" style={{ padding: '18px 20px', marginBottom: '16px', borderRadius: '18px' }}>
          <h3 style={{ margin: '0 0 12px 0', fontSize: '1rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <HiOutlineCamera /> Verified Proof of Work ({booking.proofs.length})
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '12px' }}>
            {booking.proofs.map((pf) => (
              <div key={pf.id} style={{ border: '1px solid #e2e8f0', borderRadius: '10px', overflow: 'hidden', background: '#f8fafc' }}>
                <img src={pf.imageUrl} alt={pf.stage} style={{ width: '100%', height: '130px', objectFit: 'cover' }} />
                <div style={{ padding: '8px 10px', fontSize: '0.76rem' }}>
                  <strong>{pf.stage.replace('_', ' ')}</strong>
                  {pf.caption && <div style={{ color: '#64748b' }}>{pf.caption}</div>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* NO_WORKER_FOUND Conversion */}
      {booking.status === 'NO_WORKER_FOUND' && (
        <div className="sc-card" style={{ padding: '20px', marginBottom: '16px', borderRadius: '18px', border: '1px solid #fecaca', background: '#fef2f2' }}>
          <h3 style={{ margin: '0 0 6px 0', color: '#991b1b' }}>No Nearby Specialist Accepted in Time</h3>
          <p style={{ fontSize: '0.88rem', color: '#7f1d1d', marginBottom: '12px' }}>
            You can convert this request to a scheduled <strong>ADVANCE</strong> booking for tomorrow or any upcoming slot.
          </p>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
            <input type="datetime-local" className="form-input" style={{ maxWidth: '240px' }} value={convertDate} onChange={(e) => setConvertDate(e.target.value)} />
            <button type="button" disabled={busy} onClick={handleConvertAdvance} className="btn btn-primary">
              Schedule as ADVANCE Booking
            </button>
          </div>
        </div>
      )}

      {/* Payment & Review Actions */}
      <div className="sc-card" style={{ padding: '20px', borderRadius: '18px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <div style={{ fontSize: '0.82rem', color: '#64748b', fontWeight: 700 }}>Bill Summary</div>
            <div style={{ fontSize: '1.25rem', fontWeight: 900 }}>
              Total: ₹{booking.totalAmount}
              {booking.tipAmount > 0 ? ` (+₹${booking.tipAmount} Tip)` : ''}
            </div>
            <div style={{ fontSize: '0.82rem', color: '#475569' }}>
              Payment Status: <strong>{booking.paymentStatus}</strong> · Paid: ₹{booking.depositPaid || 0}
              {booking.couponCode && booking.discountAmount > 0 ? (
                <span style={{ marginLeft: '8px', color: '#166534', fontWeight: 700 }}>
                  · Coupon {booking.couponCode} (-₹{booking.discountAmount})
                </span>
              ) : null}
            </div>
          </div>

          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
            {booking.status === 'AWAITING_PAYMENT' && (
              <button type="button" disabled={busy} onClick={() => handlePaySettlement('ONLINE_DEMO')} className="btn btn-primary">
                Pay ADVANCE Deposit (₹{booking.depositRequired})
              </button>
            )}

            {isCompleted && balanceDue > 0 && booking.paymentStatus !== 'PAID' && booking.paymentStatus !== 'CASH_COLLECTED' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', alignItems: 'flex-end' }}>
                {!booking.couponCode && (
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                    <input
                      type="text"
                      className="form-input"
                      style={{ width: '165px', textTransform: 'uppercase' }}
                      placeholder="Promo / Coupon Code"
                      value={couponInput}
                      disabled={Boolean(appliedCoupon) || applyingCoupon}
                      onChange={(e) => {
                        setCouponInput(e.target.value.toUpperCase());
                        setCouponError('');
                      }}
                    />
                    {appliedCoupon ? (
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => {
                          setAppliedCoupon(null);
                          setCouponInput('');
                          setCouponError('');
                        }}
                      >
                        Remove ({appliedCoupon.couponCode}: -₹{appliedCoupon.discountAmount})
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={applyingCoupon || !couponInput.trim()}
                        onClick={handleApplyCoupon}
                      >
                        {applyingCoupon ? 'Checking...' : 'Apply'}
                      </button>
                    )}
                  </div>
                )}
                {couponError && (
                  <div style={{ fontSize: '0.76rem', color: '#b91c1c', fontWeight: 600 }}>{couponError}</div>
                )}
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                  <select className="form-input" style={{ width: 'auto' }} value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
                    <option value="WALLET_DEMO">ServeCircle Wallet</option>
                    <option value="UPI_DEMO">UPI</option>
                    <option value="CARD_DEMO">Card</option>
                    <option value="CASH_DEMO">Cash</option>
                  </select>
                  <button type="button" disabled={busy} onClick={() => handlePaySettlement(payMethod)} className="btn btn-primary">
                    Settle ₹{appliedCoupon ? appliedCoupon.finalPayableAmount : balanceDue}
                  </button>
                </div>
              </div>
            )}

            {isCompleted && (
              <button type="button" onClick={() => navigate(`/customer/review/${booking.id}`)} className="btn btn-primary">
                <HiOutlineSparkles /> Service Complete — Review & Tax Invoice
              </button>
            )}

            {['SEARCHING', 'PENDING_WORKER_ACCEPTANCE', 'AWAITING_PAYMENT', 'ACCEPTED', 'CONFIRMED', 'EN_ROUTE', 'ARRIVED'].includes(booking.status) && (
              <button type="button" disabled={busy} onClick={handleCancel} className="btn btn-outline" style={{ borderColor: '#dc2626', color: '#b91c1c' }}>
                {booking.status === 'ARRIVED' && !booking.isEmergency ? 'Cancel (₹199 Arrival Fee)' : 'Cancel Booking'}
              </button>
            )}
          </div>
        </div>

        {/* In-App Protection & ServePoints Hook */}
        {['ARRIVED', 'OTP_VERIFIED', 'IN_PROGRESS', 'COMPLETED'].includes(booking.status) && (
          <div style={{ marginTop: '14px', padding: '12px 14px', borderRadius: '12px', background: '#ecfdf5', border: '1px solid #86efac', fontSize: '0.82rem', color: '#166534' }}>
            <strong>ServeCircle Protection Hook:</strong> Complete &amp; pay in-app to unlock{' '}
            <strong>7–15 Day Free Rework Warranty + ₹10,000 Damage Cover + 5% ServePoints Cashback</strong>.
            Direct cash deals outside the app void all warranty and cashback benefits.
          </div>
        )}

        {/* Active Warranty & Claim Card */}
        {booking.warranty && (
          <div style={{ marginTop: '14px', padding: '14px 16px', borderRadius: '14px', background: '#f0fdf4', border: '1px solid #86efac' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <div>
                <div style={{ fontWeight: 800, color: '#166534', fontSize: '0.94rem' }}>
                  🛡️ {booking.warranty.warrantyDays}-Day Rework Warranty &amp; ₹{(booking.warranty.damageCoverLimitInr || 10000).toLocaleString('en-IN')} Damage Cover ({booking.warranty.status})
                </div>
                <div style={{ fontSize: '0.8rem', color: '#15803d', marginTop: '2px' }}>
                  Valid until {new Date(booking.warranty.expiresAt).toLocaleDateString('en-IN')} · Earned {booking.warranty.cashbackPointsAwarded || 0} ServePoints
                </div>
              </div>
              {booking.warranty.status === 'ACTIVE' && new Date(booking.warranty.expiresAt) > new Date() && (
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setClaimOpen((v) => !v)}>
                  {claimOpen ? 'Close Claim Form' : 'Claim Free Rework / Damage Cover'}
                </button>
              )}
            </div>

            {claimOpen && (
              <form onSubmit={handleWarrantyClaim} style={{ marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <select className="form-input" style={{ maxWidth: '220px' }} value={claimType} onChange={(e) => setClaimType(e.target.value)}>
                    <option value="REWORK">Free Rework (₹0)</option>
                    <option value="DAMAGE_COVER">Damage Cover Claim</option>
                  </select>
                  {claimType === 'DAMAGE_COVER' && (
                    <input
                      type="number"
                      min="1"
                      max={booking.warranty.damageCoverLimitInr || 10000}
                      className="form-input"
                      style={{ maxWidth: '180px' }}
                      placeholder="Claim amount (₹)"
                      value={claimAmount}
                      onChange={(e) => setClaimAmount(e.target.value)}
                    />
                  )}
                </div>
                <textarea
                  className="form-input"
                  rows={2}
                  placeholder="Describe the rework issue or accidental damage..."
                  value={claimDesc}
                  onChange={(e) => setClaimDesc(e.target.value)}
                  required
                />
                <div>
                  <button type="submit" disabled={busy} className="btn btn-primary btn-sm">
                    Submit Warranty Claim
                  </button>
                </div>
              </form>
            )}

            {(booking.warranty.claims || []).length > 0 && (
              <div style={{ marginTop: '10px', fontSize: '0.8rem', color: '#1e293b' }}>
                <strong>Claims ({booking.warranty.claims.length}):</strong>{' '}
                {booking.warranty.claims.map((c) => `${c.claimCode} (${c.claimType} · ${c.status})`).join(' | ')}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
