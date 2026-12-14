import { useEffect, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { servicesRegistry } from '../../data/servicesRegistry';
import { fetchCatalogServiceDetail } from '../../utils/bookingApi';
import {
  HiOutlineArrowLeft, HiOutlineCheckCircle, HiOutlineStar,
  HiOutlineClock,
  HiOutlineShieldCheck, HiOutlineSparkles
} from 'react-icons/hi2';
import {
  AlertBanner,
  BookingTimeline,
  GlassCard,
  IconTile,
  PrimaryButton,
  RatingStars,
  SegmentedTabs,
  StatusPill,
} from '../../components/ui';
import '../Dashboard.css';
import './CustomerPages.css';
import { getServiceImage } from '../../utils/imageHelpers';

const ServiceDetail = () => {
  const { category, serviceId } = useParams();
  const navigate = useNavigate();
  const { t } = useTranslation();

  const service = servicesRegistry.find((s) => s.id === serviceId);
  const [activeTier, setActiveTier] = useState('standard'); // 'standard' or 'premium'
  const [toastMessage, setToastMessage] = useState(null);
  const [backendEligibility, setBackendEligibility] = useState(null);

  useEffect(() => {
    if (!serviceId) return;
    fetchCatalogServiceDetail(serviceId)
      .then((res) => setBackendEligibility(res))
      .catch(() => setBackendEligibility(null));
  }, [serviceId]);

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  if (!service) {
    return (
      <div className="page-content" style={{ padding: '60px 20px', textAlign: 'center', maxWidth: '1240px', margin: '0 auto', width: '100%' }}>
        <GlassCard style={{ padding: '40px', borderRadius: '26px' }}>
          <h3 style={{ color: 'var(--ink)', fontFamily: 'Outfit, sans-serif' }}>Service not found</h3>
          <Link to="/customer/services" className="btn-primary" style={{ display: 'inline-flex', marginTop: '16px', textDecoration: 'none' }}>
            Back to Directory
          </Link>
        </GlassCard>
      </div>
    );
  }

  const categoryName = category ? category.replace('-', ' ') : 'Category';
  const price = activeTier === 'standard' ? service.standardPrice : service.premiumPrice;

  const mockReviews = [
    { name: 'Rohan Sharma', rating: 5, date: '2 days ago', text: 'Superb! The worker arrived on time, was fully professional, and completed the work cleanly. Highly recommended.' },
    { name: 'Neha Patel', rating: 4, date: '1 week ago', text: 'Good service. Kept the place tidy, very polite, and explained what parts were changed. Standard package was totally worth it.' },
    { name: 'Amit Verma', rating: 5, date: '2 weeks ago', text: 'Very impressed with the portfolio items shown beforehand. The actual work was just as good. 10/10.' }
  ];

  const handleBookNow = (e) => {
    e.preventDefault();
    navigate(
      `/customer/book?serviceId=${encodeURIComponent(service.id)}&tier=${encodeURIComponent(activeTier)}&category=${encodeURIComponent(category || '')}`
    );
  };

  return (
    <div className="page-content" style={{ position: 'relative', maxWidth: '1240px', margin: '0 auto', width: '100%', minHeight: '92vh', padding: '8px 4px 32px' }}>
      
      {/* Custom Toast Notification */}
      {toastMessage && (
        <div className="tc" style={{ top: '24px' }}>
          <div className="gl ts show" role="status">
            <span className="dt er" />
            <span>{toastMessage}</span>
          </div>
        </div>
      )}

      {/* Back Button */}
      <Link to={`/customer/services/${category}`} className="sb gl sm sz-s" style={{ marginBottom: '20px', textDecoration: 'none' }}>
        <HiOutlineArrowLeft /> {t('serviceDetail.backTo')} {categoryName.toUpperCase()}
      </Link>
      
      <div style={{ display: 'flex', flexDirection: 'column', gap: '28px' }}>
        
        {/* TOP SECTION: Asymmetric 2-Col Split on Laptop, Service -> Checkout CTA -> Details on Phone */}
        <div className="sc-detail-layout">

          {/* CARD 1: Main Info */}
          <GlassCard className="sc-detail-main" style={{
            padding: '24px', borderRadius: '26px',
            background: `linear-gradient(rgba(255,255,255,0.85), rgba(255,255,255,0.95)), url("${getServiceImage(service.id)}")`,
            backgroundSize: 'cover', backgroundPosition: 'center'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px' }}>
              <div>
                <StatusPill status="in progress">
                  {categoryName}
                </StatusPill>
                <h1 style={{ fontSize: 'clamp(1.4rem, 3vw, 1.85rem)', fontWeight: 700, color: 'var(--ink)', fontFamily: 'Outfit, sans-serif', margin: '10px 0 0 0' }}>
                  {t(service.nameKey)}
                </h1>
              </div>
              <div style={{ display: 'flex', gap: '10px' }}>
                <StatusPill status="confirmed">
                  {service.rating} Rating ({service.jobsDone}+ Done)
                </StatusPill>
              </div>
            </div>

            <p style={{ fontSize: '0.9rem', color: 'var(--ink2)', marginTop: '12px', lineHeight: 1.6 }}>
              {t(service.descKey)}
            </p>

            <div style={{ marginTop: '20px' }}>
              <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--ink)', fontFamily: 'Outfit, sans-serif', marginBottom: '12px' }}>
                {t('serviceDetail.whatIsIncluded')}
              </h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(220px, 100%), 1fr))', gap: '10px' }}>
                {t(service.featuresKey, { returnObjects: true }).map((f, i) => (
                  <div key={i} style={{ display: 'flex', gap: '8px', alignItems: 'center', fontSize: '0.85rem', color: 'var(--ink2)' }}>
                    <HiOutlineCheckCircle style={{ color: 'var(--blue)', fontSize: '1.2rem', flexShrink: 0 }} />
                    <span>{f}</span>
                  </div>
                ))}
              </div>
            </div>
          </GlassCard>

          {/* CARD 2: Trust & Safety / How It Works */}
          <GlassCard className="sc-detail-process" style={{ padding: '24px', borderRadius: '26px' }}>
            <h3 style={{ fontSize: '1.15rem', color: 'var(--ink)', fontWeight: 700, fontFamily: 'Outfit, sans-serif', marginBottom: '18px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <HiOutlineShieldCheck style={{ color: 'var(--blue)', fontSize: '1.4rem' }} /> ServeCircle Promise &amp; Process
            </h3>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '18px', marginBottom: '24px' }}>
              <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
                <IconTile icon={HiOutlineShieldCheck} tone="info" />
                <div>
                  <h5 style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--ink)', margin: '0 0 4px 0' }}>Verified Professionals</h5>
                  <p style={{ fontSize: '0.8rem', color: 'var(--ink2)', lineHeight: 1.4, margin: 0 }}>100% background checked and skilled experts only.</p>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
                <IconTile icon={HiOutlineClock} tone="teal" />
                <div>
                  <h5 style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--ink)', margin: '0 0 4px 0' }}>On-Time Arrival</h5>
                  <p style={{ fontSize: '0.8rem', color: 'var(--ink2)', lineHeight: 1.4, margin: 0 }}>Strict adherence to your selected time slot.</p>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
                <IconTile icon={HiOutlineSparkles} tone="ok" />
                <div>
                  <h5 style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--ink)', margin: '0 0 4px 0' }}>Transparent Pricing</h5>
                  <p style={{ fontSize: '0.8rem', color: 'var(--ink2)', lineHeight: 1.4, margin: 0 }}>No hidden charges. You pay what you see.</p>
                </div>
              </div>
            </div>

            {/* Template Stepper Timeline */}
            <div className="sk" style={{ padding: '18px 16px', borderRadius: '20px' }}>
              <h5 style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--ink-2, #4E5F85)', textTransform: 'uppercase', marginBottom: '12px', letterSpacing: '0.04em' }}>How it works</h5>
              <BookingTimeline steps={['Book', 'Assign', 'Service', 'Relax']} currentIndex={0} />
            </div>
          </GlassCard>

          {/* CARD 3: Tier Pricing & Time Slot Scheduling (Sticky right on laptop, 2nd on phone) */}
          <div className="sc-detail-cta">
            <GlassCard style={{ padding: '28px', borderRadius: '26px' }}>
              <h3 style={{ fontSize: '1.2rem', color: 'var(--ink)', fontWeight: 700, fontFamily: 'Outfit, sans-serif', marginBottom: '16px' }}>
                {t('serviceDetail.choosePackage')}
              </h3>
              
              {/* Tiers selectors (.seg.sk) */}
              <div style={{ marginBottom: '20px' }}>
                <SegmentedTabs
                  tabs={[
                    { id: 'standard', label: t('serviceDetail.standard') },
                    { id: 'premium', label: t('serviceDetail.premiumPro') },
                  ]}
                  value={activeTier}
                  onChange={setActiveTier}
                />
              </div>

              {/* Pricing details */}
              <div style={{ marginBottom: '20px', borderBottom: '1px solid rgba(22, 70, 214, 0.08)', paddingBottom: '16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '10px', flexWrap: 'wrap' }}>
                  <div>
                    <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--ink3)', textTransform: 'uppercase' }}>{t('serviceDetail.tierPrice')}</span>
                    <div style={{ fontSize: '2.2rem', fontWeight: 800, color: 'var(--ink)', fontFamily: 'Outfit, sans-serif', lineHeight: 1.1 }}>
                      ₹{price}
                    </div>
                  </div>
                  <StatusPill status={activeTier === 'premium' ? 'in progress' : 'confirmed'}>
                    {activeTier === 'premium' ? t('serviceDetail.includesWarranty90') : t('serviceDetail.includesWarranty30')}
                  </StatusPill>
                </div>
                <div style={{ marginTop: '6px', fontSize: '0.78rem', color: 'var(--ink2)' }}>
                  {t('serviceDetail.noHiddenFees')}
                </div>
              </div>

              {/* Features specifically highlighted by Tier */}
              <div style={{ marginBottom: '24px', background: 'rgba(255, 255, 255, 0.45)', padding: '16px', borderRadius: '18px', border: '1px solid rgba(22, 70, 214, 0.08)', fontSize: '0.8rem' }}>
                <span style={{ fontWeight: 700, color: 'var(--ink)', display: 'block', marginBottom: '8px' }}>
                  {activeTier === 'standard' ? t('serviceDetail.standardFeatures') : t('serviceDetail.premiumFeatures')}
                </span>
                <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {activeTier === 'standard' ? (
                    <>
                      <li style={{ color: 'var(--ink2)' }}>• Vetted certified professional worker dispatched</li>
                      <li style={{ color: 'var(--ink2)' }}>• Standard quality repair materials and tools</li>
                      <li style={{ color: 'var(--ink2)' }}>• 30-day direct service assurance warranty</li>
                    </>
                  ) : (
                    <>
                      <li style={{ color: 'var(--blue)', fontWeight: 600 }}>• Priority matching (Dispatches in under 30-mins)</li>
                      <li style={{ color: 'var(--blue)', fontWeight: 600 }}>• Premium, high-durability original spare parts</li>
                      <li style={{ color: 'var(--blue)', fontWeight: 600 }}>• Extended 90-day comprehensive service warranty</li>
                      <li style={{ color: 'var(--blue)', fontWeight: 600 }}>• Senior Level-3 Certified Technician assignment</li>
                    </>
                  )}
                </ul>
              </div>

              {backendEligibility?.customerEligibility && (
                <div style={{ marginBottom: '16px' }}>
                  <AlertBanner
                    tone="inf"
                    title={`Plan Eligibility (${backendEligibility.customerEligibility.plan?.name})`}
                    message={`${backendEligibility.customerEligibility.entitlement?.allowFast ? 'FAST Eligible' : 'FAST Locked'} · ${backendEligibility.customerEligibility.entitlement?.allowAdvance ? 'ADVANCE Eligible' : 'ADVANCE Locked'}`}
                  />
                </div>
              )}

              {/* Checkout navigates to live PostgreSQL Booking Engine */}
              <form onSubmit={handleBookNow}>
                <PrimaryButton type="submit" size="l" style={{ width: '100%' }}>
                  {t('serviceDetail.proceedToCheckout')}
                </PrimaryButton>
              </form>
            </GlassCard>
          </div>

        </div>

        {/* BOTTOM SECTION: Card 4 (Reviews) */}
        <GlassCard style={{ padding: '28px', borderRadius: '26px' }}>
          <h3 style={{ fontSize: '1.15rem', color: 'var(--ink)', fontWeight: 700, fontFamily: 'Outfit, sans-serif', marginBottom: '18px' }}>
            {t('serviceDetail.verifiedReviews')} ({service.rating})
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))', gap: '20px' }}>
            {mockReviews.map((r, i) => (
              <div key={i} className="sk" style={{ padding: '18px 20px', borderRadius: '20px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                  <h5 style={{ fontSize: '0.92rem', fontWeight: 700, color: 'var(--navy, #0B1E4F)', margin: 0 }}>{r.name}</h5>
                  <span style={{ fontSize: '0.74rem', color: 'var(--ink-2, #4E5F85)' }}>{r.date}</span>
                </div>
                <RatingStars rating={r.rating} />
                <p style={{ fontSize: '0.84rem', color: 'var(--ink-2, #4E5F85)', lineHeight: 1.5, margin: '8px 0 0 0' }}>
                  {r.text}
                </p>
              </div>
            ))}
          </div>
        </GlassCard>

      </div>

    </div>
  );
};

export default ServiceDetail;
