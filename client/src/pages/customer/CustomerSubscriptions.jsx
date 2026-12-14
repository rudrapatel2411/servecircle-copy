import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  HiOutlineCheckCircle,
  HiOutlineStar,
  HiOutlineRocketLaunch,
  HiOutlineShieldCheck,
  HiOutlineSparkles,
  HiOutlineXMark,
  HiOutlineBolt,
} from 'react-icons/hi2';
import {
  expireDemoSubscription,
  fetchMySubscription,
  switchMySubscription,
} from '../../utils/bookingApi';
import { IconTile, SkeletonCardGrid, StatusPill } from '../../components/ui';
import '../Dashboard.css';
import './CustomerPages.css';

const PLAN_VISUAL = {
  FREE: { color: '#475569', icon: <HiOutlineCheckCircle /> },
  PLUS: { color: '#2563eb', icon: <HiOutlineStar /> },
  PRO: { color: '#d97706', icon: <HiOutlineRocketLaunch />, popular: true },
  ULTRA: { color: '#7c3aed', icon: <HiOutlineShieldCheck /> },
};

const CustomerSubscriptions = () => {
  const { t } = useTranslation();
  const [plans, setPlans] = useState([]);
  const [activePlan, setActivePlan] = useState(null);
  const [subscription, setSubscription] = useState(null);
  const [loading, setLoading] = useState(true);
  const [switching, setSwitching] = useState(false);
  const [pendingPlan, setPendingPlan] = useState(null);
  const [toast, setToast] = useState({ type: 'success', text: '' });

  const showToast = (text, type = 'success') => {
    setToast({ type, text });
    setTimeout(() => setToast({ type: 'success', text: '' }), 5000);
  };

  const loadSubscription = async () => {
    setLoading(true);
    try {
      const data = await fetchMySubscription();
      setPlans(data.plans || []);
      setActivePlan(data.activePlan || null);
      setSubscription(data.subscription || null);
      if (data.expiredDuringCheck) {
        showToast('Your previous paid plan expired and reverted to Free tier.', 'warning');
      }
    } catch (err) {
      showToast(err.message || 'Unable to load subscription details.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSubscription();
  }, []);

  const handleActivatePlan = async (plan) => {
    setSwitching(true);
    try {
      const res = await switchMySubscription(plan.code, 30);
      setActivePlan(res.activePlan || plan);
      window.dispatchEvent(
        new CustomEvent('servecircle:subscription-updated', { detail: { activePlan: res.activePlan || plan } })
      );
      setSubscription(res.subscription || null);
      setPendingPlan(null);
      showToast(`${res.message || `Activated ${plan.name} (Demo)`}`);
    } catch (err) {
      showToast(err.message || 'Failed to update subscription', 'error');
    } finally {
      setSwitching(false);
    }
  };

  const handleExpireDemo = async () => {
    setSwitching(true);
    try {
      await expireDemoSubscription();
      await loadSubscription();
      showToast('Simulated subscription expiry: reverted to Free plan.', 'warning');
    } catch (err) {
      showToast(err.message || 'Could not simulate expiry', 'error');
    } finally {
      setSwitching(false);
    }
  };

  const currentCode = activePlan?.code || 'FREE';

  return (
    <div className="page-content" style={{ paddingBottom: '90px' }}>
      {toast.text && (
        <div className={`sc-toast ${toast.type === 'error' ? 'error' : 'success'}`}>
          <HiOutlineCheckCircle style={{ fontSize: '1.3rem', color: 'var(--status-success-text)' }} />
          <span>{toast.text}</span>
        </div>
      )}

      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 className="page-title">{t('customer.subscriptions')}</h1>
          <p className="page-subtitle">
            Your active plan controls service access, FAST/ADVANCE eligibility, platform charges, discounts, and Senior priority.
          </p>
        </div>
      </div>

      {/* Current Plan Banner */}
      <div className="gl gl-static current-plan-banner" style={{ borderRadius: '24px', padding: '18px 24px', flexWrap: 'wrap', gap: '12px' }}>
        <div className="current-plan-info">
          <HiOutlineSparkles style={{ fontSize: '1.4rem', color: '#9A5B13' }} />
          <div>
            <div>
              Active Plan: <strong>{activePlan?.name || currentCode}</strong> ({currentCode})
            </div>
            {subscription?.expiresAt && currentCode !== 'FREE' && (
              <div style={{ fontSize: '0.8rem', color: 'var(--ink-2, #4E5F85)' }}>
                Valid until {new Date(subscription.expiresAt).toLocaleDateString('en-IN')}
              </div>
            )}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <StatusPill tone="inf" label="Active Plan" />
          {currentCode !== 'FREE' && (
            <button
              type="button"
              className="sb gl sm sz-s"
              disabled={switching}
              onClick={handleExpireDemo}
              title="Test automatic downgrade behavior when plan expires"
            >
              Test Plan Expiry
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <SkeletonCardGrid count={4} className="plans-grid" />
      ) : (
        <div className="plans-grid">
          {plans.map((plan) => {
            const isCurrent = plan.code === currentCode;
            const visual = PLAN_VISUAL[plan.code] || PLAN_VISUAL.FREE;
            const features = Array.isArray(plan.benefitsJson) ? plan.benefitsJson : [];

            return (
              <div
                key={plan.id}
                className={`plan-card ${isCurrent ? 'current' : ''} ${visual.popular ? 'popular' : ''}`}
                style={{
                  borderRadius: '18px',
                  border: isCurrent ? '2px solid var(--blue)' : '1px solid var(--glass-edge)',
                }}
              >
                {visual.popular && <div className="popular-badge">{t('pricing.popular')}</div>}
                {isCurrent && <div className="current-badge">{t('pricing.currentPlan')}</div>}

                <div className="plan-icon" style={{ color: visual.color, background: `${visual.color}18` }}>
                  {visual.icon}
                </div>
                <h3 className="plan-name">{plan.name}</h3>
                <div className="plan-price">
                  <span className="price-amount">
                    {plan.monthlyPriceInr === 0 ? 'FREE' : `₹${plan.monthlyPriceInr}`}
                  </span>
                  {plan.monthlyPriceInr > 0 && <span className="price-period">{t('pricing.month')}</span>}
                </div>
                <p style={{ fontSize: '0.78rem', color: 'var(--ink-3)', marginBottom: '12px' }}>
                  {plan.tagline || 'Flexible household service protection tier'}
                </p>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: '6px',
                    fontSize: '0.75rem',
                    marginBottom: '12px',
                    background: 'rgba(15, 23, 42, 0.03)',
                    padding: '8px 10px',
                    borderRadius: '10px',
                  }}
                >
                  <span>Discount: <strong>{plan.discountPct}%</strong></span>
                  <span>Platform Fee: <strong>{plan.platformFeePct}%</strong></span>
                  <span>Warranty: <strong>{plan.warrantyDays}d</strong></span>
                  <span>Priority: <strong>Lvl {plan.matchingPriority}</strong></span>
                </div>

                {plan.code === 'ULTRA' && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      fontSize: '0.76rem',
                      fontWeight: 700,
                      color: '#6d28d9',
                      background: '#f5f3ff',
                      padding: '6px 10px',
                      borderRadius: '8px',
                      marginBottom: '10px',
                    }}
                  >
                    <HiOutlineBolt />
                    <span>Unlocks FAST on select ADVANCE services</span>
                  </div>
                )}

                <ul className="plan-features">
                  {features.map((f, i) => (
                    <li key={i} className="feature-item included">
                      <HiOutlineCheckCircle className="feature-icon" /> {f}
                    </li>
                  ))}
                  {plan.allowSeniorPreference && (
                    <li className="feature-item included">
                      <HiOutlineCheckCircle className="feature-icon" /> Senior Specialist preference unlocked
                    </li>
                  )}
                </ul>

                <button
                  type="button"
                  className={`${isCurrent ? 'sb gl sm' : 'pb'} plan-btn`}
                  disabled={isCurrent || switching}
                  onClick={() => !isCurrent && setPendingPlan(plan)}
                  style={{ cursor: isCurrent ? 'default' : 'pointer', width: '100%' }}
                >
                  {isCurrent ? t('pricing.currentPlan') : `Switch to ${plan.name} (Demo)`}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {pendingPlan && (
        <div className="ov" role="dialog" aria-modal="true" style={{ padding: '16px' }}>
          <div className="gl gl-modal" style={{ maxWidth: '460px', width: '100%', padding: '28px', textAlign: 'center', position: 'relative', borderRadius: '28px' }}>
            <button
              type="button"
              onClick={() => setPendingPlan(null)}
              className="sb gl sm"
              style={{
                position: 'absolute',
                top: '14px',
                right: '14px',
                width: '34px',
                height: '34px',
                minWidth: '34px',
                minHeight: '34px',
                padding: 0,
                borderRadius: '50%',
              }}
              aria-label="Close"
            >
              <HiOutlineXMark size={16} />
            </button>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '14px' }}>
              <IconTile icon={HiOutlineStar} tone="inf" size="lg" />
            </div>
            <h3 style={{ fontSize: '1.25rem', fontWeight: 900, color: 'var(--navy, #0B1E4F)', marginBottom: '8px' }}>
              Switch to {pendingPlan.name} Plan (Demo)
            </h3>
            <p style={{ fontSize: '0.88rem', color: 'var(--ink-2, #4E5F85)', marginBottom: '18px' }}>
              Activates {pendingPlan.discountPct}% booking discount, {pendingPlan.platformFeePct}% platform fee,{' '}
              {pendingPlan.warrantyDays}-day warranty{pendingPlan.code === 'ULTRA' ? ', and Ultra FAST overrides' : ''}.{' '}
              Existing confirmed bookings retain their original snapshot.
            </p>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="sb gl sm"
                style={{ flex: '1 1 110px' }}
                disabled={switching}
                onClick={() => setPendingPlan(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="pb"
                style={{ flex: '1.5 1 160px' }}
                disabled={switching}
                onClick={() => handleActivatePlan(pendingPlan)}
              >
                {switching ? 'Activating...' : 'Confirm Demo Switch'}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="dash-section" style={{ marginTop: 36 }}>
        <h3 className="dash-section-title">How ServeCircle Subscription Rules Work</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {[
            {
              q: 'How does Ultra FAST differ from default service rules?',
              a: 'Certain heavy or planning-oriented services default to ADVANCE scheduling on Free/Plus/Pro, while Ultra can unlock immediate FAST dispatch for configured services without changing the service’s global default for everyone else.',
            },
            {
              q: 'Does a plan override technician qualification?',
              a: 'Never. Only Seniors verified for the exact approved skill can accept independent jobs, regardless of subscription tier.',
            },
            {
              q: 'What happens if my subscription expires after booking?',
              a: 'Every booking stores an immutable subscription snapshot at creation time, so existing confirmed bookings stay protected while new requests use your current plan.',
            },
          ].map((faq, i) => (
            <details key={i} className="ac gl gl-static" style={{ borderRadius: '22px' }}>
              <summary>
                <span>{faq.q}</span>
                <span className="chev" aria-hidden="true">▾</span>
              </summary>
              <div className="ac-b">{faq.a}</div>
            </details>
          ))}
        </div>
      </div>
    </div>
  );
};

export default CustomerSubscriptions;
