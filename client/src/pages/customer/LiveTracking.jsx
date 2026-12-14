import { useEffect, useMemo, useRef, useState } from 'react';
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
import { AlertBanner, BookingTimeline, ConfirmDialog, RatingStars, SkeletonDetail, StatusPill } from '../../components/ui';
import '../Dashboard.css';
import './CustomerPages.css';

const STEPPER_STAGES = [
  { key: 'CONFIRMED', label: 'Confirmed' },
  { key: 'EN_ROUTE', label: 'On the way' },
  { key: 'ARRIVED', label: 'Arrived' },
  { key: 'IN_PROGRESS', label: 'Work In Progress' },
  { key: 'PAYMENT', label: 'Payment' },
  { key: 'CLOSED', label: 'Service Done' },
];

function getStageIndex(status, isPaymentSettled = false) {
  if (['ACCEPTED', 'CONFIRMED', 'ASSIGNED'].includes(status)) return 0;
  if (status === 'EN_ROUTE') return 1;
  if (status === 'ARRIVED') return 2;
  if (['OTP_VERIFIED', 'IN_PROGRESS'].includes(status)) return 3;
  if (status === 'COMPLETED' && !isPaymentSettled) return 4;
  if (status === 'CLOSED' || isPaymentSettled) return 5;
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
  const redirectedToRatingRef = useRef(false);
  const sawUnpaidRef = useRef(false);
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
      if (target && target.status !== 'CLOSED' && !['PAID', 'CASH_COLLECTED'].includes(target.paymentStatus)) {
        sawUnpaidRef.current = true;
      }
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
    const u4 = subscribeRealtimeEvent('booking:payment_updated', async (p) => {
      if (!p?.bookingId || p.bookingId === booking.id) {
        await loadBooking();
        const isDone =
          p?.status === 'CLOSED' ||
          ['PAID', 'CASH_COLLECTED'].includes(p?.paymentStatus) ||
          Boolean(p?.serviceDone);
        if (isDone && !redirectedToRatingRef.current) {
          redirectedToRatingRef.current = true;
          playAlertSound('important');
          triggerAlertVibration('NORMAL');
          showToast(p?.message || 'Payment Done! Service is now completed.');
          setTimeout(() => {
            navigate(`/customer/review/${booking.id}?paid=1`);
          }, 900);
        }
      }
    });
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
      if (res?.booking?.status === 'CLOSED' || ['PAID', 'CASH_COLLECTED'].includes(res?.booking?.paymentStatus)) {
        playAlertSound('important');
        triggerAlertVibration('NORMAL');
        showToast('Payment Done! Service is now completed.');
        if (!redirectedToRatingRef.current) {
          redirectedToRatingRef.current = true;
          setTimeout(() => {
            navigate(`/customer/review/${booking.id}?paid=1`);
          }, 900);
        }
      } else {
        showToast(res.message || 'Payment updated!');
      }
    } catch (err) {
      showToast(err.message || 'Payment failed');
    } finally {
      setBusy(false);
    }
  };

  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);

  const executeCancel = async () => {
    if (!booking) return;
    setCancelConfirmOpen(false);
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

  const handleCancel = () => {
    if (!booking) return;
    if (booking.status === 'ARRIVED' && !booking.isEmergency) {
      setCancelConfirmOpen(true);
      return;
    }
    executeCancel();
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
        <div className="gl gl-static" style={{ padding: '32px', textAlign: 'center', borderRadius: '26px' }}>
          <h2 style={{ marginBottom: '8px', color: 'var(--navy, #0B1E4F)' }}>No Active Booking Found</h2>
          <p style={{ color: 'var(--ink-2, #4E5F85)', marginBottom: '18px' }}>{error || 'Create a booking to track your specialist live.'}</p>
          <Link to="/customer/book" className="pb" style={{ textDecoration: 'none' }}>Book a Service</Link>
        </div>
      </div>
    );
  }

  const isPaymentSettled =
    booking.status === 'CLOSED' || ['PAID', 'CASH_COLLECTED'].includes(booking.paymentStatus);
  const isWorkFinishedAwaitingPayment = booking.status === 'COMPLETED' && !isPaymentSettled;
  const isServiceDone = isPaymentSettled;
  const stageIdx = getStageIndex(booking.status, isPaymentSettled);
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
      <ConfirmDialog
        open={cancelConfirmOpen}
        tone="rd"
        busy={busy}
        title="Confirm Doorstep Cancellation"
        message="Worker has already arrived at your doorstep. Cancelling now charges a compulsory ₹199 Arrival/Visiting Fee (auto-adjusted from your Wallet or added to Pending Due)."
        confirmLabel="Cancel & Pay ₹199 Fee"
        cancelLabel="Keep Booking"
        onConfirm={executeCancel}
        onCancel={() => setCancelConfirmOpen(false)}
      />

      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <Link to="/customer/bookings" className="sb gl sm sz-s" style={{ marginBottom: '8px', textDecoration: 'none' }}>
            <HiOutlineArrowLeft /> Back to My Bookings
          </Link>
          <h1 className="page-title" style={{ marginTop: '4px' }}>{booking.service?.name || 'Service Live Tracking'}</h1>
          <p className="page-subtitle">
            Booking <strong>{booking.bookingCode}</strong> · Mode: <strong>{booking.bookingMode}</strong> · Payment: <strong>{booking.preferredPaymentMode?.replace('_DEMO', '')}</strong>
          </p>
        </div>
        <StatusPill
          status={isWorkFinishedAwaitingPayment ? 'AWAITING_PAYMENT' : booking.status}
          label={`${booking.isEmergency ? 'EMERGENCY · ' : ''}${
            booking.subStatus === 'cancelled_visiting_fee'
              ? 'CANCELLED (VISITING FEE)'
              : booking.subStatus === 'cancelled_arrival_fee'
              ? 'CANCELLED (ARRIVAL FEE)'
              : isWorkFinishedAwaitingPayment
              ? booking.paymentStatus === 'CASH_PENDING'
                ? 'WORK DONE · CONFIRM CASH'
                : 'WORK DONE · PAYMENT PENDING'
              : isServiceDone
              ? 'SERVICE DONE · PAID'
              : booking.status
          }`}
        />
      </div>

      {toast && (
        <div className="tc" style={{ top: '24px' }}>
          <div className="gl ts show" role="status">
            <span className="dt inf" />
            <span>{toast}</span>
          </div>
        </div>
      )}

      {booking.isEmergency && isStandby && (
        <div style={{ marginBottom: '16px' }}>
          <AlertBanner
            tone="er"
            title="Emergency Request Sent Directly to Admin Hub"
            message="Admin is viewing live details & location of related workers and will dispatch the nearest specialist right away."
            action={
              <a href="tel:112" className="pb sos sz-s" style={{ textDecoration: 'none' }}>
                Dial 112
              </a>
            }
          />
        </div>
      )}

      {/* Template Booking Timeline Stepper */}
      {stageIdx >= 0 && (
        <div className="gl gl-static" style={{ padding: '18px 20px', marginBottom: '16px', borderRadius: '24px' }}>
          <BookingTimeline
            steps={STEPPER_STAGES}
            currentIndex={isServiceDone ? STEPPER_STAGES.length : stageIdx}
          />
        </div>
      )}

      {isWorkFinishedAwaitingPayment && (
        <div style={{ marginBottom: '16px' }}>
          <AlertBanner
            tone="wn"
            title={
              booking.paymentStatus === 'CASH_PENDING'
                ? `Cash Payment Selected (₹${balanceDue}) — Waiting for Specialist Confirmation`
                : `Work Finished — Complete Payment (₹${balanceDue}) to Finish Service`
            }
            message={
              booking.paymentStatus === 'CASH_PENDING'
                ? 'Please pay cash directly to the specialist. Once they confirm receipt, both sides will receive the Payment Done notification and the service will be marked Done.'
                : 'Your specialist has finished the work! Complete payment below to mark the service Done and proceed to the optional rating page.'
            }
          />
        </div>
      )}

      {/* Map + ETA Banner */}
      <div className="gl gl-static" style={{ padding: '18px', marginBottom: '16px', borderRadius: '26px' }}>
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
          className={`gl gl-static ${isArrived ? 'al inf' : isInProgress ? 'al ok' : ''}`}
          style={{ padding: '18px 20px', marginBottom: '16px', borderRadius: '24px', display: 'block' }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
            <div>
              <div style={{ fontSize: '0.75rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em', color: isArrived ? 'var(--primary, #1646D6)' : isInProgress ? '#1F6A4A' : 'var(--ink-2, #4E5F85)' }}>
                <HiOutlineKey style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                Doorstep Entry Start OTP
              </div>
              {isStandby && (
                <div style={{ fontWeight: 700, marginTop: '4px', color: 'var(--ink-2, #4E5F85)' }}>
                  Locked — Awaiting Specialist Acceptance
                </div>
              )}
              {['ACCEPTED', 'CONFIRMED', 'ASSIGNED', 'EN_ROUTE'].includes(booking.status) && (
                <div style={{ fontWeight: 700, marginTop: '4px', color: 'var(--navy, #0B1E4F)' }}>
                  Locked until specialist arrives at your doorstep (generated automatically on arrival).
                </div>
              )}
              {isArrived && (
                <div style={{ marginTop: '6px' }}>
                  <div style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--navy, #0B1E4F)', marginBottom: '6px' }}>
                    SPECIALIST AT DOORSTEP — SHARE START OTP:
                  </div>
                  <div className="otp" style={{ fontSize: '1.85rem', fontWeight: 900, letterSpacing: '0.28em', color: 'var(--primary, #1646D6)' }}>
                    {booking.otpRecord?.otp || '----'}
                  </div>
                </div>
              )}
              {isInProgress && (
                <div style={{ fontWeight: 800, marginTop: '4px', color: '#1F6A4A' }}>
                  <HiOutlineCheckCircle style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                  Doorstep Entry Authorized! Service work is in progress.
                </div>
              )}
            </div>
            {isArrived && (
              <button type="button" disabled={busy} onClick={handleRegenerateOtp} className="sb gl sm sz-s">
                Regenerate OTP
              </button>
            )}
          </div>
        </div>
      )}

      {/* Assigned Worker Card (.av + Verified Shield + RatingStars) */}
      {booking.assignedWorker && (
        <div className="gl gl-static" style={{ padding: '18px 20px', marginBottom: '16px', borderRadius: '24px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
              <div className="av">
                {(booking.assignedWorker.user?.fullName || 'P').charAt(0).toUpperCase()}
                <span className="bd" title="ServeCircle Verified">
                  <HiOutlineShieldCheck size={12} />
                </span>
              </div>
              <div>
                <div style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--ink-2, #4E5F85)', textTransform: 'uppercase' }}>Assigned Specialist</div>
                <div style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--navy, #0B1E4F)' }}>
                  {booking.assignedWorker.user?.fullName} ({booking.assignedWorker.workerCode})
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginTop: '2px' }}>
                  <RatingStars rating={Number(booking.assignedWorker.ratingAvg || 5)} showValue />
                  <span style={{ fontSize: '0.8rem', color: 'var(--ink-2, #4E5F85)' }}>
                    · {booking.assignedWorker.completedBookingsCount || 0} Jobs
                  </span>
                </div>
              </div>
            </div>
            {booking.assignedWorker.user?.phone ? (
              <a href={`tel:${booking.assignedWorker.user.phone}`} className="sb gl sm sz-s" style={{ textDecoration: 'none' }}>
                <HiOutlinePhone /> {booking.assignedWorker.user.phone}
              </a>
            ) : (
              <StatusPill tone="sl" label="Contact unlocks on arrival / deposit" />
            )}
          </div>
        </div>
      )}

      {/* Pending Extra-Work Quotation */}
      {pendingQuote && (
        <div className="gl gl-static al wn" style={{ padding: '20px', marginBottom: '16px', borderRadius: '24px', display: 'block' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 800, color: '#9A5B13', fontSize: '1rem', marginBottom: '8px' }}>
            <HiOutlineExclamationTriangle /> Extra-Work Quotation Approval (v{pendingQuote.version})
          </div>
          <p style={{ fontSize: '0.88rem', color: '#78350F', marginBottom: '10px' }}>
            <strong>Reason:</strong> {pendingQuote.reason}
          </p>
          <div className="sk" style={{ borderRadius: '16px', padding: '12px 14px', marginBottom: '12px' }}>
            {(pendingQuote.items || []).map((it, idx) => (
              <div key={idx} className="rw" style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.86rem', padding: '6px 0' }}>
                <span>{it.label} ({it.category})</span>
                <strong>₹{it.amount}</strong>
              </div>
            ))}
            <div style={{ marginTop: '8px', paddingTop: '6px', display: 'flex', justifyContent: 'space-between', fontWeight: 800, color: 'var(--navy, #0B1E4F)' }}>
              <span>Extra Amount (+₹{pendingQuote.extraAmount}) · Revised Total</span>
              <span>₹{pendingQuote.revisedTotal}</span>
            </div>
          </div>
          <div style={{ fontSize: '0.8rem', color: '#991B1B', marginBottom: '12px' }}>
            Note: Declining this quotation cancels the booking and charges a mandatory <strong>₹199 Platform Visiting Fee</strong>.
          </div>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <button type="button" disabled={busy} onClick={() => handleQuoteDecision(pendingQuote.id, 'APPROVED')} className="pb gn">
              Approve Quotation (₹{pendingQuote.revisedTotal})
            </button>
            <button type="button" disabled={busy} onClick={() => handleQuoteDecision(pendingQuote.id, 'REJECTED')} className="pb rd">
              Decline &amp; Pay ₹199 Visiting Fee
            </button>
          </div>
        </div>
      )}

      {/* Mandatory Visiting Fee Settlement if Wallet Balance Was Insufficient */}
      {(isVisitingFeeDue || duePendingInfo) && (
        <div className="gl gl-static al er" style={{ padding: '20px', marginBottom: '16px', borderRadius: '24px', display: 'block' }}>
          <h3 style={{ margin: '0 0 6px 0', color: '#991B1B' }}>₹199 Platform Visiting Fee Payment Required</h3>
          <p style={{ fontSize: '0.88rem', color: '#7F1D1D', marginBottom: '12px' }}>
            Remaining visiting fee due: <strong>₹{duePendingInfo?.pendingDue || booking.visitingFeeAmount || 199}</strong>. Please settle now via UPI or Card to unlock new bookings.
          </p>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <button type="button" disabled={busy} onClick={() => handleSettleVisitingDue('UPI_DEMO')} className="pb sz-s">
              Pay Visiting Fee via UPI
            </button>
            <button type="button" disabled={busy} onClick={() => handleSettleVisitingDue('CARD_DEMO')} className="sb gl sm sz-s">
              Pay Visiting Fee via Card
            </button>
          </div>
        </div>
      )}

      {/* Verified Proof of Work */}
      {(booking.proofs || []).length > 0 && (
        <div className="gl gl-static" style={{ padding: '18px 20px', marginBottom: '16px', borderRadius: '24px' }}>
          <h3 style={{ margin: '0 0 12px 0', fontSize: '1rem', display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--navy, #0B1E4F)' }}>
            <HiOutlineCamera /> Verified Proof of Work ({booking.proofs.length})
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '12px' }}>
            {booking.proofs.map((pf) => (
              <div key={pf.id} className="sk" style={{ borderRadius: '16px', overflow: 'hidden' }}>
                <img src={pf.imageUrl} alt={pf.stage} style={{ width: '100%', height: '130px', objectFit: 'cover', display: 'block' }} />
                <div style={{ padding: '8px 10px', fontSize: '0.76rem' }}>
                  <strong>{pf.stage.replace('_', ' ')}</strong>
                  {pf.caption && <div style={{ color: 'var(--ink-2, #4E5F85)' }}>{pf.caption}</div>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* NO_WORKER_FOUND Conversion */}
      {booking.status === 'NO_WORKER_FOUND' && (
        <div className="gl gl-static al er" style={{ padding: '20px', marginBottom: '16px', borderRadius: '24px', display: 'block' }}>
          <h3 style={{ margin: '0 0 6px 0', color: '#991B1B' }}>No Nearby Specialist Accepted in Time</h3>
          <p style={{ fontSize: '0.88rem', color: '#7F1D1D', marginBottom: '12px' }}>
            You can convert this request to a scheduled <strong>ADVANCE</strong> booking for tomorrow or any upcoming slot.
          </p>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
            <input type="datetime-local" className="form-input" style={{ maxWidth: '240px' }} value={convertDate} onChange={(e) => setConvertDate(e.target.value)} />
            <button type="button" disabled={busy} onClick={handleConvertAdvance} className="pb sz-s">
              Schedule as ADVANCE Booking
            </button>
          </div>
        </div>
      )}

      {/* Payment & Review Actions */}
      <div className="gl gl-static" style={{ padding: '20px', borderRadius: '26px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <div style={{ fontSize: '0.82rem', color: 'var(--ink-2, #4E5F85)', fontWeight: 700 }}>Bill Summary</div>
            <div style={{ fontSize: '1.28rem', fontWeight: 900, color: 'var(--navy, #0B1E4F)' }}>
              Total: ₹{booking.totalAmount}
              {booking.tipAmount > 0 ? ` (+₹${booking.tipAmount} Tip)` : ''}
            </div>
            <div style={{ fontSize: '0.82rem', color: 'var(--ink-2, #4E5F85)' }}>
              Payment Status: <strong>{booking.paymentStatus}</strong> · Paid: ₹{booking.depositPaid || 0}
              {booking.couponCode && booking.discountAmount > 0 ? (
                <span style={{ marginLeft: '8px', color: '#1F6A4A', fontWeight: 700 }}>
                  · Coupon {booking.couponCode} (-₹{booking.discountAmount})
                </span>
              ) : null}
            </div>
          </div>

          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
            {booking.status === 'AWAITING_PAYMENT' && (
              <button type="button" disabled={busy} onClick={() => handlePaySettlement('ONLINE_DEMO')} className="pb">
                Pay ADVANCE Deposit (₹{booking.depositRequired})
              </button>
            )}

            {isCompleted && balanceDue > 0 && booking.paymentStatus !== 'PAID' && booking.paymentStatus !== 'CASH_COLLECTED' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', alignItems: 'flex-end' }}>
                {!booking.couponCode && (
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                    <div className="fw sk" style={{ height: '42px', width: '175px' }}>
                      <input
                        type="text"
                        className="fld"
                        style={{ textTransform: 'uppercase' }}
                        placeholder="Promo Code"
                        value={couponInput}
                        disabled={Boolean(appliedCoupon) || applyingCoupon}
                        onChange={(e) => {
                          setCouponInput(e.target.value.toUpperCase());
                          setCouponError('');
                        }}
                      />
                    </div>
                    {appliedCoupon ? (
                      <button
                        type="button"
                        className="sb gl sm sz-s"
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
                        className="sb gl sm sz-s"
                        disabled={applyingCoupon || !couponInput.trim()}
                        onClick={handleApplyCoupon}
                      >
                        {applyingCoupon ? 'Checking...' : 'Apply'}
                      </button>
                    )}
                  </div>
                )}
                {couponError && (
                  <div style={{ fontSize: '0.76rem', color: '#C2423D', fontWeight: 700 }}>{couponError}</div>
                )}
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                  <select className="form-input" style={{ width: 'auto' }} value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
                    <option value="WALLET_DEMO">ServeCircle Wallet</option>
                    <option value="UPI_DEMO">UPI</option>
                    <option value="CARD_DEMO">Card</option>
                    <option value="CASH_DEMO">Cash</option>
                  </select>
                  <button type="button" disabled={busy} onClick={() => handlePaySettlement(payMethod)} className="pb sz-s">
                    Settle ₹{appliedCoupon ? appliedCoupon.finalPayableAmount : balanceDue}
                  </button>
                </div>
              </div>
            )}

            {isServiceDone && (
              <button type="button" onClick={() => navigate(`/customer/review/${booking.id}`)} className="pb">
                <HiOutlineSparkles /> Service Done — Rate Specialist (Optional) &amp; Tax Invoice
              </button>
            )}

            {['SEARCHING', 'PENDING_WORKER_ACCEPTANCE', 'AWAITING_PAYMENT', 'ACCEPTED', 'CONFIRMED', 'EN_ROUTE', 'ARRIVED'].includes(booking.status) && (
              <button type="button" disabled={busy} onClick={handleCancel} className="pb rd sz-s">
                {booking.status === 'ARRIVED' && !booking.isEmergency ? 'Cancel (₹199 Arrival Fee)' : 'Cancel Booking'}
              </button>
            )}
          </div>
        </div>

        {/* In-App Protection & ServePoints Hook */}
        {['ARRIVED', 'OTP_VERIFIED', 'IN_PROGRESS', 'COMPLETED'].includes(booking.status) && (
          <div style={{ marginTop: '14px' }}>
            <AlertBanner
              tone="ok"
              title="ServeCircle Protection Hook"
              message="Complete & pay in-app to unlock 7–15 Day Free Rework Warranty + ₹10,000 Damage Cover + 5% ServePoints Cashback. Direct cash deals outside the app void all warranty and cashback benefits."
            />
          </div>
        )}

        {/* Active Warranty & Claim Card */}
        {booking.warranty && (
          <div className="gl gl-static al ok" style={{ marginTop: '14px', padding: '16px', borderRadius: '20px', display: 'block' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <div>
                <div style={{ fontWeight: 800, color: '#1F6A4A', fontSize: '0.94rem' }}>
                  <HiOutlineShieldCheck style={{ verticalAlign: 'middle', marginRight: '5px' }} />
                  {booking.warranty.warrantyDays}-Day Rework Warranty &amp; ₹{(booking.warranty.damageCoverLimitInr || 10000).toLocaleString('en-IN')} Damage Cover ({booking.warranty.status})
                </div>
                <div style={{ fontSize: '0.8rem', color: '#1F6A4A', marginTop: '2px' }}>
                  Valid until {new Date(booking.warranty.expiresAt).toLocaleDateString('en-IN')} · Earned {booking.warranty.cashbackPointsAwarded || 0} ServePoints
                </div>
              </div>
              {booking.warranty.status === 'ACTIVE' && new Date(booking.warranty.expiresAt) > new Date() && (
                <button type="button" className="sb gl sm sz-s" onClick={() => setClaimOpen((v) => !v)}>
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
                  <button type="submit" disabled={busy} className="pb sz-s">
                    Submit Warranty Claim
                  </button>
                </div>
              </form>
            )}

            {(booking.warranty.claims || []).length > 0 && (
              <div style={{ marginTop: '10px', fontSize: '0.8rem', color: 'var(--navy, #0B1E4F)' }}>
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
