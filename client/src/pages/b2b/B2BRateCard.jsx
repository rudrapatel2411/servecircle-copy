import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  HiOutlineArrowRight,
  HiOutlineClock,
  HiOutlineMagnifyingGlass,
  HiOutlineShieldCheck,
  HiOutlineSparkles,
  HiOutlineUserGroup,
} from 'react-icons/hi2';
import { fetchB2BCatalogApi, fetchB2BClientOverview, quoteB2BWorkOrderApi } from '../../utils/b2bApi';
import {
  B2B_CATEGORIES,
  B2B_SERVICES,
  calculateB2BPriceQuote,
  formatRateUnitSuffix,
} from '../../utils/b2bPricing';
import {
  B2B_IMAGE_FALLBACK,
  getB2BCategoryImage,
  getB2BServiceImage,
} from '../../utils/serviceImages';
import '../Dashboard.css';
import './B2BPages.css';

const ENGAGEMENT_OPTIONS = [
  { value: 'ONE_TIME', label: 'One-Time', hint: 'Standard rate' },
  { value: 'MONTHLY_AMC', label: 'Monthly AMC', hint: '15% bundle off' },
  { value: 'QUARTERLY_AMC', label: 'Quarterly AMC', hint: '20% bundle off' },
];

const URGENCY_OPTIONS = [
  { value: 'ROUTINE', label: 'Routine', hint: '0%' },
  { value: 'HIGH_PRIORITY', label: 'High Priority', hint: '+15%' },
  { value: 'EMERGENCY', label: 'Emergency', hint: '+25%' },
];

const SHIFT_OPTIONS = [
  'Morning (08:00 AM - 12:00 PM)',
  'Afternoon (01:00 PM - 05:00 PM)',
  'Evening (05:00 PM - 08:00 PM)',
  'Full Day (09:00 AM - 06:00 PM)',
  'Night Shift (10:00 PM - 05:00 AM)',
];

const B2BRateCard = () => {
  const navigate = useNavigate();
  const simulatorRef = useRef(null);

  const [categories, setCategories] = useState(B2B_CATEGORIES);
  const [services, setServices] = useState(B2B_SERVICES);
  const [activeCategory, setActiveCategory] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [orgHasActiveAmc, setOrgHasActiveAmc] = useState(false);
  const [simulateAmcMember, setSimulateAmcMember] = useState(false);
  const [serverQuote, setServerQuote] = useState(null);

  const [selectedServiceId, setSelectedServiceId] = useState(B2B_SERVICES[0].id);
  const [workersRequired, setWorkersRequired] = useState(B2B_SERVICES[0].includedWorkers);
  const [engagementType, setEngagementType] = useState('ONE_TIME');
  const [urgency, setUrgency] = useState('ROUTINE');
  const [timeSlot, setTimeSlot] = useState(SHIFT_OPTIONS[0]);

  useEffect(() => {
    let cancelled = false;
    fetchB2BCatalogApi()
      .then((res) => {
        if (cancelled) return;
        if (Array.isArray(res?.categories) && res.categories.length > 0) {
          setCategories(res.categories);
        }
        if (Array.isArray(res?.services) && res.services.length > 0) {
          setServices(res.services);
        }
      })
      .catch(() => {});

    fetchB2BClientOverview()
      .then((res) => {
        if (cancelled) return;
        const activeAmc = (res?.contracts || []).some((c) => c.status === 'ACTIVE');
        setOrgHasActiveAmc(activeAmc);
        setSimulateAmcMember(activeAmc);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, []);

  const selectedService = useMemo(
    () => services.find((s) => s.id === selectedServiceId) || services[0] || B2B_SERVICES[0],
    [services, selectedServiceId]
  );

  const selectedCategory = useMemo(
    () => categories.find((c) => c.id === selectedService?.categoryId) || categories[0],
    [categories, selectedService]
  );

  useEffect(() => {
    if (!selectedService) return undefined;
    const reqKey = JSON.stringify({
      id: selectedService.id,
      workersRequired,
      engagementType,
      urgency,
      timeSlot,
      simulateAmcMember,
    });
    let cancelled = false;
    const timer = setTimeout(() => {
      quoteB2BWorkOrderApi({
        serviceId: selectedService.id,
        serviceName: selectedService.name,
        categoryId: selectedService.categoryId,
        workersRequired,
        engagementType,
        urgency,
        timeSlot,
      })
        .then((res) => {
          if (!cancelled && res?.quote && simulateAmcMember === orgHasActiveAmc) {
            setServerQuote({ key: reqKey, quote: res.quote });
          } else if (!cancelled) {
            setServerQuote(null);
          }
        })
        .catch(() => {
          if (!cancelled) setServerQuote(null);
        });
    }, 150);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [selectedService, workersRequired, engagementType, urgency, timeSlot, simulateAmcMember, orgHasActiveAmc]);

  const clientQuote = useMemo(
    () =>
      calculateB2BPriceQuote({
        serviceId: selectedService?.id,
        serviceName: selectedService?.name,
        workersRequired,
        engagementType,
        urgency,
        timeSlot,
        hasActiveAmc: simulateAmcMember,
      }),
    [selectedService, workersRequired, engagementType, urgency, timeSlot, simulateAmcMember]
  );

  const currentReqKey = JSON.stringify({
    id: selectedService?.id,
    workersRequired,
    engagementType,
    urgency,
    timeSlot,
    simulateAmcMember,
  });

  const activeQuote =
    serverQuote && simulateAmcMember === orgHasActiveAmc && serverQuote.key === currentReqKey
      ? serverQuote.quote
      : clientQuote;

  const filteredServices = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return services.filter((svc) => {
      if (activeCategory !== 'ALL' && svc.categoryId !== activeCategory) return false;
      if (!q) return true;
      const catTitle = categories.find((c) => c.id === svc.categoryId)?.title || '';
      return (
        svc.name.toLowerCase().includes(q) ||
        catTitle.toLowerCase().includes(q) ||
        svc.rateUnit.toLowerCase().includes(q)
      );
    });
  }, [services, categories, activeCategory, searchTerm]);

  const handleLoadIntoSimulator = (svc, scroll = true) => {
    setSelectedServiceId(svc.id);
    setWorkersRequired(svc.includedWorkers || 2);
    setEngagementType(svc.rateUnit === 'MONTHLY' ? 'MONTHLY_AMC' : 'ONE_TIME');
    if (scroll && simulatorRef.current) {
      simulatorRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleProceedToBooking = (svc = selectedService, customState = null) => {
    navigate('/b2b/booking', {
      state: customState || {
        serviceId: svc.id,
        workersRequired,
        engagementType,
        urgency,
        timeSlot,
      },
    });
  };

  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <h1 className="page-title">B2B Photo Rate Card &amp; Price Engine</h1>
          <p className="page-subtitle">
            Explore all 8 facility categories, 35 verified SKUs with photos, and simulate authoritative GST quotes before dispatching.
          </p>
        </div>
        <div className="sc-actions-wrap">
          {orgHasActiveAmc && (
            <span
              style={{
                background: '#dcfce7',
                color: '#166534',
                border: '1px solid #86efac',
                borderRadius: '999px',
                padding: '6px 14px',
                fontSize: '0.78rem',
                fontWeight: 800,
              }}
            >
              Active AMC Org · -5% Benefit Applied
            </span>
          )}
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => handleProceedToBooking(selectedService)}
          >
            Open Bulk Work Order Booking <HiOutlineArrowRight />
          </button>
        </div>
      </div>

      {/* ── Authoritative Interactive Price Engine Simulator ───────────────────── */}
      <section ref={simulatorRef} className="b2b-card b2b-sim-shell" aria-label="Interactive B2B Price Engine Simulator">
        <div className="b2b-sim-controls">
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '14px' }}>
            <img
              src={getB2BServiceImage(selectedService, selectedService?.categoryId)}
              alt={selectedService?.name}
              onError={(e) => { e.currentTarget.src = B2B_IMAGE_FALLBACK; }}
              style={{ width: '68px', height: '52px', borderRadius: '12px', objectFit: 'cover', flexShrink: 0, border: '1px solid #e2e8f0' }}
            />
            <div style={{ minWidth: 0 }}>
              <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#2563eb', textTransform: 'uppercase', letterSpacing: '0.05em', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                <HiOutlineSparkles /> Live Price Engine Simulator
              </span>
              <h2 style={{ fontSize: '1.1rem', fontWeight: 800, color: '#0f172a', margin: '2px 0 0', lineHeight: 1.3 }}>
                {selectedCategory?.title}
              </h2>
            </div>
          </div>

          <div className="b2b-form-grid">
            <div className="input-group" style={{ gridColumn: '1 / -1' }}>
              <label>Select Rate-Card Service ({services.length} SKUs)</label>
              <select
                value={selectedServiceId}
                onChange={(e) => {
                  const svc = services.find((s) => s.id === e.target.value);
                  if (svc) handleLoadIntoSimulator(svc, false);
                }}
              >
                {categories.map((cat) => (
                  <optgroup key={cat.id} label={cat.title}>
                    {services
                      .filter((s) => s.categoryId === cat.id)
                      .map((svc) => (
                        <option key={svc.id} value={svc.id}>
                          {svc.name} — ₹{svc.baseRateInr.toLocaleString('en-IN')}
                          {formatRateUnitSuffix(svc.rateUnit)} ({svc.includedWorkers} crew)
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>
            </div>

            <div className="input-group">
              <label>Crew Size ({selectedService.includedWorkers} included)</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ minWidth: '40px', padding: '8px 0' }}
                  onClick={() => setWorkersRequired((w) => Math.max(1, Number(w) - 1))}
                  aria-label="Decrease crew count"
                >
                  −
                </button>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={workersRequired}
                  onChange={(e) => setWorkersRequired(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
                  style={{ textAlign: 'center', fontWeight: 800 }}
                />
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ minWidth: '40px', padding: '8px 0' }}
                  onClick={() => setWorkersRequired((w) => Math.min(50, Number(w) + 1))}
                  aria-label="Increase crew count"
                >
                  +
                </button>
              </div>
            </div>

            <div className="input-group">
              <label>Shift Timing</label>
              <select value={timeSlot} onChange={(e) => setTimeSlot(e.target.value)}>
                {SHIFT_OPTIONS.map((slot) => (
                  <option key={slot} value={slot}>
                    {slot}
                    {slot.includes('Night') ? ' (+15%)' : slot.includes('Full Day') && selectedService.rateUnit === 'VISIT' ? ' (+20%)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="input-group" style={{ gridColumn: '1 / -1' }}>
              <label>Engagement Cycle</label>
              <div className="b2b-pill-group">
                {ENGAGEMENT_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className={`b2b-sim-pill ${engagementType === opt.value ? 'active' : ''}`}
                    onClick={() => setEngagementType(opt.value)}
                  >
                    <span>{opt.label}</span>
                    <small>{opt.hint}</small>
                  </button>
                ))}
              </div>
            </div>

            <div className="input-group" style={{ gridColumn: '1 / -1' }}>
              <label>Urgency &amp; AMC Member Benefit</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                {URGENCY_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className={`b2b-sim-pill ${urgency === opt.value ? 'active' : ''}`}
                    onClick={() => setUrgency(opt.value)}
                  >
                    <span>{opt.label}</span>
                    <small>{opt.hint}</small>
                  </button>
                ))}
                <button
                  type="button"
                  className={`b2b-sim-pill ${simulateAmcMember ? 'active amc' : ''}`}
                  onClick={() => setSimulateAmcMember((v) => !v)}
                >
                  <HiOutlineShieldCheck />
                  <span>Active AMC (-5%)</span>
                  <small>{simulateAmcMember ? 'ON' : 'OFF'}</small>
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="b2b-sim-quote-panel">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', gap: '8px' }}>
            <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#1e40af', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Itemized Quote Breakdown
            </span>
            <span style={{ fontSize: '0.72rem', fontWeight: 700, background: '#dbeafe', color: '#1d4ed8', padding: '3px 9px', borderRadius: '999px' }}>
              {selectedService.rateUnit}
            </span>
          </div>

          <div className="b2b-price-breakdown sk">
            <div className="b2b-price-row">
              <span>Base Package ({activeQuote.includedWorkers} crew)</span>
              <strong className="sc-tnum">₹{activeQuote.basePackageInr.toLocaleString('en-IN')}</strong>
            </div>
            {activeQuote.extraCrewInr > 0 && (
              <div className="b2b-price-row">
                <span>Extra Crew (+{activeQuote.extraWorkersCount} × ₹{activeQuote.perExtraWorkerInr.toLocaleString('en-IN')})</span>
                <span className="sc-tnum">+₹{activeQuote.extraCrewInr.toLocaleString('en-IN')}</span>
              </div>
            )}
            {activeQuote.workersRequested < activeQuote.includedWorkers && (
              <div className="b2b-price-row">
                <span>Reduced Crew Floor ({activeQuote.workersRequested}/{activeQuote.includedWorkers} · min 75%)</span>
                <span className="sc-tnum">₹{activeQuote.singleExecutionCostInr.toLocaleString('en-IN')}</span>
              </div>
            )}
            {activeQuote.engagementMultiplier !== 1 && (
              <div className="b2b-price-row discount">
                <span>{activeQuote.engagementNote}</span>
                <span className="sc-tnum">
                  {activeQuote.tenureDiscountInr > 0 ? `Saved ₹${activeQuote.tenureDiscountInr.toLocaleString('en-IN')}` : `${activeQuote.engagementMultiplier}x`}
                </span>
              </div>
            )}
            {activeQuote.urgencySurchargeInr > 0 && (
              <div className="b2b-price-row surcharge">
                <span>Urgency Dispatch (+{activeQuote.urgencySurchargePct}%)</span>
                <span className="sc-tnum">+₹{activeQuote.urgencySurchargeInr.toLocaleString('en-IN')}</span>
              </div>
            )}
            {activeQuote.shiftSurchargeInr > 0 && (
              <div className="b2b-price-row surcharge">
                <span>Shift Surcharge (+{activeQuote.shiftSurchargePct}%)</span>
                <span className="sc-tnum">+₹{activeQuote.shiftSurchargeInr.toLocaleString('en-IN')}</span>
              </div>
            )}
            {activeQuote.amcMemberDiscountInr > 0 && (
              <div className="b2b-price-row discount">
                <span>Active AMC Member (-{activeQuote.amcMemberDiscountPct}%)</span>
                <span className="sc-tnum">-₹{activeQuote.amcMemberDiscountInr.toLocaleString('en-IN')}</span>
              </div>
            )}
            <div className="b2b-price-row" style={{ borderTop: '1px solid #e2e8f0', paddingTop: '7px' }}>
              <span>Taxable Subtotal + {activeQuote.gstPct}% GST</span>
              <span className="sc-tnum">
                ₹{activeQuote.taxableSubtotalInr.toLocaleString('en-IN')} + ₹{activeQuote.gstAmountInr.toLocaleString('en-IN')}
              </span>
            </div>
            <div className="b2b-price-total">
              <span>Total Payable</span>
              <span className="sc-tnum">₹{activeQuote.totalAmountInr.toLocaleString('en-IN')}</span>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-primary"
            style={{ width: '100%', marginTop: '12px', padding: '12px', fontWeight: 800 }}
            onClick={() => handleProceedToBooking(selectedService)}
          >
            Book This Configuration in Bulk Dispatch <HiOutlineArrowRight />
          </button>
        </div>
      </section>

      {/* ── Search & Category Filter Strip ─────────────────────────────────────── */}
      <div className="b2b-filter-bar">
        <div className="b2b-search-wrap">
          <HiOutlineMagnifyingGlass className="b2b-search-icon" />
          <input
            type="search"
            placeholder="Search any of the 35 B2B facility services (e.g. chiller, fogging, water tank)..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
        <div className="b2b-cat-tabs" role="tablist" aria-label="Filter B2B services by category">
          <button
            type="button"
            className={`b2b-cat-tab ${activeCategory === 'ALL' ? 'active' : ''}`}
            onClick={() => setActiveCategory('ALL')}
          >
            All Categories ({services.length})
          </button>
          {categories.map((cat) => {
            const count = services.filter((s) => s.categoryId === cat.id).length;
            return (
              <button
                key={cat.id}
                type="button"
                className={`b2b-cat-tab ${activeCategory === cat.id ? 'active' : ''}`}
                onClick={() => setActiveCategory(cat.id)}
              >
                <img
                  src={getB2BCategoryImage(cat.id)}
                  alt=""
                  onError={(e) => { e.currentTarget.src = B2B_IMAGE_FALLBACK; }}
                />
                <span>{cat.title} ({count})</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Visual Photo Catalog Grid (All 35 SKUs) ────────────────────────────── */}
      {filteredServices.length === 0 ? (
        <div className="b2b-card" style={{ textAlign: 'center', padding: '36px 20px' }}>
          <p style={{ margin: '0 0 12px', color: '#475569', fontWeight: 600 }}>
            No B2B services matched &ldquo;{searchTerm}&rdquo;.
          </p>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => {
              setSearchTerm('');
              setActiveCategory('ALL');
            }}
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="sc-auto-grid-wide">
          {filteredServices.map((svc) => {
            const cat = categories.find((c) => c.id === svc.categoryId);
            const isSelected = svc.id === selectedServiceId;
            return (
              <div
                key={svc.id}
                className="b2b-card b2b-svc-card"
                style={isSelected ? { outline: '2px solid #2563eb' } : undefined}
              >
                <div className="b2b-svc-media">
                  <img
                    src={getB2BServiceImage(svc, svc.categoryId)}
                    alt={svc.name}
                    loading="lazy"
                    onError={(e) => { e.currentTarget.src = B2B_IMAGE_FALLBACK; }}
                  />
                  <div className="b2b-media-scrim" />
                  <span className="b2b-media-badge">
                    {svc.rateUnit === 'MONTHLY' ? 'Monthly Retainer' : svc.rateUnit === 'ANNUAL' ? 'Annual AMC' : 'Per Visit'}
                  </span>
                  <span className="b2b-media-badge-right">
                    <HiOutlineClock style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                    {svc.durationLabel}
                  </span>
                </div>
                <div className="b2b-svc-body">
                  <div>
                    <div style={{ fontSize: '0.72rem', fontWeight: 800, color: cat?.color || 'var(--blue)', textTransform: 'uppercase', marginBottom: '4px' }}>
                      {cat?.title}
                    </div>
                    <h3 style={{ fontSize: '1.02rem', color: 'var(--ink)', margin: '0 0 8px', lineHeight: 1.38 }}>
                      {svc.name}
                    </h3>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px', marginBottom: '4px', flexWrap: 'wrap' }}>
                      <span className="sc-tnum" style={{ fontSize: '1.38rem', fontWeight: 800, color: 'var(--blue)' }}>
                        ₹{svc.baseRateInr.toLocaleString('en-IN')}
                      </span>
                      <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#475569' }}>
                        {formatRateUnitSuffix(svc.rateUnit)}
                      </span>
                      <span style={{ fontSize: '0.74rem', color: '#64748b', fontWeight: 600 }}>+ 18% GST</span>
                    </div>
                    <div style={{ fontSize: '0.76rem', color: '#64748b', marginBottom: '12px' }}>
                      <HiOutlineUserGroup style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                      {svc.defaultCrewLabel} · +₹{svc.perExtraWorkerInr.toLocaleString('en-IN')}/extra worker
                    </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                    <button
                      type="button"
                      className="btn btn-outline"
                      style={{ padding: '9px 10px', fontSize: '0.82rem', fontWeight: 700 }}
                      onClick={() => handleLoadIntoSimulator(svc, true)}
                    >
                      Simulate Price
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ padding: '9px 10px', fontSize: '0.82rem', fontWeight: 700 }}
                      onClick={() =>
                        handleProceedToBooking(svc, {
                          serviceId: svc.id,
                          workersRequired: svc.includedWorkers,
                          engagementType: svc.rateUnit === 'MONTHLY' ? 'MONTHLY_AMC' : 'ONE_TIME',
                          urgency: 'ROUTINE',
                          timeSlot: SHIFT_OPTIONS[0],
                        })
                      }
                    >
                      Book Now
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default B2BRateCard;
