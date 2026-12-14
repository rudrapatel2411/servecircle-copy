import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import {
  HiOutlineArrowRight,
  HiOutlineCamera,
  HiOutlineMagnifyingGlass,
  HiOutlineMicrophone,
  HiOutlineShieldCheck,
  HiOutlineSparkles,
  HiOutlineUserGroup,
  HiOutlineVideoCamera,
  HiOutlineXMark,
} from 'react-icons/hi2';
import { fetchCatalogServices } from '../../utils/bookingApi';
import {
  getLocalizedServiceName,
  searchServicesSmart,
} from '../../utils/serviceSearch';
import { getServiceImage } from '../../utils/serviceImages';
import { GlassCard, IconTile, SkeletonCardGrid, StatusPill } from '../../components/ui';
import '../Dashboard.css';
import './CustomerPages.css';

const CATEGORY_IMAGES = {
  'home-repairs': '/ac-repair-uploaded.png',
  'vehicle-services': '/car-wash-uploaded.png',
  cleaning: '/sofa-cleaning-uploaded.jpg',
  'home-it': '/wifi-setup-uploaded.jpg',
  'care-family': '/elder-care-uploaded.jpg',
  'utility-daily': '/ironing-help-uploaded.jpg',
  'learning-support': '/home-tuition-uploaded.jpg',
  'property-services': '/tenant-ready-uploaded.jpg',
  'festive-seasonal': '/diwali-prep-uploaded.png',
  'furniture-decor': '/furniture-assembly-uploaded.jpg',
  'garden-outdoor': '/garden-design-uploaded.jpg',
  relocation: '/packers-helper-uploaded.jpg',
  'health-wellness': '/yoga-instructor-uploaded.jpg',
  'kids-elderly': '/elder-care-uploaded.jpg',
  'pet-services': 'https://images.unsplash.com/photo-1541599540903-216a46ca1dc0?auto=format&fit=crop&w=360&q=75',
  'food-kitchen': '/cook-for-day-uploaded.jpg',
  'travel-commute': '/driver-demand-uploaded.jpg',
  'society-management': '/key-management-uploaded.jpg',
};

const DEFAULT_SVC_IMAGE = '/ac-repair-uploaded.png';

const bundlesData = [
  {
    id: 'new-home-setup',
    title: 'New Home Setup Combo',
    description: 'Wi-Fi router setup, video doorbell install, and full home deep cleaning before move-in.',
    price: 3299,
    originalPrice: 3999,
    savings: '17% OFF',
    servicesList: ['Wi-Fi & Router Setup', 'Video Doorbell Installation', 'Full Home Deep Cleaning'],
    badge: 'Popular',
  },
  {
    id: 'monsoon-prep',
    title: 'Monsoon Home Protection Pack',
    description: 'Roof waterproofing, drain & pipe check, and AC service tune-up before heavy rain.',
    price: 2999,
    originalPrice: 3499,
    savings: '14% OFF',
    servicesList: ['Roof Waterproofing', 'Plumber & Leakage Repair', 'AC Repair & Service'],
    badge: 'Seasonal',
  },
  {
    id: 'senior-care-pack',
    title: 'Senior Citizen Care Combo',
    description: 'Weekly senior care attendant visits plus phone & computer help for elders.',
    price: 1199,
    originalPrice: 1398,
    savings: '₹199 Off',
    servicesList: ['Senior Citizen Care Attendant', 'Phone & Computer Help for Seniors'],
    badge: 'Care Pack',
  },
];

const SUGGESTION_CHIPS = [
  'AC not cooling',
  'Bathroom tap leaking',
  'Full home safai',
  'Fan or switch repair',
  'Salon at home',
  'Car wash',
  'Lock & key maker',
];

const BrowseServices = () => {
  const { t, i18n } = useTranslation();
  const [searchQuery, setSearchQuery] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [catalogServices, setCatalogServices] = useState([]);
  const [loadingServices, setLoadingServices] = useState(true);
  const recognitionRef = useRef(null);

  useEffect(() => {
    fetchCatalogServices()
      .then((list) => setCatalogServices(Array.isArray(list) ? list : []))
      .catch(() => setCatalogServices([]))
      .finally(() => setLoadingServices(false));
  }, []);

  const handleVoiceSearch = () => {
    if (isListening) {
      if (recognitionRef.current) recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert(
        t(
          'browseServices.voiceSearchUnsupported',
          'Voice search is not supported in this browser. Please try Google Chrome!'
        )
      );
      return;
    }

    const recognition = new SpeechRecognition();
    const currentLang = i18n.language;
    recognition.lang = currentLang === 'hi' ? 'hi-IN' : currentLang === 'gu' ? 'gu-IN' : 'en-IN';
    recognition.interimResults = true;
    recognition.continuous = false;

    recognition.onstart = () => setIsListening(true);
    recognition.onerror = () => setIsListening(false);
    recognition.onend = () => setIsListening(false);
    recognition.onresult = (event) => {
      let transcript = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript;
      }
      setSearchQuery(transcript);
    };

    recognitionRef.current = recognition;
    recognition.start();
  };

  const hasQuery = searchQuery.trim().length > 0;
  const matchedServices = useMemo(
    () => (hasQuery ? searchServicesSmart(catalogServices, searchQuery, t) : []),
    [catalogServices, searchQuery, hasQuery, t]
  );

  return (
    <div
      className="page-content"
      style={{
        minHeight: '92vh',
        maxWidth: '1240px',
        margin: '0 auto',
        width: '100%',
        padding: '8px 4px 32px',
      }}
    >
      {/* ===== GLASS TEMPLATE SEARCH BAR (.fw.sk) ===== */}
      <div style={{ position: 'relative', marginBottom: '26px', zIndex: isSearchFocused ? 870 : 1 }}>
        <div className="fw sk" style={{ borderRadius: '9999px', paddingRight: '8px', height: '54px' }}>
          <HiOutlineMagnifyingGlass className="ti" style={{ color: 'var(--primary, #1646D6)', fontSize: '1.15rem' }} />
          <input
            type="text"
            className="fld"
            placeholder="Search services (AC, plumber, cleaning...)"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onFocus={() => setIsSearchFocused(true)}
            onBlur={() => setTimeout(() => setIsSearchFocused(false), 200)}
          />
          {hasQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="xb"
              aria-label="Clear search"
            >
              <HiOutlineXMark size={15} />
            </button>
          )}
          <button
            type="button"
            onClick={handleVoiceSearch}
            className="nt gl sm"
            style={{
              width: '38px',
              height: '38px',
              color: isListening ? '#E0352B' : 'var(--primary, #1646D6)',
              flexShrink: 0,
            }}
            title={t('browseServices.speakToSearchTitle', 'Search by speaking')}
            aria-label={t('browseServices.speakToSearchTitle', 'Search by speaking')}
          >
            <HiOutlineMicrophone size={17} />
          </button>
        </div>

        {/* Popular Search Suggestions */}
        {isSearchFocused && !hasQuery && (
          <div
            className="gl gl-static sc-search-popover"
            style={{
              position: 'absolute',
              top: 'calc(100% + 10px)',
              left: 0,
              right: 0,
              padding: '18px 20px',
              zIndex: 880,
              borderRadius: '24px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h4
                style={{
                  margin: 0,
                  fontSize: '0.94rem',
                  color: 'var(--navy, #0B1E4F)',
                  fontWeight: 700,
                  fontFamily: 'Outfit, sans-serif',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <IconTile icon={HiOutlineMagnifyingGlass} tone="info" style={{ width: '30px', height: '30px', fontSize: '15px' }} />
                Popular Searches
              </h4>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {SUGGESTION_CHIPS.map((text) => (
                <button
                  key={text}
                  type="button"
                  className="chip gl sm"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setSearchQuery(text);
                    setIsSearchFocused(false);
                  }}
                >
                  {text}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Quick 1-Tap Popular Tags Strip (horizontal scroll on phone, clean wrap on desktop) */}
      {!hasQuery && (
        <div className="sc-chip-scroll" style={{ marginTop: '-12px', marginBottom: '22px' }}>
          <button
            type="button"
            className="chip gl sm"
            onClick={() => window.dispatchEvent(new CustomEvent('servecircle:open-ai-chat', { detail: { openPhoto: false } }))}
            style={{
              background: 'linear-gradient(135deg, rgba(76, 134, 255, 0.14), rgba(22, 70, 214, 0.10))',
              borderColor: 'rgba(22, 70, 214, 0.28)',
              color: 'var(--primary, #1646D6)',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <HiOutlineSparkles size={14} /> Ask AI
          </button>
          <button
            type="button"
            className="chip gl sm"
            onClick={() => window.dispatchEvent(new CustomEvent('servecircle:open-ai-chat', { detail: { openPhoto: true } }))}
            style={{
              borderColor: 'rgba(22, 70, 214, 0.22)',
              color: 'var(--navy, #0B1E4F)',
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <HiOutlineCamera size={14} /> Scan Problem Photo
          </button>
          {SUGGESTION_CHIPS.map((text) => (
            <button
              key={text}
              type="button"
              className="chip gl sm"
              onClick={() => setSearchQuery(text)}
            >
              {text}
            </button>
          ))}
        </div>
      )}

      {/* ===== LIVE SERVICE SEARCH RESULTS (SERVICES ONLY, NO CATEGORIES) ===== */}
      {hasQuery && (
        <div style={{ marginBottom: '32px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '8px' }}>
            <h3 style={{ fontSize: '1.15rem', color: 'var(--navy, #0B1E4F)', fontWeight: 800, fontFamily: 'Outfit, sans-serif', margin: 0 }}>
              Matching Services ({matchedServices.length})
            </h3>
            <button
              type="button"
              className="sb gl sm sz-s"
              onClick={() => setSearchQuery('')}
            >
              Clear Search
            </button>
          </div>

          {loadingServices ? (
            <SkeletonCardGrid count={6} className="sc-cat-grid" />
          ) : matchedServices.length > 0 ? (
            <div className="sc-cat-grid">
              {matchedServices.slice(0, 24).map((svc) => {
                const catSlug = svc.category?.slug || 'home-repairs';
                const localizedName = getLocalizedServiceName(svc, t);
                const imgUrl = getServiceImage(svc, CATEGORY_IMAGES[catSlug] || DEFAULT_SVC_IMAGE);
                return (
                  <Link
                    key={svc.id || svc.slug}
                    to={`/customer/services/${catSlug}/${svc.slug}`}
                    className="express-card gl"
                    style={{
                      textDecoration: 'none',
                      display: 'flex',
                      flexDirection: 'column',
                      overflow: 'hidden',
                      borderRadius: '24px',
                      minWidth: 0,
                    }}
                  >
                    <div className="sc-cat-card-img">
                      <img
                        src={imgUrl}
                        alt={localizedName}
                        loading="lazy"
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                      />
                    </div>
                    <div
                      style={{
                        padding: '12px 14px',
                        display: 'flex',
                        flexDirection: 'column',
                        flex: 1,
                        justifyContent: 'space-between',
                        gap: '8px',
                      }}
                    >
                      <h4
                        style={{
                          margin: 0,
                          fontSize: '0.94rem',
                          fontWeight: 700,
                          color: 'var(--ink)',
                          fontFamily: 'Outfit, sans-serif',
                          lineHeight: 1.25,
                        }}
                      >
                        {localizedName}
                      </h4>
                      <div style={{ fontSize: '0.9rem', fontWeight: 800, color: 'var(--blue)' }}>
                        ₹{svc.basePrice}
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          ) : (
            <GlassCard style={{ padding: '20px' }}>
              <div style={{ fontWeight: 700, color: 'var(--ink)', marginBottom: '6px' }}>
                No exact match for &ldquo;{searchQuery}&rdquo;
              </div>
              <p style={{ margin: '0 0 12px', fontSize: '0.84rem', color: 'var(--ink2)' }}>
                Try simple words like <strong>AC</strong>, <strong>Plumber</strong>, <strong>Electrician</strong>, <strong>Safai</strong>, <strong>Car Wash</strong>, or <strong>Locksmith</strong>.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {SUGGESTION_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    className="chip gl sm"
                    onClick={() => setSearchQuery(chip)}
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </GlassCard>
          )}
        </div>
      )}

      {/* ===== QUICK TOOLS ===== */}
      <div className="sc-smart-features-section" style={{ marginBottom: '26px' }}>
        <h3
          style={{
            fontSize: '1.1rem',
            color: 'var(--ink)',
            fontWeight: 700,
            fontFamily: 'Outfit, sans-serif',
            marginBottom: '12px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          Quick Tools
        </h3>
        <div
          className="sc-smart-features-grid"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(240px, 100%), 1fr))',
            gap: '14px',
          }}
        >
          <Link
            to="/customer/my-home"
            className="glass is-clickable sc-smart-feature-card"
            style={{ padding: '18px', display: 'flex', gap: '12px', alignItems: 'flex-start', textDecoration: 'none', borderRadius: '22px' }}
          >
            <IconTile icon={HiOutlineShieldCheck} tone="teal" />
            <div>
              <h4 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--ink)', fontFamily: 'Outfit, sans-serif', margin: 0 }}>
                My Home
              </h4>
              <p className="sc-smart-feature-desc" style={{ fontSize: '0.8rem', color: 'var(--ink2)', margin: '5px 0 0 0', lineHeight: 1.4 }}>
                Appliances, maintenance &amp; warranties.
              </p>
            </div>
          </Link>

          <Link
            to="/customer/video-consultation"
            className="glass is-clickable sc-smart-feature-card"
            style={{ padding: '18px', display: 'flex', gap: '12px', alignItems: 'flex-start', textDecoration: 'none', borderRadius: '22px' }}
          >
            <IconTile icon={HiOutlineVideoCamera} tone="violet" />
            <div>
              <h4 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--ink)', fontFamily: 'Outfit, sans-serif', margin: 0 }}>
                Video Help
              </h4>
              <p className="sc-smart-feature-desc" style={{ fontSize: '0.8rem', color: 'var(--ink2)', margin: '5px 0 0 0', lineHeight: 1.4 }}>
                Quick expert video call from ₹149.
              </p>
            </div>
          </Link>

          <Link
            to="/customer/group-booking"
            className="glass is-clickable sc-smart-feature-card"
            style={{ padding: '18px', display: 'flex', gap: '12px', alignItems: 'flex-start', textDecoration: 'none', borderRadius: '22px' }}
          >
            <IconTile icon={HiOutlineUserGroup} tone="ok" />
            <div>
              <h4 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--ink)', fontFamily: 'Outfit, sans-serif', margin: 0 }}>
                Group Booking
              </h4>
              <p className="sc-smart-feature-desc" style={{ fontSize: '0.8rem', color: 'var(--ink2)', margin: '5px 0 0 0', lineHeight: 1.4 }}>
                Book with society neighbors &amp; save 20%.
              </p>
            </div>
          </Link>
        </div>
      </div>

      {/* ===== SUPER SAVER COMBO BUNDLES ===== */}
      <div style={{ marginBottom: '28px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
          <h3 style={{ fontSize: '1.1rem', color: 'var(--ink)', fontWeight: 700, fontFamily: 'Outfit, sans-serif', margin: 0 }}>
            Combo Bundles
          </h3>
          <span style={{ fontSize: '0.78rem', color: 'var(--blue)', fontWeight: 600 }}>Bundle savings</span>
        </div>
        <div
          className="sc-combo-bundles-grid sc-mobile-hscroll"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))',
            gap: '14px',
          }}
        >
          {bundlesData.map((b) => (
            <GlassCard
              key={b.id}
              clickable={true}
              style={{
                padding: '18px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                borderRadius: '22px',
              }}
            >
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                  <StatusPill status="in progress">{b.badge}</StatusPill>
                  <StatusPill status="completed">{b.savings}</StatusPill>
                </div>
                <h4 style={{ fontSize: '1.02rem', fontWeight: 700, color: 'var(--ink)', fontFamily: 'Outfit, sans-serif', margin: '2px 0 6px' }}>
                  {b.title}
                </h4>
                <ul style={{ listStyle: 'none', margin: '6px 0 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: '5px' }}>
                  {b.servicesList.map((s, i) => (
                    <li key={i} style={{ fontSize: '0.8rem', color: 'var(--ink2)', display: 'flex', alignItems: 'center', gap: '7px' }}>
                      <span style={{ color: 'var(--blue)' }}>•</span> {s}
                    </li>
                  ))}
                </ul>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '14px', borderTop: '1px solid rgba(22, 70, 214, 0.08)', paddingTop: '12px' }}>
                <div>
                  <span style={{ fontSize: '0.78rem', textDecoration: 'line-through', color: 'var(--ink3)' }}>₹{b.originalPrice}</span>
                  <div style={{ fontSize: '1.22rem', fontWeight: 800, color: 'var(--ink)', fontFamily: 'Outfit, sans-serif' }}>₹{b.price}</div>
                </div>
                <Link
                  to={`/customer/book?service=${encodeURIComponent(b.title)}&category=home-repairs&price=${b.price}`}
                  className="pb sz-s"
                  style={{ textDecoration: 'none' }}
                >
                  Book Combo
                </Link>
              </div>
            </GlassCard>
          ))}
        </div>
      </div>
    </div>
  );
};

export default BrowseServices;
