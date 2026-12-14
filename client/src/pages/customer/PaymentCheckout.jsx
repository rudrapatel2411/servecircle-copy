import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  HiOutlineArrowLeft,
  HiOutlineArrowRight,
  HiOutlineBanknotes,
  HiOutlineCheckCircle,
  HiOutlineCreditCard,
  HiOutlineDocumentText,
  HiOutlineLockClosed,
  HiOutlineQrCode,
  HiOutlineShieldCheck,
  HiOutlineTag,
  HiOutlineWallet,
} from 'react-icons/hi2';
import {
  fetchBookingInvoice,
  fetchCustomerBookingById,
  fetchMyWallet,
  processBookingDemoPayment,
  settleWalletDue,
  validateBookingCoupon,
} from '../../utils/bookingApi';
import InvoiceReceipt from '../../components/InvoiceReceipt';
import { SkeletonDetail } from '../../components/ui';
import '../Dashboard.css';
import './CustomerPages.css';
import './PaymentCheckout.css';

const UPI_APPS = [
  { id: 'gpay', label: 'Google Pay' },
  { id: 'phonepe', label: 'PhonePe' },
  { id: 'paytm', label: 'Paytm' },
  { id: 'bhim', label: 'BHIM UPI' },
];

function formatCardNumberInput(raw) {
  const digits = String(raw || '').replace(/\D/g, '').slice(0, 16);
  return digits.replace(/(.{4})/g, '$1 ').trim();
}

function formatExpiryInput(raw) {
  const digits = String(raw || '').replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

function methodDisplayName(method, selectedUpiApp) {
  if (method === 'UPI_DEMO') {
    const appLabel = UPI_APPS.find((a) => a.id === selectedUpiApp)?.label || 'UPI';
    return `${appLabel} (UPI)`;
  }
  if (method === 'CARD_DEMO') return 'Credit / Debit Card';
  if (method === 'WALLET_DEMO') return 'ServeCircle Wallet';
  if (method === 'CASH_DEMO') return 'Cash at Doorstep';
  return 'Online Payment';
}

export default function PaymentCheckout() {
  const { bookingId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const isVisitingFeeMode = bookingId === 'visiting-fee';
  const linkedBookingId = searchParams.get('bookingId') || undefined;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [booking, setBooking] = useState(null);
  const [wallet, setWallet] = useState({ balance: 0, pendingDue: 0, servePoints: 0 });

  // Payment method state
  const [method, setMethod] = useState('UPI_DEMO');
  const [upiApp, setUpiApp] = useState('gpay');
  const [upiId, setUpiId] = useState('rahul.shah@oksbi');
  const [showQr, setShowQr] = useState(false);

  const [cardNumber, setCardNumber] = useState('4532 8910 2234 1094');
  const [cardExpiry, setCardExpiry] = useState('08/28');
  const [cardCvv, setCardCvv] = useState('482');
  const [cardHolder, setCardHolder] = useState('');

  // Promo code state
  const [couponCode, setCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponError, setCouponError] = useState('');

  // Processing & receipt state
  const [processing, setProcessing] = useState(false);
  const [paymentResult, setPaymentResult] = useState(null);
  const [invoiceDoc, setInvoiceDoc] = useState(null);
  const [invoiceBusy, setInvoiceBusy] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');

    Promise.all([
      isVisitingFeeMode ? Promise.resolve(null) : fetchCustomerBookingById(bookingId),
      fetchMyWallet().catch(() => ({ balance: 0, pendingDue: 0, servePoints: 0 })),
    ])
      .then(([b, w]) => {
        if (!active) return;
        setBooking(b);
        setWallet(w || { balance: 0, pendingDue: 0, servePoints: 0 });
        if (b?.customer?.fullName) {
          setCardHolder(b.customer.fullName);
        }
        if (b?.preferredPaymentMode && ['UPI_DEMO', 'CARD_DEMO', 'WALLET_DEMO', 'CASH_DEMO'].includes(b.preferredPaymentMode)) {
          const isAdvDeposit =
            b.bookingMode === 'ADVANCE' &&
            b.status === 'AWAITING_PAYMENT' &&
            Number(b.depositRequired || 0) > 0;
          setMethod(isAdvDeposit && b.preferredPaymentMode === 'CASH_DEMO' ? 'UPI_DEMO' : b.preferredPaymentMode);
        }
      })
      .catch((err) => {
        if (active) setError(err?.message || 'Unable to load payment details.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [bookingId, isVisitingFeeMode]);

  const paymentMeta = useMemo(() => {
    if (isVisitingFeeMode) {
      const due = Number(wallet?.pendingDue || 0);
      return {
        purposeLabel: 'Visiting & Inspection Fee Due',
        isAdvanceDeposit: false,
        allowCash: false,
        allowCoupon: false,
        payableNow: due,
        alreadyPaid: due <= 0,
      };
    }
    if (!booking) {
      return {
        purposeLabel: 'Service Payment',
        isAdvanceDeposit: false,
        allowCash: true,
        allowCoupon: false,
        payableNow: 0,
        alreadyPaid: false,
      };
    }

    const isCancelledVisitingFee =
      booking.status === 'CANCELLED' &&
      booking.paymentStatus !== 'PAID' &&
      Number(booking.visitingFeeAmount || 0) > 0;

    const isAdvanceDeposit =
      booking.bookingMode === 'ADVANCE' &&
      booking.status === 'AWAITING_PAYMENT' &&
      Number(booking.depositRequired || 0) > 0;

    if (isCancelledVisitingFee) {
      return {
        purposeLabel: 'Cancellation Visiting Fee',
        isAdvanceDeposit: false,
        allowCash: false,
        allowCoupon: false,
        payableNow: Number(booking.visitingFeeAmount || 199),
        alreadyPaid: false,
      };
    }

    if (isAdvanceDeposit) {
      return {
        purposeLabel: 'Advance Booking Confirmation Deposit',
        isAdvanceDeposit: true,
        allowCash: false,
        allowCoupon: false,
        payableNow: Math.max(0, Number(booking.depositRequired || 0) - Number(booking.depositPaid || 0)),
        alreadyPaid: booking.paymentStatus === 'DEPOSIT_PAID' || booking.paymentStatus === 'PAID',
      };
    }

    const baseDue = Math.max(0, Number(booking.totalAmount || 0) - Number(booking.depositPaid || 0));
    const finalPayable =
      appliedCoupon?.finalPayableAmount !== undefined
        ? Math.max(0, Number(appliedCoupon.finalPayableAmount))
        : baseDue;

    return {
      purposeLabel: 'Final Service Settlement',
      isAdvanceDeposit: false,
      allowCash: booking.status === 'COMPLETED',
      allowCoupon: booking.status === 'COMPLETED' && booking.paymentStatus !== 'PAID',
      payableNow: finalPayable,
      alreadyPaid: booking.paymentStatus === 'PAID' || booking.status === 'CLOSED',
    };
  }, [isVisitingFeeMode, booking, wallet, appliedCoupon]);

  const handleApplyCoupon = async (e) => {
    e.preventDefault();
    if (!couponCode.trim() || !booking?.id) return;
    setCouponBusy(true);
    setCouponError('');
    try {
      const res = await validateBookingCoupon(booking.id, couponCode.trim().toUpperCase());
      setAppliedCoupon(res);
    } catch (err) {
      setCouponError(err?.message || 'Invalid or expired promo code');
      setAppliedCoupon(null);
    } finally {
      setCouponBusy(false);
    }
  };

  const handleOpenInvoice = async (targetBookingId) => {
    if (!targetBookingId) return;
    setInvoiceBusy(true);
    try {
      const inv = await fetchBookingInvoice(targetBookingId);
      setInvoiceDoc(inv);
    } catch (err) {
      setError(err?.message || 'Could not load GST tax invoice.');
    } finally {
      setInvoiceBusy(false);
    }
  };

  const validateSelectedMethod = () => {
    if (method === 'UPI_DEMO' && !showQr) {
      const cleanUpi = upiId.trim();
      if (!cleanUpi.includes('@') || cleanUpi.length < 5) {
        return 'Enter a valid UPI ID (example: name@oksbi) or scan QR.';
      }
    }
    if (method === 'CARD_DEMO') {
      const digits = cardNumber.replace(/\D/g, '');
      if (digits.length < 16) return 'Enter a valid 16-digit card number.';
      if (!/^\d{2}\/\d{2}$/.test(cardExpiry)) return 'Enter card expiry in MM/YY format.';
      if (cardCvv.replace(/\D/g, '').length < 3) return 'Enter 3-digit CVV.';
    }
    if (method === 'WALLET_DEMO') {
      if (Number(wallet?.balance || 0) < paymentMeta.payableNow) {
        return `Insufficient wallet balance (₹${wallet?.balance || 0}). Top up Wallet or use UPI / Card.`;
      }
    }
    return '';
  };

  const handlePayNow = async () => {
    const validationErr = validateSelectedMethod();
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setError('');
    setProcessing(true);
    try {
      await new Promise((resolve) => setTimeout(resolve, 650));

      if (isVisitingFeeMode) {
        const res = await settleWalletDue(method, linkedBookingId);
        setWallet(res?.wallet || { ...wallet, pendingDue: 0 });
        setPaymentResult({
          kind: 'VISITING_FEE',
          amount: paymentMeta.payableNow,
          methodLabel: methodDisplayName(method, upiApp),
          referenceCode: `TXN-${Date.now().toString().slice(-8)}`,
          message: res?.message || 'Visiting fee settled successfully.',
        });
      } else {
        const res = await processBookingDemoPayment(booking.id, {
          method,
          simulateOutcome: 'SUCCESS',
          ...(appliedCoupon?.couponCode ? { couponCode: appliedCoupon.couponCode } : {}),
        });
        const updated = res?.booking || booking;
        setBooking(updated);
        setPaymentResult({
          kind: method === 'CASH_DEMO' ? 'CASH_PENDING' : paymentMeta.isAdvanceDeposit ? 'ADVANCE' : 'FINAL',
          amount: paymentMeta.payableNow,
          methodLabel: methodDisplayName(method, upiApp),
          referenceCode: String(res?.payment?.referenceCode || `SC-TXN-${booking.bookingCode}`).replace(/^DEMO-PAY-/i, 'SC-TXN-'),
          message: res?.message || 'Payment completed successfully.',
          booking: updated,
        });
      }
    } catch (err) {
      setError(err?.message || 'Payment could not be processed. Please try again.');
    } finally {
      setProcessing(false);
    }
  };

  if (loading) {
    return (
      <div className="page-content">
        <SkeletonDetail />
      </div>
    );
  }

  if (error && !booking && !isVisitingFeeMode) {
    return (
      <div className="page-content">
        <div className="gl gl-static" style={{ padding: '24px', borderRadius: '20px', maxWidth: '520px', margin: '24px auto', textAlign: 'center' }}>
          <h2 style={{ marginTop: 0 }}>Payment Details Unavailable</h2>
          <p style={{ color: 'var(--ink-2)' }}>{error}</p>
          <Link to="/customer/bookings" className="pb" style={{ textDecoration: 'none' }}>
            Back to My Bookings
          </Link>
        </div>
      </div>
    );
  }

  // Success View
  if (paymentResult) {
    const isCashWaiting = paymentResult.kind === 'CASH_PENDING' || paymentResult.booking?.paymentStatus === 'CASH_PENDING';
    return (
      <div className="page-content">
        {invoiceDoc && (
          <InvoiceReceipt invoice={invoiceDoc} type="customer" onClose={() => setInvoiceDoc(null)} />
        )}

        <div className="gl gl-static" style={{ maxWidth: '560px', margin: '20px auto', padding: '26px 22px', borderRadius: '24px', textAlign: 'center' }}>
          <div style={{ display: 'inline-flex', width: '60px', height: '60px', borderRadius: '999px', alignItems: 'center', justifyContent: 'center', background: isCashWaiting ? '#fef3c7' : '#dcfce7', color: isCashWaiting ? '#b45309' : '#15803d', marginBottom: '12px' }}>
            {isCashWaiting ? <HiOutlineBanknotes size={32} /> : <HiOutlineCheckCircle size={34} />}
          </div>
          <h1 style={{ margin: '0 0 6px', fontSize: '1.35rem', fontWeight: 800 }}>
            {isCashWaiting
              ? 'Cash Payment Selected'
              : paymentResult.kind === 'ADVANCE'
                ? 'Booking Confirmed!'
                : 'Payment Successful'}
          </h1>
          <p style={{ margin: '0 0 18px', color: 'var(--ink-2)', fontSize: '0.9rem' }}>
            {isCashWaiting
              ? `Pay ₹${paymentResult.amount} cash to your specialist so they can confirm receipt and close the job.`
              : paymentResult.message}
          </p>

          <div className="sk" style={{ padding: '14px 16px', borderRadius: '16px', textAlign: 'left', display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '18px' }}>
            <div className="sc-bill-row">
              <span>Amount</span>
              <strong style={{ color: 'var(--ink)' }}>₹{paymentResult.amount}</strong>
            </div>
            <div className="sc-bill-row">
              <span>Method</span>
              <strong>{paymentResult.methodLabel}</strong>
            </div>
            <div className="sc-bill-row">
              <span>Reference</span>
              <strong style={{ fontFamily: 'monospace' }}>{paymentResult.referenceCode}</strong>
            </div>
            {booking?.bookingCode && (
              <div className="sc-bill-row">
                <span>Booking ID</span>
                <strong>{booking.bookingCode}</strong>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', justifyContent: 'center' }}>
            {!isVisitingFeeMode && !isCashWaiting && booking?.id && (
              <button
                type="button"
                className="btn btn-outline"
                disabled={invoiceBusy}
                onClick={() => handleOpenInvoice(booking.id)}
              >
                <HiOutlineDocumentText /> {invoiceBusy ? 'Loading...' : 'Print / Save Tax Invoice'}
              </button>
            )}

            {isVisitingFeeMode ? (
              <button type="button" className="btn btn-primary" onClick={() => navigate('/customer/wallet')}>
                Go to Wallet <HiOutlineArrowRight />
              </button>
            ) : paymentResult.kind === 'ADVANCE' || isCashWaiting ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => navigate(`/customer/live-tracking/${booking.id}`)}
              >
                Track Booking <HiOutlineArrowRight />
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => navigate(`/customer/review/${booking.id}`)}
              >
                Rate Service &amp; Finish <HiOutlineArrowRight />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Already Settled View
  if (paymentMeta.alreadyPaid) {
    return (
      <div className="page-content">
        {invoiceDoc && (
          <InvoiceReceipt invoice={invoiceDoc} type="customer" onClose={() => setInvoiceDoc(null)} />
        )}
        <div className="gl gl-static" style={{ maxWidth: '520px', margin: '24px auto', padding: '26px', borderRadius: '22px', textAlign: 'center' }}>
          <HiOutlineCheckCircle size={42} style={{ color: '#15803d', marginBottom: '10px' }} />
          <h2 style={{ margin: '0 0 8px' }}>Already Paid</h2>
          <p style={{ margin: '0 0 18px', color: 'var(--ink-2)', fontSize: '0.9rem' }}>
            {isVisitingFeeMode
              ? 'No pending visiting fee is due on your account.'
              : `Payment for booking ${booking?.bookingCode || ''} is already settled.`}
          </p>
          <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
            {!isVisitingFeeMode && booking?.id && (
              <button type="button" className="btn btn-outline" onClick={() => handleOpenInvoice(booking.id)}>
                <HiOutlineDocumentText /> View Tax Invoice
              </button>
            )}
            <Link to={isVisitingFeeMode ? '/customer/wallet' : '/customer/bookings'} className="btn btn-primary" style={{ textDecoration: 'none' }}>
              Done
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const workerName = booking?.assignedWorker?.user?.fullName || booking?.assignedWorker?.fullName || 'Assigned Specialist';

  return (
    <div className="page-content">
      {invoiceDoc && (
        <InvoiceReceipt invoice={invoiceDoc} type="customer" onClose={() => setInvoiceDoc(null)} />
      )}

      <div style={{ maxWidth: '960px', margin: '0 auto 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
        <Link
          to={isVisitingFeeMode ? '/customer/wallet' : `/customer/live-tracking/${booking?.id || ''}`}
          className="btn btn-outline btn-sm"
          style={{ textDecoration: 'none' }}
        >
          <HiOutlineArrowLeft /> Back
        </Link>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', fontWeight: 700, color: '#047857' }}>
          <HiOutlineLockClosed /> 256-bit Encrypted Checkout
        </span>
      </div>

      <div className="sc-checkout-wrap">
        {/* Left: Payment Methods */}
        <div className="gl gl-static sc-checkout-card">
          <div style={{ marginBottom: '14px' }}>
            <h1 className="page-title" style={{ margin: 0, fontSize: '1.25rem' }}>
              Complete Payment
            </h1>
            <p className="page-subtitle" style={{ margin: '4px 0 0' }}>
              {paymentMeta.purposeLabel}
              {booking?.bookingCode ? ` · ${booking.bookingCode}` : ''}
            </p>
          </div>

          {error && (
            <div style={{ padding: '10px 12px', borderRadius: '12px', background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca', fontSize: '0.84rem', fontWeight: 600, marginBottom: '12px' }}>
              {error}
            </div>
          )}

          <div className="sc-pay-option-list">
            {/* Option 1: UPI */}
            <div
              className={`sc-pay-option ${method === 'UPI_DEMO' ? 'active' : ''}`}
              onClick={() => setMethod('UPI_DEMO')}
            >
              <div className="sc-pay-option-head">
                <div className="sc-pay-option-left">
                  <span className="sc-pay-radio" />
                  <HiOutlineQrCode size={20} style={{ color: '#1646d6', flexShrink: 0 }} />
                  <div>
                    <strong style={{ fontSize: '0.94rem', display: 'block' }}>UPI (GPay, PhonePe, Paytm)</strong>
                    <span style={{ fontSize: '0.76rem', color: 'var(--ink-3)' }}>Instant · Zero extra charges</span>
                  </div>
                </div>
                <span className="pill s-ok" style={{ fontSize: '0.7rem' }}>Fastest</span>
              </div>

              {method === 'UPI_DEMO' && (
                <div className="sc-pay-option-body" onClick={(e) => e.stopPropagation()}>
                  <div className="sc-upi-apps">
                    {UPI_APPS.map((app) => (
                      <button
                        key={app.id}
                        type="button"
                        className={`sc-upi-app-btn ${upiApp === app.id ? 'active' : ''}`}
                        onClick={() => setUpiApp(app.id)}
                      >
                        {app.label}
                      </button>
                    ))}
                  </div>

                  {!showQr ? (
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                      <input
                        className="input-field"
                        style={{ flex: 1, minWidth: '180px' }}
                        placeholder="Enter UPI ID (e.g. name@oksbi)"
                        value={upiId}
                        onChange={(e) => setUpiId(e.target.value)}
                      />
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => setShowQr(true)}
                      >
                        <HiOutlineQrCode /> Show QR
                      </button>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', padding: '10px 12px', borderRadius: '12px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                      <div>
                        <strong style={{ fontSize: '0.84rem', display: 'block' }}>Scan QR to pay ₹{paymentMeta.payableNow}</strong>
                        <span style={{ fontSize: '0.76rem', color: 'var(--ink-3)' }}>Merchant: ServeCircle Home Services</span>
                      </div>
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => setShowQr(false)}>
                        Use UPI ID
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Option 2: Card */}
            <div
              className={`sc-pay-option ${method === 'CARD_DEMO' ? 'active' : ''}`}
              onClick={() => setMethod('CARD_DEMO')}
            >
              <div className="sc-pay-option-head">
                <div className="sc-pay-option-left">
                  <span className="sc-pay-radio" />
                  <HiOutlineCreditCard size={20} style={{ color: '#0f172a', flexShrink: 0 }} />
                  <div>
                    <strong style={{ fontSize: '0.94rem', display: 'block' }}>Credit / Debit Card</strong>
                    <span style={{ fontSize: '0.76rem', color: 'var(--ink-3)' }}>Visa, Mastercard, RuPay</span>
                  </div>
                </div>
              </div>

              {method === 'CARD_DEMO' && (
                <div className="sc-pay-option-body" onClick={(e) => e.stopPropagation()} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <input
                    className="input-field"
                    placeholder="Card Number (16 digits)"
                    value={cardNumber}
                    onChange={(e) => setCardNumber(formatCardNumberInput(e.target.value))}
                  />
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                    <input
                      className="input-field"
                      placeholder="MM/YY"
                      value={cardExpiry}
                      onChange={(e) => setCardExpiry(formatExpiryInput(e.target.value))}
                    />
                    <input
                      type="password"
                      maxLength={4}
                      className="input-field"
                      placeholder="CVV"
                      value={cardCvv}
                      onChange={(e) => setCardCvv(e.target.value.replace(/\D/g, ''))}
                    />
                  </div>
                  <input
                    className="input-field"
                    placeholder="Name on Card"
                    value={cardHolder}
                    onChange={(e) => setCardHolder(e.target.value)}
                  />
                </div>
              )}
            </div>

            {/* Option 3: Wallet */}
            <div
              className={`sc-pay-option ${method === 'WALLET_DEMO' ? 'active' : ''}`}
              onClick={() => setMethod('WALLET_DEMO')}
            >
              <div className="sc-pay-option-head">
                <div className="sc-pay-option-left">
                  <span className="sc-pay-radio" />
                  <HiOutlineWallet size={20} style={{ color: '#047857', flexShrink: 0 }} />
                  <div>
                    <strong style={{ fontSize: '0.94rem', display: 'block' }}>ServeCircle Wallet</strong>
                    <span style={{ fontSize: '0.76rem', color: 'var(--ink-3)' }}>
                      Available balance: <strong>₹{wallet?.balance || 0}</strong>
                    </span>
                  </div>
                </div>
                {Number(wallet?.balance || 0) < paymentMeta.payableNow && (
                  <Link
                    to="/customer/wallet"
                    onClick={(e) => e.stopPropagation()}
                    style={{ fontSize: '0.76rem', fontWeight: 700, color: '#1646d6' }}
                  >
                    + Add Money
                  </Link>
                )}
              </div>
            </div>

            {/* Option 4: Cash at Doorstep (only after completed work) */}
            {paymentMeta.allowCash && (
              <div
                className={`sc-pay-option ${method === 'CASH_DEMO' ? 'active' : ''}`}
                onClick={() => setMethod('CASH_DEMO')}
              >
                <div className="sc-pay-option-head">
                  <div className="sc-pay-option-left">
                    <span className="sc-pay-radio" />
                    <HiOutlineBanknotes size={20} style={{ color: '#b45309', flexShrink: 0 }} />
                    <div>
                      <strong style={{ fontSize: '0.94rem', display: 'block' }}>Pay Cash to Specialist</strong>
                      <span style={{ fontSize: '0.76rem', color: 'var(--ink-3)' }}>
                        Hand ₹{paymentMeta.payableNow} directly to {workerName}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="sc-checkout-desktop-pay" style={{ marginTop: '16px' }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={processing || paymentMeta.payableNow < 0}
              style={{ width: '100%', padding: '13px 18px', fontSize: '1rem', fontWeight: 800, justifyContent: 'center' }}
              onClick={handlePayNow}
            >
              {processing
                ? 'Processing Payment...'
                : method === 'CASH_DEMO'
                  ? `Confirm Cash Payment (₹${paymentMeta.payableNow})`
                  : `Pay ₹${paymentMeta.payableNow} Securely`}
            </button>
          </div>
        </div>

        {/* Right / Top Summary Card */}
        <div className="gl gl-static sc-checkout-card sc-checkout-summary-col">
          <strong style={{ fontSize: '0.95rem', display: 'block', marginBottom: '10px' }}>
            Bill Summary
          </strong>

          {booking && (
            <div style={{ marginBottom: '12px', paddingBottom: '10px', borderBottom: '1px solid rgba(15, 23, 42, 0.08)' }}>
              <div style={{ fontWeight: 700, fontSize: '0.94rem' }}>{booking.service?.name}</div>
              <div style={{ fontSize: '0.78rem', color: 'var(--ink-3)', marginTop: '2px' }}>
                {booking.bookingCode} · {workerName}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
            {isVisitingFeeMode ? (
              <div className="sc-bill-row">
                <span>Pending Visiting &amp; Inspection Fee</span>
                <strong>₹{paymentMeta.payableNow}</strong>
              </div>
            ) : (
              <>
                <div className="sc-bill-row">
                  <span>Base Service</span>
                  <span>₹{booking?.baseAmount || 0}</span>
                </div>
                {Number(booking?.requirementsDelta || 0) > 0 && (
                  <div className="sc-bill-row">
                    <span>Scope &amp; Requirements</span>
                    <span>+₹{booking.requirementsDelta}</span>
                  </div>
                )}
                {Number(booking?.extraWorkAmount || 0) > 0 && (
                  <div className="sc-bill-row">
                    <span>Approved Extra Parts / Work</span>
                    <span>+₹{booking.extraWorkAmount}</span>
                  </div>
                )}
                {Number(booking?.platformFee || 0) > 0 && (
                  <div className="sc-bill-row">
                    <span>Platform Fee (incl. GST)</span>
                    <span>₹{booking.platformFee}</span>
                  </div>
                )}
                {Number(booking?.visitingFeeAmount || 0) > 0 && (
                  <div className="sc-bill-row">
                    <span>Visiting Fee</span>
                    <span>₹{booking.visitingFeeAmount}</span>
                  </div>
                )}
                {Number(booking?.discountAmount || 0) > 0 && (
                  <div className="sc-bill-row" style={{ color: '#15803d', fontWeight: 700 }}>
                    <span>Plan Discount</span>
                    <span>-₹{booking.discountAmount}</span>
                  </div>
                )}
                {Number(booking?.depositPaid || 0) > 0 && !paymentMeta.isAdvanceDeposit && (
                  <div className="sc-bill-row" style={{ color: '#047857', fontWeight: 700 }}>
                    <span>Advance Deposit Paid</span>
                    <span>-₹{booking.depositPaid}</span>
                  </div>
                )}
                {appliedCoupon && (
                  <div className="sc-bill-row" style={{ color: '#15803d', fontWeight: 700 }}>
                    <span>Promo ({appliedCoupon.couponCode})</span>
                    <span>-₹{appliedCoupon.discountAmount}</span>
                  </div>
                )}
              </>
            )}

            <div className="sc-bill-total">
              <span>Payable Now</span>
              <span>₹{paymentMeta.payableNow}</span>
            </div>
          </div>

          {paymentMeta.allowCoupon && (
            <form onSubmit={handleApplyCoupon} style={{ marginTop: '14px', paddingTop: '12px', borderTop: '1px dashed rgba(15, 23, 42, 0.12)' }}>
              <label style={{ fontSize: '0.78rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '5px', marginBottom: '6px' }}>
                <HiOutlineTag /> Promo Code
              </label>
              <div style={{ display: 'flex', gap: '6px' }}>
                <input
                  className="input-field"
                  style={{ flex: 1, fontSize: '0.84rem' }}
                  placeholder="Enter code (e.g. SAVE10)"
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value)}
                />
                {appliedCoupon ? (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      setAppliedCoupon(null);
                      setCouponCode('');
                      setCouponError('');
                    }}
                  >
                    Remove
                  </button>
                ) : (
                  <button type="submit" className="btn btn-outline btn-sm" disabled={couponBusy || !couponCode.trim()}>
                    {couponBusy ? '...' : 'Apply'}
                  </button>
                )}
              </div>
              {couponError && <p style={{ margin: '5px 0 0', fontSize: '0.76rem', color: '#b91c1c' }}>{couponError}</p>}
            </form>
          )}

          <div style={{ marginTop: '12px', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.75rem', color: 'var(--ink-3)' }}>
            <HiOutlineShieldCheck size={16} style={{ color: '#047857', flexShrink: 0 }} />
            <span>GST tax invoice available immediately after payment.</span>
          </div>
        </div>
      </div>

      {/* Sticky Mobile Pay Bar */}
      <div className="sc-checkout-sticky-bar">
        <div>
          <div style={{ fontSize: '0.7rem', color: 'var(--ink-3)', fontWeight: 700 }}>Payable</div>
          <div style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--ink)' }}>₹{paymentMeta.payableNow}</div>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          disabled={processing}
          style={{ flex: 1, maxWidth: '230px', justifyContent: 'center', fontWeight: 800 }}
          onClick={handlePayNow}
        >
          {processing ? 'Processing...' : method === 'CASH_DEMO' ? 'Confirm Cash' : `Pay ₹${paymentMeta.payableNow}`}
        </button>
      </div>
    </div>
  );
}
