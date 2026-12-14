import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  HiOutlineArrowRight,
  HiOutlineEnvelope,
  HiOutlineLockClosed,
  HiOutlineExclamationCircle,
  HiOutlineUser,
  HiOutlineBriefcase,
  HiOutlineShieldCheck,
  HiOutlineBuildingOffice2,
  HiOutlineMapPin,
  HiOutlineCheckCircle,
  HiOutlineEye,
  HiOutlineEyeSlash,
} from 'react-icons/hi2';
import { useTranslation } from 'react-i18next';
import { requestAuth, resolveApiUrl, roleHome, saveSession } from '../../utils/authSession.js';
import { setWorkerSession } from '../worker/workerApi.js';
import LanguageToggle from '../../components/LanguageToggle';
import { AlertBanner, IconTile } from '../../components/ui';
import JUNIOR_WORKER_OPTIONS from '../../data/juniorWorkers.json';
import './AuthPages.css';

// ── 5 Customer Accounts ─────────────────────────────────────────────
const CUSTOMER_OPTIONS = [
  { name: 'Rahul Shah', email: 'rahul.shah@gmail.com', password: 'customer123', balance: '₹2,450' },
  { name: 'Priya Patel', email: 'priya.patel@gmail.com', password: 'customer123', balance: '₹1,800' },
  { name: 'Amit Mehta', email: 'amit.mehta@gmail.com', password: 'customer123', balance: '₹3,200' },
  { name: 'Neha Desai', email: 'neha.desai@gmail.com', password: 'customer123', balance: '₹950' },
  { name: 'Krunal Joshi', email: 'krunal.joshi@gmail.com', password: 'customer123', balance: '₹4,100' },
];

// ── 19 Worker Accounts (All 19 Services) ────────────────────────────
const WORKER_OPTIONS = [
  { num: 1, service: 'Home Repairs', email: 'homerepairs.worker@gmail.com', password: 'worker123' },
  { num: 2, service: 'Vehicle Services', email: 'vehicleservices.worker@gmail.com', password: 'worker123' },
  { num: 3, service: 'Cleaning & Hygiene', email: 'cleaninghygiene.worker@gmail.com', password: 'worker123' },
  { num: 4, service: 'Home IT & Smart Devices', email: 'homeit.worker@gmail.com', password: 'worker123' },
  { num: 5, service: 'Care & Family', email: 'carefamily.worker@gmail.com', password: 'worker123' },
  { num: 6, service: 'Utility & Daily Help', email: 'dailyhelp.worker@gmail.com', password: 'worker123' },
  { num: 7, service: 'Learning & Support', email: 'learningsupport.worker@gmail.com', password: 'worker123' },
  { num: 8, service: 'Property & Society', email: 'propertysociety.worker@gmail.com', password: 'worker123' },
  { num: 9, service: 'Seasonal & Festive', email: 'seasonalworker@gmail.com', password: 'worker123' },
  { num: 10, service: 'Furniture & Decor', email: 'furnituredecor.worker@gmail.com', password: 'worker123' },
  { num: 11, service: 'Garden & Outdoor', email: 'gardenoutdoor.worker@gmail.com', password: 'worker123' },
  { num: 12, service: 'Packers & Movers', email: 'packersmovers.worker@gmail.com', password: 'worker123' },
  { num: 13, service: 'Health & Wellness', email: 'healthwellness.worker@gmail.com', password: 'worker123' },
  { num: 14, service: 'Kids & Elderly Care', email: 'familycare.worker@gmail.com', password: 'worker123' },
  { num: 15, service: 'Pet Services', email: 'petservices.worker@gmail.com', password: 'worker123' },
  { num: 16, service: 'Food Kitchen', email: 'foodkitchen.worker@gmail.com', password: 'worker123' },
  { num: 17, service: 'Travel & Commute', email: 'travelcommute.worker@gmail.com', password: 'worker123' },
  { num: 18, service: 'Society Management', email: 'societymanagement.worker@gmail.com', password: 'worker123' },
  { num: 19, service: 'Events Hub', email: 'eventshub.worker@gmail.com', password: 'worker123' },
];

const ROOKIE_WORKER_OPTIONS = [
  { num: 1, name: 'Rohan Parmar', skill: 'AC Technician (Active Day 15/45)', email: 'rookie.ac@gmail.com', password: 'worker123' },
  { num: 2, name: 'Mahesh Chauhan', skill: 'Plumber (Pending Schedule)', email: 'rookie.plumber@gmail.com', password: 'worker123' },
  { num: 3, name: 'Deepak Solanki', skill: 'Fresh Rookie (Choose Service)', email: 'rookie.fresh@gmail.com', password: 'worker123' },
];

const JUNIOR_CATEGORIES = Array.from(
  JUNIOR_WORKER_OPTIONS.reduce((map, j) => {
    const prev = map.get(j.categorySlug) || { slug: j.categorySlug, name: j.categoryName, count: 0 };
    prev.count += 1;
    map.set(j.categorySlug, prev);
    return map;
  }, new Map()).values()
);

const ADMIN_OPTION = { name: 'Admin System', email: 'admin2@gmail.com', password: 'Admin@123' };
const B2B_OPTION = { name: 'Green Valley Manager', email: 'b2b@gmail.com', password: 'B2B@123' };

const MANAGER_OPTIONS = [
  { num: 1, name: 'Vikram Patel', city: 'Ahmedabad', centreName: 'ServeCircle Ahmedabad Hub', email: 'manager@gmail.com', password: 'Manager@123' },
  { num: 2, name: 'Surat Hub Manager', city: 'Surat', centreName: 'ServeCircle Surat Hub', email: 'manager.surat@gmail.com', password: 'Manager@123' },
  { num: 3, name: 'Vadodara Hub Manager', city: 'Vadodara', centreName: 'ServeCircle Vadodara Hub', email: 'manager.vadodara@gmail.com', password: 'Manager@123' },
  { num: 4, name: 'Mumbai Hub Manager', city: 'Mumbai', centreName: 'ServeCircle Mumbai Hub', email: 'manager.mumbai@gmail.com', password: 'Manager@123' },
];

let cachedDemoWorkers = null;
let demoWorkersInFlight = null;
let cachedDemoManagers = null;
let demoManagersInFlight = null;

function loadLiveDemoWorkers() {
  if (cachedDemoWorkers) return Promise.resolve(cachedDemoWorkers);
  if (!demoWorkersInFlight) {
    demoWorkersInFlight = fetch(resolveApiUrl('/api/auth/demo-workers'))
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && (Array.isArray(data.seniors) || Array.isArray(data.juniors) || Array.isArray(data.rookies))) {
          cachedDemoWorkers = data;
        }
        return cachedDemoWorkers;
      })
      .catch(() => null)
      .finally(() => {
        demoWorkersInFlight = null;
      });
  }
  return demoWorkersInFlight;
}

function loadLiveDemoManagers() {
  if (cachedDemoManagers) return Promise.resolve(cachedDemoManagers);
  if (!demoManagersInFlight) {
    demoManagersInFlight = fetch(resolveApiUrl('/api/auth/demo-managers'))
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.managers) && data.managers.length > 0) {
          cachedDemoManagers = data.managers;
        }
        return cachedDemoManagers;
      })
      .catch(() => null)
      .finally(() => {
        demoManagersInFlight = null;
      });
  }
  return demoManagersInFlight;
}

const LoginPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState(
    searchParams.get('expired') === 'true'
  );

  const [role, setRole] = useState('customer');
  const [email, setEmail] = useState(CUSTOMER_OPTIONS[0].email);
  const [password, setPassword] = useState(CUSTOMER_OPTIONS[0].password);
  const [showPassword, setShowPassword] = useState(false);
  const [workerTier, setWorkerTier] = useState('senior');
  const [juniorCategoryFilter, setJuniorCategoryFilter] = useState('ALL');
  const [selectedWorkerId, setSelectedWorkerId] = useState(WORKER_OPTIONS[0].email);
  const [selectedJuniorWorkerId, setSelectedJuniorWorkerId] = useState(JUNIOR_WORKER_OPTIONS[0].email);
  const [selectedRookieWorkerId, setSelectedRookieWorkerId] = useState(ROOKIE_WORKER_OPTIONS[0].email);
  const [selectedCustomerId, setSelectedCustomerId] = useState(CUSTOMER_OPTIONS[0].email);
  const [selectedManagerId, setSelectedManagerId] = useState(MANAGER_OPTIONS[0].email);
  const [liveWorkers, setLiveWorkers] = useState({
    seniors: WORKER_OPTIONS,
    juniors: JUNIOR_WORKER_OPTIONS,
    rookies: ROOKIE_WORKER_OPTIONS,
  });
  const [liveManagers, setLiveManagers] = useState(MANAGER_OPTIONS);

  const seniorWorkers = liveWorkers.seniors?.length ? liveWorkers.seniors : WORKER_OPTIONS;
  const juniorWorkers = liveWorkers.juniors?.length ? liveWorkers.juniors : JUNIOR_WORKER_OPTIONS;
  const rookieWorkers = liveWorkers.rookies?.length ? liveWorkers.rookies : ROOKIE_WORKER_OPTIONS;
  const juniorCategories = Array.from(
    juniorWorkers.reduce((map, j) => {
      const slug = j.categorySlug || 'other';
      const prev = map.get(slug) || { slug, name: j.categoryName || slug, count: 0 };
      prev.count += 1;
      map.set(slug, prev);
      return map;
    }, new Map()).values()
  );

  const filteredJuniorWorkers =
    juniorCategoryFilter === 'ALL'
      ? juniorWorkers
      : juniorWorkers.filter((j) => j.categorySlug === juniorCategoryFilter);

  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const handleExpired = () => {
      setSessionExpiredNotice(true);
    };
    window.addEventListener('servecircle:session-expired', handleExpired);
    return () => window.removeEventListener('servecircle:session-expired', handleExpired);
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (role === 'worker') {
      loadLiveDemoWorkers().then((data) => {
        if (cancelled || !data) return;
        setLiveWorkers((prev) => ({
          seniors: data.seniors?.length ? data.seniors : prev.seniors,
          juniors: data.juniors?.length ? data.juniors : prev.juniors,
          rookies: data.rookies?.length ? data.rookies : prev.rookies,
        }));
      });
    } else if (role === 'manager') {
      loadLiveDemoManagers().then((managers) => {
        if (cancelled || !managers?.length) return;
        setLiveManagers(managers);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [role]);

  const handleSelectPanel = (panelRole) => {
    setRole(panelRole);
    setError('');
    if (panelRole === 'customer') {
      const c = CUSTOMER_OPTIONS.find((item) => item.email === selectedCustomerId) || CUSTOMER_OPTIONS[0];
      setEmail(c.email);
      setPassword(c.password);
    } else if (panelRole === 'worker') {
      const list =
        workerTier === 'junior'
          ? juniorWorkers
          : workerTier === 'rookie'
          ? rookieWorkers
          : seniorWorkers;
      const selectedId =
        workerTier === 'junior'
          ? selectedJuniorWorkerId
          : workerTier === 'rookie'
          ? selectedRookieWorkerId
          : selectedWorkerId;
      const w = list.find((item) => item.email === selectedId) || list[0];
      if (w) {
        setEmail(w.email);
        setPassword(w.password);
      }
    } else if (panelRole === 'admin') {
      setEmail(ADMIN_OPTION.email);
      setPassword(ADMIN_OPTION.password);
    } else if (panelRole === 'manager') {
      const m = liveManagers.find((item) => item.email === selectedManagerId) || liveManagers[0];
      if (m) {
        setEmail(m.email);
        setPassword(m.password);
      }
    } else if (panelRole === 'b2b') {
      setEmail(B2B_OPTION.email);
      setPassword(B2B_OPTION.password);
    }
  };

  const handleManagerOptionChange = (selectedEmail) => {
    setSelectedManagerId(selectedEmail);
    setError('');
    const item = liveManagers.find((m) => m.email === selectedEmail);
    if (item) {
      setEmail(item.email);
      setPassword(item.password);
    }
  };

  const handleCustomerOptionChange = (selectedEmail) => {
    setSelectedCustomerId(selectedEmail);
    setError('');
    const item = CUSTOMER_OPTIONS.find((c) => c.email === selectedEmail);
    if (item) {
      setEmail(item.email);
      setPassword(item.password);
    }
  };

  const handleWorkerTierChange = (tier) => {
    setWorkerTier(tier);
    setError('');
    const list =
      tier === 'junior'
        ? juniorWorkers
        : tier === 'rookie'
        ? rookieWorkers
        : seniorWorkers;
    const targetEmail =
      tier === 'junior'
        ? selectedJuniorWorkerId
        : tier === 'rookie'
        ? selectedRookieWorkerId
        : selectedWorkerId;
    const item = list.find((w) => w.email === targetEmail) || list[0];
    if (item) {
      setEmail(item.email);
      setPassword(item.password);
    }
  };

  const handleJuniorCategoryChange = (catSlug) => {
    setJuniorCategoryFilter(catSlug);
    setWorkerTier('junior');
    setError('');
    const list =
      catSlug === 'ALL'
        ? juniorWorkers
        : juniorWorkers.filter((j) => j.categorySlug === catSlug);
    const first = list[0];
    if (first) {
      setSelectedJuniorWorkerId(first.email);
      setEmail(first.email);
      setPassword(first.password);
    }
  };

  const handleWorkerOptionChange = (selectedEmail, tier = workerTier) => {
    setWorkerTier(tier);
    if (tier === 'junior') {
      setSelectedJuniorWorkerId(selectedEmail);
    } else if (tier === 'rookie') {
      setSelectedRookieWorkerId(selectedEmail);
    } else {
      setSelectedWorkerId(selectedEmail);
    }
    setError('');
    const list =
      tier === 'junior'
        ? juniorWorkers
        : tier === 'rookie'
        ? rookieWorkers
        : seniorWorkers;
    const item = list.find((w) => w.email === selectedEmail);
    if (item) {
      setEmail(item.email);
      setPassword(item.password);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!email.trim() || !password) {
      setError(t('login.validationError', 'Email and password are required'));
      return;
    }

    setError('');
    setIsSubmitting(true);
    try {
      const data = await requestAuth('/api/auth/login', {
        email: email.trim(),
        password,
      });
      const userRole = data?.user?.role || role;
      const sessionData = { token: data.token, user: data.user };
      saveSession(sessionData);
      if (userRole === 'worker') {
        setWorkerSession(sessionData);
      }

      const fromPath = location.state?.from;
      const redirectTo = searchParams.get('redirect');
      if (fromPath && fromPath.startsWith(`/${userRole}`)) {
        navigate(fromPath, { replace: true });
      } else if (redirectTo && redirectTo.startsWith('/')) {
        navigate(redirectTo, { replace: true });
      } else {
        navigate(roleHome[userRole] || `/${userRole}`, { replace: true });
      }
    } catch (submitError) {
      setError(submitError.message || t('login.error', 'Unable to sign in'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      {/* ── Standalone Auth Header (Clean & Separated) ── */}
      <header className="auth-top-bar">
        <div className="container auth-top-bar-inner">
          <Link to="/" className="navbar-logo" style={{ textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div className="auth-brand-mark" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v10" />
                <path d="M8 12h8" />
              </svg>
            </div>
            <span className="logo-text" style={{ fontSize: '1.22rem', fontWeight: 900, color: 'var(--navy, #0B1E4F)', letterSpacing: '-0.02em' }}>ServeCircle</span>
          </Link>
          <div className="auth-top-bar-actions" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <LanguageToggle />
            <Link to="/" className="sb gl sm sz-s">
              ← <span className="sc-hide-phone">Back to </span>Home
            </Link>
          </div>
        </div>
      </header>

      <div className="container auth-grid">
        {/* Left: Frosted Glass Sign-In Card */}
        <section className="auth-panel gl gl-static">
          {sessionExpiredNotice && (
            <AlertBanner
              tone="er"
              title="Session expired"
              message="Your session has expired. Please sign in again to continue."
            />
          )}

          <span className="auth-kicker">
            {role === 'worker'
              ? t('login.kickerWorker', 'Worker Portal Login')
              : role === 'admin'
                ? t('login.kickerAdmin', 'Admin Portal Login')
                : role === 'manager'
                  ? t('login.kickerManager', 'City Manager Portal Login')
                  : role === 'b2b'
                    ? t('login.kickerB2b', 'Society B2B Portal Login')
                    : t('login.kickerCustomer', 'Customer Portal Login')}
          </span>
          <h1 className="auth-title">{t('login.title', 'Welcome back')}</h1>
          <p className="auth-subtitle">Select your portal role to quickly log in with demo credentials or enter custom details.</p>

          <form onSubmit={handleSubmit} style={{ marginTop: '18px' }}>
            {/* Template Segmented Tabs (.seg.sk) */}
            <div
              className="seg sk auth-role-tabs"
              role="tablist"
              aria-label="Portal Role"
              style={{ marginBottom: '18px' }}
            >
              {[
                { id: 'customer', label: 'Customer', icon: HiOutlineUser },
                { id: 'worker', label: 'Worker', icon: HiOutlineBriefcase },
                { id: 'admin', label: 'Admin', icon: HiOutlineShieldCheck },
                { id: 'manager', label: 'Manager', icon: HiOutlineMapPin },
                { id: 'b2b', label: 'B2B', icon: HiOutlineBuildingOffice2 },
              ].map((item) => {
                const Icon = item.icon;
                const active = role === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className={active ? 'on' : ''}
                    onClick={() => handleSelectPanel(item.id)}
                  >
                    {active && (
                      <motion.span
                        layoutId="login-role-pill"
                        className="auth-role-pill-bg"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        aria-hidden="true"
                      />
                    )}
                    <span className="auth-tab-content">
                      <Icon size={15} />
                      <span>{item.label}</span>
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Demo Quick Switcher — Collapsible Accordion (.ac) so mobile stays compact */}
            <details
              className="ac gl gl-static auth-demo-accordion"
              open={typeof window !== 'undefined' ? window.innerWidth >= 640 : true}
              style={{ borderRadius: '20px', marginBottom: '18px' }}
            >
              <summary style={{ padding: '12px 16px', fontSize: '0.84rem' }}>
                <span>
                  1-Click Demo Profiles ({role === 'customer' ? '5 Customers' : role === 'worker' ? `${workerTier} workers` : role === 'manager' ? `${liveManagers.length} Managers` : role.toUpperCase()})
                </span>
                <span className="chev" aria-hidden="true">▾</span>
              </summary>
              <div className="ac-b" style={{ padding: '0 16px 14px' }}>
                {role === 'customer' && (
                  <>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '6px' }}>
                      <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--navy, #0B1E4F)' }}>
                        Select Customer Account:
                      </span>
                      <span className="pl inf" style={{ height: '24px', fontSize: '11px' }}>
                        Pass: customer123
                      </span>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '7px' }}>
                      {CUSTOMER_OPTIONS.map((c) => {
                        const selected = email === c.email;
                        return (
                          <button
                            key={c.email}
                            type="button"
                            className={`chip gl sm ${selected ? 'active' : ''}`}
                            onClick={() => handleCustomerOptionChange(c.email)}
                          >
                            {c.name}
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}

                {role === 'worker' && (
                  <>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '6px' }}>
                      <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--navy, #0B1E4F)' }}>
                        {workerTier === 'junior'
                          ? `Select Junior (${juniorWorkers.length}):`
                          : workerTier === 'rookie'
                          ? `Select Rookie (${rookieWorkers.length}):`
                          : `Select Senior Worker (${seniorWorkers.length}):`}
                      </span>
                      <span className="pl inf" style={{ height: '24px', fontSize: '11px' }}>
                        Pass: worker123
                      </span>
                    </div>
                    <div className="seg sk auth-tier-tabs" style={{ width: '100%', display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', marginBottom: '8px' }}>
                      {[
                        { id: 'senior', label: `Senior (${seniorWorkers.length})` },
                        { id: 'junior', label: `Junior (${juniorWorkers.length})` },
                        { id: 'rookie', label: `Rookie (${rookieWorkers.length})` },
                      ].map((tierOption) => {
                        const active = workerTier === tierOption.id;
                        return (
                          <button
                            key={tierOption.id}
                            type="button"
                            className={active ? 'on' : ''}
                            onClick={() => handleWorkerTierChange(tierOption.id)}
                          >
                            {active && (
                              <motion.span
                                layoutId="login-tier-pill-left"
                                className="auth-tier-pill-bg"
                                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                                aria-hidden="true"
                              />
                            )}
                            <span className="auth-tab-content">{tierOption.label}</span>
                          </button>
                        );
                      })}
                    </div>
                    {workerTier === 'junior' && (
                      <div className="fw sk" style={{ marginBottom: '8px', height: '42px' }}>
                        <select
                          className="fld"
                          value={juniorCategoryFilter}
                          onChange={(e) => handleJuniorCategoryChange(e.target.value)}
                          aria-label="Filter junior worker category"
                        >
                          <option value="ALL">All Categories ({juniorWorkers.length} Juniors)</option>
                          {juniorCategories.map((c) => (
                            <option key={c.slug} value={c.slug}>
                              {c.name} ({c.count} Juniors)
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    <div className="fw sk" style={{ height: '42px' }}>
                      <select
                        className="fld"
                        value={email}
                        onChange={(e) => handleWorkerOptionChange(e.target.value, workerTier)}
                        aria-label="Select worker account"
                      >
                        {(workerTier === 'junior' ? filteredJuniorWorkers : workerTier === 'rookie' ? rookieWorkers : seniorWorkers).map((w) => (
                          <option key={w.email} value={w.email}>
                            {workerTier === 'junior'
                              ? `${w.num}. ${w.name} (${w.skill}${w.area ? ` · ${w.area}` : ''}) — ${w.email}`
                              : workerTier === 'rookie'
                              ? `${w.num}. ${w.name} (${w.skill}) — ${w.email}`
                              : `${w.num}. ${w.service || w.skill || w.name} — ${w.email}`}
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                )}

                {role === 'admin' && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: '0.84rem', color: 'var(--navy, #0B1E4F)' }}>
                        {ADMIN_OPTION.name}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--ink-2, #4E5F85)' }}>
                        admin2@gmail.com (Password: Admin@123)
                      </div>
                    </div>
                    <button
                      type="button"
                      className="pb sz-s"
                      onClick={() => { setEmail(ADMIN_OPTION.email); setPassword(ADMIN_OPTION.password); setError(''); }}
                    >
                      Autofill
                    </button>
                  </div>
                )}

                {role === 'manager' && (
                  <>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '6px' }}>
                      <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--navy, #0B1E4F)' }}>
                        Select City Manager ({liveManagers.length}):
                      </span>
                      <span className="pl inf" style={{ height: '24px', fontSize: '11px' }}>
                        Pass: Manager@123
                      </span>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '7px' }}>
                      {liveManagers.map((m) => {
                        const selected = email === m.email;
                        return (
                          <button
                            key={m.email}
                            type="button"
                            className={`chip gl sm ${selected ? 'active' : ''}`}
                            onClick={() => handleManagerOptionChange(m.email)}
                          >
                            {m.city} · {m.name}
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}

                {role === 'b2b' && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: '0.84rem', color: 'var(--navy, #0B1E4F)' }}>
                        {B2B_OPTION.name}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--ink-2, #4E5F85)' }}>
                        b2b@gmail.com (Password: B2B@123)
                      </div>
                    </div>
                    <button
                      type="button"
                      className="pb sz-s"
                      onClick={() => { setEmail(B2B_OPTION.email); setPassword(B2B_OPTION.password); setError(''); }}
                    >
                      Autofill
                    </button>
                  </div>
                )}
              </div>
            </details>

            <div style={{ marginBottom: '14px' }}>
              <label className="lb" htmlFor="login-email">{t('login.email', 'Email')}</label>
              <div className="fw sk">
                <HiOutlineEnvelope className="ti" />
                <input
                  id="login-email"
                  type="email"
                  className="fld"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  autoComplete="username"
                />
              </div>
            </div>

            <div style={{ marginBottom: '14px' }}>
              <label className="lb" htmlFor="login-password">{t('login.password', 'Password')}</label>
              <div className="fw sk">
                <HiOutlineLockClosed className="ti" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  className="fld"
                  placeholder={t('login.enterPassword', 'Enter password')}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  className="xb"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <HiOutlineEyeSlash size={15} /> : <HiOutlineEye size={15} />}
                </button>
              </div>
            </div>

            {error && <AlertBanner tone="er" message={error} />}

            <div style={{ marginTop: '20px' }}>
              <button
                className="pb sz-l auth-submit-btn"
                type="submit"
                disabled={isSubmitting}
                style={{ width: '100%' }}
              >
                {isSubmitting ? t('login.signingIn', 'Signing in...') : `Sign In to ${role === 'b2b' ? 'Society B2B' : role.charAt(0).toUpperCase() + role.slice(1)} Dashboard`}
                <HiOutlineArrowRight />
              </button>

              <div style={{ marginTop: '16px', textAlign: 'center', fontSize: '0.84rem', color: 'var(--ink-2, #4E5F85)' }}>
                {role === 'worker' ? (
                  <>Want to join as a service partner? <Link to="/worker-register" className="auth-alt-link">Register as Worker →</Link></>
                ) : (
                  <>New to ServeCircle? <Link to="/register" className="auth-alt-link">Create an Account →</Link></>
                )}
              </div>
            </div>

            <div style={{ marginTop: '16px', paddingTop: '14px', borderTop: '1px solid rgba(11, 30, 79, 0.08)', textAlign: 'center', fontSize: '0.76rem', color: 'var(--ink-2, #4E5F85)', lineHeight: 1.6 }}>
              By continuing, you agree to ServeCircle&apos;s{' '}
              <Link to="/policies" style={{ color: 'var(--primary, #1646D6)', fontWeight: 700, textDecoration: 'underline' }}>
                Platform Rules, Hygiene, Safety &amp; Privacy Policy
              </Link>
              {' '}(including the mandatory 5-job Junior mentorship &amp; accident safety norms).
            </div>
          </form>
        </section>

        {/* Right: Context-Aware Glass Sidecard */}
        <aside className="auth-panel gl gl-static">
          {role === 'customer' && (
            <div>
              <h2 className="auth-side-title">Customer Demo Profiles</h2>
              <p style={{ fontSize: '0.82rem', color: 'var(--ink-2, #4E5F85)', marginBottom: '14px' }}>
                Click any profile to immediately preview bookings, live tracking, and wallet features:
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {CUSTOMER_OPTIONS.map((c) => {
                  const active = email === c.email;
                  return (
                    <div
                      key={c.email}
                      onClick={() => handleCustomerOptionChange(c.email)}
                      className={`auth-profile-row ${active ? 'active' : ''}`}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 800, fontSize: '0.86rem', color: 'var(--navy, #0B1E4F)' }}>
                          {c.name}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--ink-2, #4E5F85)', fontFamily: 'monospace', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {c.email}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                        <span className="pl ok" style={{ height: '24px', fontSize: '11px' }}>
                          {c.balance}
                        </span>
                        {active && <HiOutlineCheckCircle style={{ color: 'var(--primary, #1646D6)', fontSize: '1.15rem' }} />}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div style={{ marginTop: '16px' }}>
                <AlertBanner
                  tone="inf"
                  title="Full Access Preview"
                  message="All 5 profiles include pre-loaded bookings, warranty items, and wallet credits ready for testing."
                />
              </div>
            </div>
          )}

          {role === 'worker' && (
            <div>
              <h2 className="auth-side-title">
                {workerTier === 'junior'
                  ? `${juniorWorkers.length} Junior Workers (All 19 Categories)`
                  : workerTier === 'rookie'
                  ? `${rookieWorkers.length} Rookie Trainees (Training Academy)`
                  : `${seniorWorkers.length} Senior Worker Services Network`}
              </h2>
              <p style={{ fontSize: '0.82rem', color: 'var(--ink-2, #4E5F85)', marginBottom: '12px' }}>
                {workerTier === 'junior'
                  ? `Direct access for ${juniorWorkers.length} Junior apprentice accounts across skills (Password: `
                  : workerTier === 'rookie'
                  ? 'Direct access for Rookie trainees learning at hubs (Password: '
                  : `Direct access for all ${seniorWorkers.length} Senior service domains (Password: `}
                <code style={{ color: 'var(--primary, #1646D6)', fontWeight: 800 }}>worker123</code>):
              </p>
              <div className="seg sk auth-tier-tabs" style={{ width: '100%', display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', marginBottom: '10px' }}>
                {[
                  { id: 'senior', label: `Senior (${seniorWorkers.length})` },
                  { id: 'junior', label: `Junior (${juniorWorkers.length})` },
                  { id: 'rookie', label: `Rookie (${rookieWorkers.length})` },
                ].map((tierOption) => {
                  const active = workerTier === tierOption.id;
                  return (
                    <button
                      key={tierOption.id}
                      type="button"
                      className={active ? 'on' : ''}
                      onClick={() => handleWorkerTierChange(tierOption.id)}
                    >
                      {active && (
                        <motion.span
                          layoutId="login-tier-pill-right"
                          className="auth-tier-pill-bg"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          aria-hidden="true"
                        />
                      )}
                      <span className="auth-tab-content">{tierOption.label}</span>
                    </button>
                  );
                })}
              </div>
              {workerTier === 'junior' && (
                <div className="fw sk" style={{ marginBottom: '10px', height: '42px' }}>
                  <select
                    className="fld"
                    value={juniorCategoryFilter}
                    onChange={(e) => handleJuniorCategoryChange(e.target.value)}
                  >
                    <option value="ALL">All Categories ({juniorWorkers.length})</option>
                    {juniorCategories.map((c) => (
                      <option key={c.slug} value={c.slug}>
                        {c.name} ({c.count})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div style={{ maxHeight: '300px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '7px', paddingRight: '4px' }}>
                {(workerTier === 'junior' ? filteredJuniorWorkers : workerTier === 'rookie' ? rookieWorkers : seniorWorkers).map((w) => {
                  const active = email === w.email;
                  return (
                    <div
                      key={w.email}
                      onClick={() => handleWorkerOptionChange(w.email, workerTier)}
                      className={`auth-profile-row ${active ? 'active' : ''}`}
                      style={{ padding: '9px 12px' }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <strong style={{ color: 'var(--navy, #0B1E4F)', fontSize: '0.8rem' }}>
                          {workerTier === 'junior' || workerTier === 'rookie' ? `${w.num}. ${w.name}` : `${w.num}. ${w.service || w.skill || w.name}`}
                        </strong>
                        {(workerTier === 'junior' || workerTier === 'rookie') && (
                          <span style={{ display: 'block', fontSize: '0.7rem', color: 'var(--primary, #1646D6)', fontWeight: 700 }}>
                            {w.skill}{w.area ? ` · ${w.area}` : ''}
                          </span>
                        )}
                        <span style={{ display: 'block', fontSize: '0.7rem', color: 'var(--ink-2, #4E5F85)', fontFamily: 'monospace' }}>{w.email}</span>
                      </div>
                      {active && <HiOutlineCheckCircle style={{ color: 'var(--primary, #1646D6)', fontSize: '1.08rem', flexShrink: 0 }} />}
                    </div>
                  );
                })}
              </div>

              <div style={{ marginTop: '14px' }}>
                <AlertBanner
                  tone="ok"
                  title="Golden Worker Rule"
                  message="Zero platform commission on pass-throughs (parts, tolls, stairs carry) + instant UPI payouts."
                />
              </div>
            </div>
          )}

          {role === 'admin' && (
            <div>
              <h2 className="auth-side-title">Administrator Command Center</h2>
              <p style={{ fontSize: '0.82rem', color: 'var(--ink-2, #4E5F85)', marginBottom: '16px' }}>
                Full system oversight with role-based governance across all platform operations:
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {[
                  { title: '1. Worker Verification Desk', desc: 'In-person interview logs, skill testing, and Rookie-to-Senior Pro badge promotions.', tone: 'inf' },
                  { title: '2. Dynamic Pricing Engine', desc: '7 mathematical models with anti-tampering verification and 0% commission pass-through rules.', tone: 'tl' },
                  { title: '3. Live Dispatch Oversight', desc: 'Real-time citywide tracking of assigned workers, routes, and OTP handoffs.', tone: 'ok' },
                ].map((item) => (
                  <div key={item.title} className="auth-role-card" style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
                    <IconTile icon={HiOutlineShieldCheck} tone={item.tone} />
                    <div>
                      <div className="auth-role-name" style={{ fontSize: '0.86rem' }}>{item.title}</div>
                      <div className="auth-role-text">{item.desc}</div>
                    </div>
                  </div>
                ))}
              </div>

              <div style={{ marginTop: '16px' }}>
                <AlertBanner
                  tone="inf"
                  title="Admin Credentials"
                  message="admin2@gmail.com / Admin@123"
                />
              </div>
            </div>
          )}

          {role === 'manager' && (
            <div>
              <h2 className="auth-side-title">City &amp; Centre Manager Hub</h2>
              <p style={{ fontSize: '0.82rem', color: 'var(--ink-2, #4E5F85)', marginBottom: '12px' }}>
                City-scoped management of Rookie Training Academy, Assessment Centres, local dispatches &amp; complaints (Password:{' '}
                <code style={{ color: 'var(--primary, #1646D6)', fontWeight: 800 }}>Manager@123</code>):
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '280px', overflowY: 'auto', paddingRight: '4px' }}>
                {liveManagers.map((m) => {
                  const active = email === m.email;
                  return (
                    <div
                      key={m.email}
                      onClick={() => handleManagerOptionChange(m.email)}
                      className={`auth-profile-row ${active ? 'active' : ''}`}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 800, fontSize: '0.85rem', color: 'var(--navy, #0B1E4F)' }}>
                          {m.name}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--primary, #1646D6)', fontWeight: 700 }}>
                          {m.centreName || `${m.city} City Hub`}
                        </div>
                        <div style={{ fontSize: '0.71rem', color: 'var(--ink-2, #4E5F85)', fontFamily: 'monospace', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {m.email}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                        <span className="pl ok" style={{ height: '24px', fontSize: '11px' }}>
                          {m.city}
                        </span>
                        {active && <HiOutlineCheckCircle style={{ color: 'var(--primary, #1646D6)', fontSize: '1.15rem' }} />}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div style={{ marginTop: '14px' }}>
                <AlertBanner
                  tone="inf"
                  title="Manager Scope"
                  message="Manages local Rookie Training Academy schedules, daily attendance, tests & Rookie-to-Junior promotions."
                />
              </div>
            </div>
          )}

          {role === 'b2b' && (
            <div>
              <h2 className="auth-side-title">Society &amp; B2B Partner Portal</h2>
              <p style={{ fontSize: '0.82rem', color: 'var(--ink-2, #4E5F85)', marginBottom: '16px' }}>
                Dedicated management portal for residential societies, commercial complexes, and enterprises:
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {[
                  { title: '1. Society AMC & Preventative Care', desc: 'Annual maintenance contracts for water tanks, elevators, CCTV, and pest control.', tone: 'inf' },
                  { title: '2. Security & Facility Staffing', desc: 'Deploy verified security guards, housekeeping, and facility attendants with digital attendance.', tone: 'vi' },
                  { title: '3. Consolidated Billing & Invoices', desc: 'Monthly corporate billing with GST compliant invoicing and detailed work logs.', tone: 'ok' },
                ].map((item) => (
                  <div key={item.title} className="auth-role-card" style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
                    <IconTile icon={HiOutlineBuildingOffice2} tone={item.tone} />
                    <div>
                      <div className="auth-role-name" style={{ fontSize: '0.86rem' }}>{item.title}</div>
                      <div className="auth-role-text">{item.desc}</div>
                    </div>
                  </div>
                ))}
              </div>

              <div style={{ marginTop: '16px' }}>
                <AlertBanner
                  tone="inf"
                  title="B2B Credentials"
                  message="b2b@gmail.com / B2B@123"
                />
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};

export default LoginPage;
