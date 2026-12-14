import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  HiOutlineArrowLeft,
  HiOutlineCheckCircle,
  HiOutlinePrinter,
  HiOutlineStar,
  HiOutlineSparkles,
} from 'react-icons/hi2';
import {
  fetchBookingInvoice,
  fetchCustomerBookingById,
  submitBookingReview,
} from '../../utils/bookingApi';
import { AlertBanner, SkeletonDetail } from '../../components/ui';
import '../Dashboard.css';
import './CustomerPages.css';

const TIP_OPTIONS = [0, 20, 50, 100];

export default function PostServiceReview() {
  const { bookingId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const justPaid = searchParams.get('paid') === '1';
  const [booking, setBooking] = useState(null);
  const [invoice, setInvoice] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [tipAmount, setTipAmount] = useState(0);
  const [customTip, setCustomTip] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState('');

  const loadData = async () => {
    if (!bookingId) return;
    try {
      const [bk, inv] = await Promise.all([
        fetchCustomerBookingById(bookingId),
        fetchBookingInvoice(bookingId),
      ]);
      setBooking(bk);
      setInvoice(inv);
      setError('');
    } catch (err) {
      setError(err.message || 'Could not load booking review & invoice');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [bookingId]);

  const effectiveTip = customTip.trim() !== '' ? Math.max(0, parseInt(customTip, 10) || 0) : tipAmount;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!booking) return;
    setSubmitting(true);
    try {
      await submitBookingReview(booking.id, rating, comment.trim(), effectiveTip);
      setToast('Thank you! Review and tip submitted successfully.');
      await loadData();
    } catch (err) {
      setToast(err.message || 'Could not submit review');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="page-content" style={{ maxWidth: '880px', margin: '0 auto' }}>
        <SkeletonDetail />
      </div>
    );
  }

  if (error || !booking) {
    return (
      <div className="page-content" style={{ maxWidth: '880px', margin: '0 auto' }}>
        <div className="gl gl-static" style={{ padding: '28px', textAlign: 'center', borderRadius: '26px' }}>
          <h3>Unable to load review</h3>
          <p style={{ color: 'var(--ink-2, #4E5F85)' }}>{error || 'Booking not found'}</p>
          <Link to="/customer/bookings" className="pb" style={{ textDecoration: 'none' }}>Back to Bookings</Link>
        </div>
      </div>
    );
  }

  const isPaymentSettled =
    booking.status === 'CLOSED' || ['PAID', 'CASH_COLLECTED'].includes(booking.paymentStatus);

  return (
    <div className="page-content" style={{ maxWidth: '900px', margin: '0 auto', paddingBottom: '80px' }}>
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <Link to="/customer/bookings" className="sb gl sm sz-s" style={{ marginBottom: '8px', textDecoration: 'none' }}>
            <HiOutlineArrowLeft /> Back to My Bookings
          </Link>
          <h1 className="page-title" style={{ marginTop: '4px' }}>Service Done · Optional Rating &amp; Tax Invoice</h1>
          <p className="page-subtitle">
            {booking.service?.name} · <strong>{booking.bookingCode}</strong>
          </p>
        </div>
        <button type="button" onClick={() => window.print()} className="sb gl sm sz-s">
          <HiOutlinePrinter /> Print / Save Tax Invoice
        </button>
      </div>

      {!isPaymentSettled && booking.status === 'COMPLETED' && (
        <div style={{ marginBottom: '16px' }}>
          <AlertBanner
            tone="wn"
            title="Payment Pending — Complete Payment First"
            message="Work has finished, but payment is still pending. Please settle payment to officially mark the service Done."
            action={
              <Link to={`/customer/live-tracking/${booking.id}`} className="pb sz-s" style={{ textDecoration: 'none' }}>
                Go to Payment
              </Link>
            }
          />
        </div>
      )}

      {isPaymentSettled && (
        <div style={{ marginBottom: '16px' }}>
          <AlertBanner
            tone="ok"
            icon={HiOutlineCheckCircle}
            title={justPaid ? 'Payment Done · Service Completed!' : 'Service Done · Payment Verified'}
            message="Payment is done and your service is completed! Submitting a rating & tip below is completely optional — you can skip anytime."
          />
        </div>
      )}

      {toast && (
        <div style={{ marginBottom: '16px' }}>
          <AlertBanner tone="ok" message={toast} />
        </div>
      )}

      {/* Customer Review & Tip Card */}
      {isPaymentSettled && (
      <div className="gl gl-static" style={{ padding: '24px', borderRadius: '26px', marginBottom: '20px' }}>
        <h2 style={{ margin: '0 0 12px 0', fontSize: '1.15rem', fontWeight: 800, color: 'var(--navy, #0B1E4F)' }}>
          Rate Your Specialist (Optional) {booking.assignedWorker?.user?.fullName ? `— ${booking.assignedWorker.user.fullName}` : ''}
        </h2>

        {booking.review ? (
          <AlertBanner
            tone="ok"
            icon={HiOutlineCheckCircle}
            title={`Review Submitted (${booking.review.rating}/5 ★)${booking.review.tipAmount > 0 ? ` · Tip: ₹${booking.review.tipAmount}` : ''}`}
            message={booking.review.comment || 'No written comment.'}
          />
        ) : (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <label className="lb">Star Rating</label>
              <div style={{ display: 'flex', gap: '8px', marginTop: '4px', flexWrap: 'wrap' }}>
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRating(star)}
                    className={`chip gl sm ${rating >= star ? 'active' : ''}`}
                    style={rating >= star ? { background: 'linear-gradient(155deg, #F5A536, #D97E12)', color: '#FFFFFF' } : undefined}
                  >
                    <HiOutlineStar /> {star}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="lb">
                <HiOutlineSparkles style={{ verticalAlign: 'middle' }} /> Optional Tip for Specialist (100% goes to worker)
              </label>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '6px', alignItems: 'center' }}>
                {TIP_OPTIONS.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => { setTipAmount(amt); setCustomTip(''); }}
                    className={`chip gl sm ${customTip === '' && tipAmount === amt ? 'active' : ''}`}
                  >
                    {amt === 0 ? 'No Tip' : `₹${amt}`}
                  </button>
                ))}
                <input
                  type="number"
                  min={0}
                  max={10000}
                  className="form-input"
                  style={{ maxWidth: '140px' }}
                  placeholder="Custom ₹"
                  value={customTip}
                  onChange={(e) => setCustomTip(e.target.value)}
                />
              </div>
            </div>

            <div>
              <label className="lb">Your Experience</label>
              <textarea
                rows={3}
                className="form-input"
                placeholder="Share punctuality, workmanship, and cleanliness feedback..."
                value={comment}
                onChange={(e) => setComment(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
              <button type="submit" disabled={submitting} className="pb">
                {submitting ? 'Submitting...' : `Submit Review${effectiveTip > 0 ? ` & ₹${effectiveTip} Tip` : ''}`}
              </button>
              <button
                type="button"
                className="sb gl sm sz-s"
                onClick={() => navigate('/customer/bookings')}
              >
                Skip Rating (Optional)
              </button>
            </div>
          </form>
        )}
      </div>
      )}

      {/* Printable GST Tax Invoice */}
      {invoice && (
        <div className="gl gl-static" style={{ padding: '24px', borderRadius: '26px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', borderBottom: '1px solid rgba(11, 30, 79, 0.1)', paddingBottom: '14px', marginBottom: '16px' }}>
            <div>
              <div style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--primary, #1646D6)', textTransform: 'uppercase' }}>ServeCircle Tax Invoice</div>
              <h3 style={{ margin: '4px 0 0 0', fontSize: '1.2rem', fontWeight: 900, color: 'var(--navy, #0B1E4F)' }}>{invoice.invoiceNumber}</h3>
              <div style={{ fontSize: '0.82rem', color: 'var(--ink-2, #4E5F85)' }}>
                Issued: {new Date(invoice.issuedAt).toLocaleString('en-IN')}
              </div>
            </div>
            <div style={{ textAlign: 'right', fontSize: '0.84rem', color: 'var(--navy, #0B1E4F)' }}>
              <div><strong>Customer:</strong> {invoice.customer?.fullName}</div>
              <div><strong>Address:</strong> {invoice.address}</div>
              {invoice.worker && (
                <div><strong>Specialist:</strong> {invoice.worker.fullName} ({invoice.worker.workerCode})</div>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.9rem', color: 'var(--navy, #0B1E4F)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>{invoice.serviceName} ({invoice.serviceTier})</span>
              <strong>₹{invoice.lineItems.baseAmount}</strong>
            </div>
            {invoice.lineItems.requirementsDelta > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Additional Requirements</span>
                <strong>₹{invoice.lineItems.requirementsDelta}</strong>
              </div>
            )}
            {invoice.lineItems.extraWorkAmount > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Approved Extra-Work Quotation</span>
                <strong>₹{invoice.lineItems.extraWorkAmount}</strong>
              </div>
            )}
            {invoice.lineItems.visitingFeeAmount > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#C2423D' }}>
                <span>Platform Visiting Fee</span>
                <strong>₹{invoice.lineItems.visitingFeeAmount}</strong>
              </div>
            )}
            {invoice.lineItems.discountAmount > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#1F6A4A' }}>
                <span>Plan Discount</span>
                <strong>-₹{invoice.lineItems.discountAmount}</strong>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Platform Convenience &amp; GST (incl. ₹{invoice.lineItems.gstIncludedInFee} GST)</span>
              <strong>₹{invoice.lineItems.platformFee}</strong>
            </div>
            {invoice.lineItems.tipAmount > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--primary, #1646D6)' }}>
                <span>Specialist Tip</span>
                <strong>₹{invoice.lineItems.tipAmount}</strong>
              </div>
            )}
            <div style={{ borderTop: '2px solid var(--navy, #0B1E4F)', marginTop: '8px', paddingTop: '10px', display: 'flex', justifyContent: 'space-between', fontSize: '1.15rem', fontWeight: 900 }}>
              <span>Grand Total ({invoice.paymentStatus})</span>
              <span>₹{invoice.lineItems.grandTotal}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
