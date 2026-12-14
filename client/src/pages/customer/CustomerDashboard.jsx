import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import {
  HiOutlineArrowRight,
  HiOutlineCalendarDays,
  HiOutlineClipboardDocumentCheck,
  HiOutlineHome,
  HiOutlineSparkles,
  HiOutlineSquares2X2,
  HiOutlineWallet,
  HiOutlineWrench,
  HiOutlineXMark,
} from 'react-icons/hi2';
import { getSession } from '../../utils/authSession';
import {
  fetchCatalogServices,
  fetchCustomerBookings,
  fetchMySubscription,
} from '../../utils/bookingApi';
import { getLocalizedServiceName } from '../../utils/serviceSearch';
import { getServiceImage } from '../../utils/serviceImages';
import { subscribeRealtimeEvent } from '../../utils/realtimeClient';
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

const DEFAULT_CAT_IMAGE = '/ac-repair-uploaded.png';
const getCategoriesPerPage = () => {
  if (typeof window === 'undefined') return 12;
  if (window.innerWidth <= 639) return 6;
  if (window.innerWidth <= 899) return 9;
  return 12;
};

const CustomerDashboard = () => {
  const { t } = useTranslation();
  const [realBookings, setRealBookings] = useState([]);
  const [activePlan, setActivePlan] = useState(null);
  const [catalogServices, setCatalogServices] = useState([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [selectedCategorySlug, setSelectedCategorySlug] = useState(null);
  const [catPage, setCatPage] = useState(1);
  const [categoriesPerPage, setCategoriesPerPage] = useState(getCategoriesPerPage);
  const servicesDrawerRef = useRef(null);

  useEffect(() => {
    const onResize = () => setCategoriesPerPage(getCategoriesPerPage());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const loadDashboardData = () => {
    fetchCustomerBookings().then(setRealBookings).catch(() => {});
    fetchMySubscription().then((d) => setActivePlan(d.activePlan || null)).catch(() => {});
  };

  useEffect(() => {
    loadDashboardData();
    fetchCatalogServices()
      .then((list) => setCatalogServices(Array.isArray(list) ? list : []))
      .catch(() => setCatalogServices([]))
      .finally(() => setLoadingCatalog(false));

    const unsub = subscribeRealtimeEvent('booking:status_updated', loadDashboardData);
    return () => unsub();
  }, []);

  const getGreeting = () => {
    const hr = new Date().getHours();
    if (hr < 12) return t('common.goodMorning', 'Good Morning');
    if (hr < 17) return t('common.goodAfternoon', 'Good Afternoon');
    return t('common.goodEvening', 'Good Evening');
  };

  const activeStatuses = [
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
  ];
  const activeBookings = realBookings.filter((b) => activeStatuses.includes(b.status));
  const completedCount = realBookings.filter((b) => ['COMPLETED', 'CLOSED'].includes(b.status)).length;

  const stats = [
    {
      iconComponent: HiOutlineCalendarDays,
      value: String(activeBookings.length),
      label: 'Active',
      tone: 'teal',
    },
    {
      iconComponent: HiOutlineClipboardDocumentCheck,
      value: String(completedCount),
      label: 'Completed',
      tone: 'ok',
    },
    {
      iconComponent: HiOutlineWallet,
      value: activePlan ? activePlan.name : 'Free',
      label: 'Plan',
      tone: 'info',
    },
  ];

  // Group live catalog services into clean categories
  const categories = useMemo(() => {
    const map = new Map();
    for (const svc of catalogServices) {
      const cat = svc.category;
      if (!cat?.slug) continue;
      if (!map.has(cat.slug)) {
        map.set(cat.slug, {
          slug: cat.slug,
          name: cat.name,
          sortOrder: cat.sortOrder ?? 99,
          img: CATEGORY_IMAGES[cat.slug] || getServiceImage(svc, DEFAULT_CAT_IMAGE),
          services: [],
          minPrice: svc.basePrice ?? 299,
        });
      }
      const entry = map.get(cat.slug);
      entry.services.push(svc);
      if (typeof svc.basePrice === 'number' && svc.basePrice < entry.minPrice) {
        entry.minPrice = svc.basePrice;
      }
    }
    return Array.from(map.values()).sort((a, b) => a.sortOrder - b.sortOrder);
  }, [catalogServices]);

  const selectedCategory = useMemo(
    () => categories.find((c) => c.slug === selectedCategorySlug) || null,
    [categories, selectedCategorySlug]
  );

  const totalCatPages = Math.max(1, Math.ceil(categories.length / categoriesPerPage));
  const safeCatPage = Math.min(catPage, totalCatPages);
  const pagedCategories = useMemo(() => {
    const start = (safeCatPage - 1) * categoriesPerPage;
    return categories.slice(start, start + categoriesPerPage);
  }, [categories, safeCatPage, categoriesPerPage]);

  const handleSelectCategory = (slug) => {
    setSelectedCategorySlug((prev) => {
      const next = prev === slug ? null : slug;
      if (next) {
        requestAnimationFrame(() => {
          servicesDrawerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        });
      }
      return next;
    });
  };

  const session = getSession();
  const userName = session?.user?.name || 'Customer';

  return (
    <div
      className="page-content customer-dashboard-page"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '16px',
        maxWidth: '1240px',
        margin: '0 auto',
        width: '100%',
        padding: '4px 4px 28px',
      }}
    >
      {/* Compact Welcome Header */}
      <div
        className="dash-welcome-header"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '10px',
        }}
      >
        <h1
          className="page-title"
          style={{
            fontSize: '1.35rem',
            fontWeight: 800,
            color: 'var(--ink)',
            margin: 0,
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontFamily: 'Outfit, sans-serif',
          }}
        >
          {getGreeting()}, {userName}!
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '28px',
              height: '28px',
              borderRadius: '9px',
              background: 'rgba(22, 70, 214, 0.08)',
              color: 'var(--blue)',
            }}
          >
            <HiOutlineSparkles style={{ width: '16px', height: '16px' }} />
          </span>
        </h1>

        <Link
          to="/customer/my-home"
          className="sb gl sm sz-s"
          style={{ textDecoration: 'none' }}
        >
          <HiOutlineHome size={14} /> My Home Vault
        </Link>
      </div>

      {/* Side-by-Side Row: Service Overview + Upcoming Bookings */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))',
          gap: '14px',
          alignItems: 'stretch',
        }}
      >
        {/* Left: Here's what's happening with your services */}
        <GlassCard
          className="sc-smooth-zoom"
          style={{
            padding: '18px 20px',
            borderRadius: '24px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: '14px',
            minWidth: 0,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
            <div>
              <h3
                style={{
                  fontFamily: 'Outfit, sans-serif',
                  fontSize: '0.98rem',
                  fontWeight: 800,
                  color: 'var(--ink)',
                  margin: 0,
                }}
              >
                Service Overview
              </h3>
              <p style={{ fontSize: '0.78rem', color: 'var(--ink2)', margin: '2px 0 0 0' }}>
                Here&apos;s what&apos;s happening with your services.
              </p>
            </div>
            <Link
              to="/customer/wallet"
              style={{
                fontSize: '0.76rem',
                fontWeight: 700,
                color: 'var(--blue)',
                textDecoration: 'none',
                whiteSpace: 'nowrap',
              }}
            >
              Wallet &amp; Points →
            </Link>
          </div>

          <div className="sc-overview-mini-stats">
            {stats.map((stat, i) => (
              <div
                key={i}
                className="sk"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  padding: '11px 12px',
                  borderRadius: '18px',
                  minWidth: 0,
                }}
              >
                <IconTile
                  icon={stat.iconComponent}
                  tone={stat.tone}
                  style={{ width: '32px', height: '32px', fontSize: '15px', borderRadius: '10px', flexShrink: 0 }}
                />
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: '1.05rem',
                      fontWeight: 800,
                      color: 'var(--ink)',
                      lineHeight: 1.1,
                      fontFamily: 'Outfit, sans-serif',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {stat.value}
                  </div>
                  <div style={{ fontSize: '0.7rem', fontWeight: 600, color: 'var(--ink2)', marginTop: '2px' }}>
                    {stat.label}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </GlassCard>

        {/* Right: Upcoming Bookings */}
        <GlassCard
          className="sc-smooth-zoom"
          style={{
            padding: '18px 20px',
            borderRadius: '24px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: '12px',
            minWidth: 0,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
            <h3
              style={{
                fontFamily: 'Outfit, sans-serif',
                fontSize: '0.98rem',
                fontWeight: 800,
                color: 'var(--ink)',
                margin: 0,
              }}
            >
              Upcoming Bookings
            </h3>
            <Link
              to="/customer/bookings"
              style={{
                color: 'var(--blue)',
                fontSize: '0.78rem',
                fontWeight: 700,
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                whiteSpace: 'nowrap',
              }}
            >
              View All <HiOutlineArrowRight size={13} />
            </Link>
          </div>

          {activeBookings.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {activeBookings.slice(0, 2).map((b) => (
                <div
                  key={b.id}
                  className="rw"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    padding: '10px 4px',
                    minWidth: 0,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
                    <IconTile
                      icon={HiOutlineWrench}
                      tone="info"
                      style={{ width: '34px', height: '34px', fontSize: '15px', borderRadius: '12px', flexShrink: 0 }}
                    />
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: '0.86rem',
                          color: 'var(--navy, #0B1E4F)',
                          fontWeight: 700,
                          fontFamily: 'Outfit, sans-serif',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {b.service?.name || 'Service'} ({b.bookingMode})
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--ink-2, #4E5F85)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {b.bookingCode} · {b.assignedWorker?.user?.fullName || 'Matching Nearby Pro'}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                    <StatusPill status={b.status} style={{ fontSize: '0.68rem', padding: '0 9px', height: '24px' }} />
                    <Link
                      to={`/customer/live-tracking/${b.id}`}
                      title="Open Live Tracking"
                      className="sb gl sm"
                      style={{
                        width: '30px',
                        height: '30px',
                        minWidth: '30px',
                        minHeight: '30px',
                        padding: 0,
                        borderRadius: '50%',
                      }}
                    >
                      <HiOutlineArrowRight size={13} />
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div
              className="sk"
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                padding: '14px 16px',
                borderRadius: '18px',
              }}
            >
              <IconTile
                icon={HiOutlineCalendarDays}
                tone="info"
                style={{ width: '34px', height: '34px', fontSize: '16px', flexShrink: 0 }}
              />
              <div style={{ fontSize: '0.8rem', color: 'var(--ink2)' }}>
                <strong style={{ color: 'var(--ink)', display: 'block', fontSize: '0.84rem' }}>
                  No upcoming bookings
                </strong>
                Pick any category below to book a verified specialist.
              </div>
            </div>
          )}
        </GlassCard>
      </div>

      {/* Selected Category Services Panel (appears cleanly when a category card is clicked) */}
      {selectedCategory && (
        <div ref={servicesDrawerRef}>
          <GlassCard
            staticSurface
            style={{
              padding: '18px 20px',
              border: '1.5px solid rgba(22, 70, 214, 0.25)',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '12px',
                marginBottom: '12px',
                flexWrap: 'wrap',
              }}
            >
              <div>
                <h3
                  style={{
                    margin: 0,
                    fontSize: '1.05rem',
                    fontWeight: 800,
                    color: 'var(--navy, #0B1E4F)',
                    fontFamily: 'Outfit, sans-serif',
                  }}
                >
                  {selectedCategory.name} ({selectedCategory.services.length} Services)
                </h3>
                <p style={{ margin: '2px 0 0', fontSize: '0.78rem', color: 'var(--ink-2, #4E5F85)' }}>
                  Select any service below to view details and book.
                </p>
              </div>
              <button
                type="button"
                className="sb gl sm sz-s"
                onClick={() => setSelectedCategorySlug(null)}
              >
                <HiOutlineXMark size={15} /> Close
              </button>
            </div>

            <div className="sc-cat-grid">
              {selectedCategory.services.map((svc) => {
                const svcName = getLocalizedServiceName(svc, t);
                const svcImg = getServiceImage(svc, selectedCategory.img);
                return (
                  <Link
                    key={svc.id}
                    to={`/customer/services/${selectedCategory.slug}/${svc.slug}`}
                    className="express-card gl"
                    style={{
                      textDecoration: 'none',
                      borderRadius: '22px',
                      overflow: 'hidden',
                      display: 'flex',
                      flexDirection: 'column',
                      minWidth: 0,
                    }}
                  >
                    <div className="sc-cat-card-img">
                      <img
                        src={svcImg}
                        alt={svcName}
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
                      <div
                        style={{
                          fontWeight: 700,
                          fontSize: '0.9rem',
                          color: 'var(--ink)',
                          fontFamily: 'Outfit, sans-serif',
                          lineHeight: 1.25,
                        }}
                      >
                        {svcName}
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: '0.84rem', color: 'var(--blue)', fontWeight: 800 }}>
                          ₹{svc.basePrice}
                        </span>
                        <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--ink2)', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                          Book <HiOutlineArrowRight size={12} />
                        </span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          </GlassCard>
        </div>
      )}

      {/* Service Categories Grid (Express Booking Card Size) */}
      <div className="dash-section" style={{ margin: 0 }}>
        <div
          className="dash-section-header"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '12px',
            flexWrap: 'wrap',
            gap: '8px',
          }}
        >
          <div>
            <h3
              className="dash-section-title"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                fontFamily: 'Outfit, sans-serif',
                fontSize: '1.08rem',
                fontWeight: 800,
                color: 'var(--ink)',
                margin: 0,
              }}
            >
              <HiOutlineSquares2X2 style={{ color: 'var(--blue)' }} /> Service Categories
            </h3>
            <p style={{ margin: '2px 0 0 0', color: 'var(--ink2)', fontSize: '0.8rem' }}>
              Click any category to explore its services.
            </p>
          </div>
          <Link
            to="/customer/services"
            style={{
              color: 'var(--blue)',
              fontSize: '0.78rem',
              fontWeight: 700,
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            All Services <HiOutlineArrowRight size={13} />
          </Link>
        </div>

        {loadingCatalog ? (
          <SkeletonCardGrid count={6} className="sc-cat-grid" />
        ) : (
          <>
            <div className="sc-cat-grid">
              {pagedCategories.map((cat) => {
                const isSelected = selectedCategorySlug === cat.slug;
                return (
                  <button
                    type="button"
                    key={cat.slug}
                    onClick={() => handleSelectCategory(cat.slug)}
                    className="express-card gl"
                    style={{
                      textAlign: 'left',
                      padding: 0,
                      border: isSelected ? '2px solid var(--primary, #1646D6)' : undefined,
                      display: 'flex',
                      flexDirection: 'column',
                      overflow: 'hidden',
                      borderRadius: '24px',
                      cursor: 'pointer',
                      minWidth: 0,
                    }}
                  >
                    <div className="sc-cat-card-img">
                      <img
                        src={cat.img}
                        alt={cat.name}
                        loading="eager"
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                        onError={(e) => {
                          if (!e.currentTarget.dataset.fb) {
                            e.currentTarget.dataset.fb = '1';
                            e.currentTarget.src = DEFAULT_CAT_IMAGE;
                          }
                        }}
                      />
                    </div>
                    <div
                      style={{
                        padding: '14px 16px',
                        display: 'flex',
                        flexDirection: 'column',
                        flex: 1,
                        justifyContent: 'space-between',
                        width: '100%',
                        minWidth: 0,
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          justifyContent: 'space-between',
                          gap: '8px',
                          minWidth: 0,
                        }}
                      >
                        <h4
                          style={{
                            fontFamily: 'Outfit, sans-serif',
                            color: 'var(--ink)',
                            fontSize: '0.96rem',
                            fontWeight: 700,
                            margin: 0,
                            lineHeight: 1.25,
                            minWidth: 0,
                          }}
                        >
                          {cat.name}
                        </h4>
                        <span
                          className="pill s-teal"
                          style={{
                            fontSize: '0.66rem',
                            fontWeight: 700,
                            whiteSpace: 'nowrap',
                            flexShrink: 0,
                            padding: '2px 8px',
                          }}
                        >
                          {cat.services.length} Services
                        </span>
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          marginTop: '12px',
                          gap: '6px',
                        }}
                      >
                        <span style={{ color: 'var(--ink2)', fontSize: '0.78rem' }}>
                          From <strong style={{ color: 'var(--blue)', fontSize: '0.98rem', fontWeight: 800 }}>₹{cat.minPrice}</strong>
                        </span>
                        <span
                          className="sb gl sm"
                          style={{
                            width: '32px',
                            height: '32px',
                            minWidth: '32px',
                            minHeight: '32px',
                            padding: 0,
                            borderRadius: '50%',
                            color: isSelected ? 'var(--primary, #1646D6)' : 'var(--navy, #0B1E4F)',
                          }}
                        >
                          <HiOutlineArrowRight size={14} />
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {totalCatPages > 1 && (
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '10px',
                  marginTop: '16px',
                }}
              >
                <span style={{ fontSize: '0.8rem', color: 'var(--ink2)', fontWeight: 600 }}>
                  Showing {(safeCatPage - 1) * categoriesPerPage + 1}–
                  {Math.min(safeCatPage * categoriesPerPage, categories.length)} of {categories.length} categories
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="sb gl sm sz-s"
                    disabled={safeCatPage <= 1}
                    onClick={() => setCatPage((p) => Math.max(1, p - 1))}
                  >
                    Prev
                  </button>
                  {Array.from({ length: totalCatPages }, (_, idx) => idx + 1).map((pageNum) => (
                    <button
                      key={pageNum}
                      type="button"
                      className={pageNum === safeCatPage ? 'pb sz-s' : 'sb gl sm sz-s'}
                      onClick={() => setCatPage(pageNum)}
                    >
                      {pageNum}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="sb gl sm sz-s"
                    disabled={safeCatPage >= totalCatPages}
                    onClick={() => setCatPage((p) => Math.min(totalCatPages, p + 1))}
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default CustomerDashboard;
