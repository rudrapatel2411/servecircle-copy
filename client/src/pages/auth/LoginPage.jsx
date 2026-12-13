import { useEffect, useState } from 'react';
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
import { requestAuth, roleHome, saveSession } from '../../utils/authSession.js';
import { setWorkerSession } from '../worker/workerApi.js';
import LanguageToggle from '../../components/LanguageToggle';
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

const ADMIN_OPTION = { name: 'Admin System', email: 'admin2@gmail.com', password: 'Admin@123' };
const B2B_OPTION = { name: 'Green Valley Manager', email: 'b2b@gmail.com', password: 'B2B@123' };
const MANAGER_OPTIONS = [
  { name: 'Vikram Patel', city: 'Ahmedabad', centreName: 'ServeCircle Ahmedabad Hub', email: 'manager@gmail.com', password: 'Manager@123' },
  { name: 'Kiran Desai', city: 'Surat', centreName: 'ServeCircle Surat Hub', email: 'manager.surat@gmail.com', password: 'Manager@123' },
  { name: 'Meera Shah', city: 'Vadodara', centreName: 'ServeCircle Vadodara Hub', email: 'manager.vadodara@gmail.com', password: 'Manager@123' },
  { name: 'Rohan Kulkarni', city: 'Mumbai', centreName: 'ServeCircle Mumbai Hub', email: 'manager.mumbai@gmail.com', password: 'Manager@123' },
];

let demoWorkersFetchPromise = null;
let demoManagersFetchPromise = null;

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
  const [liveWorkers, setLiveWorkers] = useState({
    seniors: WORKER_OPTIONS,
    juniors: JUNIOR_WORKER_OPTIONS,
    rookies: ROOKIE_WORKER_OPTIONS,
  });
  const [juniorCategoryFilter, setJuniorCategoryFilter] = useState('ALL');
  const [juniorSearch, setJuniorSearch] = useState('');
  const [selectedWorkerId, setSelectedWorkerId] = useState(WORKER_OPTIONS[0].email);
  const [selectedJuniorWorkerId, setSelectedJuniorWorkerId] = useState(JUNIOR_WORKER_OPTIONS[0].email);
  const [selectedRookieWorkerId, setSelectedRookieWorkerId] = useState(ROOKIE_WORKER_OPTIONS[0].email);
  const [selectedCustomerId, setSelectedCustomerId] = useState(CUSTOMER_OPTIONS[0].email);
  const [liveManagers, setLiveManagers] = useState(MANAGER_OPTIONS);
  const [selectedManagerEmail, setSelectedManagerEmail] = useState(MANAGER_OPTIONS[0].email);

  const seniorList = liveWorkers.seniors;
  const juniorList = liveWorkers.juniors;
  const rookieList = liveWorkers.rookies;

  const juniorCategories = Array.from(
    juniorList
      .reduce((map, j) => {
        const slug = j.categorySlug || 'other';
        const prev = map.get(slug) || { slug, name: j.categoryName || 'Other', count: 0 };
        prev.count += 1;
        map.set(slug, prev);
        return map;
      }, new Map())
      .values()
  );

  const filteredJuniorWorkers = juniorList.filter((j) => {
    if (juniorCategoryFilter !== 'ALL' && j.categorySlug !== juniorCategoryFilter) return false;
    const q = juniorSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      (j.name || '').toLowerCase().includes(q) ||
      (j.email || '').toLowerCase().includes(q) ||
      (j.skill || '').toLowerCase().includes(q) ||
      (j.workerCode || '').toLowerCase().includes(q) ||
      (j.area || '').toLowerCase().includes(q) ||
      (j.categoryName || '').toLowerCase().includes(q)
    );
  });

  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    if (role === 'worker') {
      if (!demoWorkersFetchPromise) {
        demoWorkersFetchPromise = fetch('/api/auth/demo-workers')
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null);
      }
      demoWorkersFetchPromise.then((data) => {
        if (!active || !data) return;
        setLiveWorkers({
          seniors: Array.isArray(data.seniors) && data.seniors.length > 0 ? data.seniors : WORKER_OPTIONS,
          juniors: Array.isArray(data.juniors) && data.juniors.length > 0 ? data.juniors : JUNIOR_WORKER_OPTIONS,
          rookies: Array.isArray(data.rookies) && data.rookies.length > 0 ? data.rookies : ROOKIE_WORKER_OPTIONS,
        });
      });
    } else if (role === 'manager') {
      if (!demoManagersFetchPromise) {
        demoManagersFetchPromise = fetch('/api/auth/demo-managers')
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null);
      }
      demoManagersFetchPromise.then((data) => {
        if (!active || !data) return;
        if (Array.isArray(data.managers) && data.managers.length > 0) {
          setLiveManagers(data.managers);
        }
      });
    }
    return () => {
      active = false;
    };
  }, [role]);

  useEffect(() => {
    const handleExpired = () => {
      setSessionExpiredNotice(true);
    };
    window.addEventListener('servecircle:session-expired', handleExpired);
    return () => window.removeEventListener('servecircle:session-expired', handleExpired);
  }, []);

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
          ? juniorList
          : workerTier === 'rookie'
          ? rookieList
          : seniorList;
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
    } else if (panelRole === 'manager') {
      const mgr = liveManagers.find((item) => item.email === selectedManagerEmail) || liveManagers[0];
      if (mgr) {
        setEmail(mgr.email);
        setPassword(mgr.password);
      }
    } else if (panelRole === 'admin') {
      setEmail(ADMIN_OPTION.email);
      setPassword(ADMIN_OPTION.password);
    } else if (panelRole === 'b2b') {
      setEmail(B2B_OPTION.email);
      setPassword(B2B_OPTION.password);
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
        ? juniorList
        : tier === 'rookie'
        ? rookieList
        : seniorList;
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
    const list = juniorList.filter((j) => {
      if (catSlug !== 'ALL' && j.categorySlug !== catSlug) return false;
      const q = juniorSearch.trim().toLowerCase();
      if (!q) return true;
      return (
        (j.name || '').toLowerCase().includes(q) ||
        (j.email || '').toLowerCase().includes(q) ||
        (j.skill || '').toLowerCase().includes(q) ||
        (j.workerCode || '').toLowerCase().includes(q)
      );
    });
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
        ? juniorList
        : tier === 'rookie'
        ? rookieList
        : seniorList;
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
          <Link to="/" className="navbar-logo" style={{ textDecoration: 'none' }}>
            <div className="navbar-logo-icon" style={{ width: '34px', height: '34px', borderRadius: '10px', background: 'var(--sc-dark-accent, #1E40AF)', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v10" />
                <path d="M8 12h8" />
              </svg>
            </div>
            <span className="logo-text" style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--sc-dark-accent, #1E40AF)' }}>ServeCircle</span>
          </Link>
          <div className="auth-top-bar-actions" style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <LanguageToggle />
            <Link to="/" className="btn btn-outline btn-sm" style={{ borderRadius: '20px', padding: '6px 14px', fontWeight: 600, fontSize: '0.82rem', whiteSpace: 'nowrap' }}>
              ← <span className="sc-hide-phone">Back to </span>Home
            </Link>
          </div>
        </div>
      </header>

      <div className="container auth-grid">
        {/* ── Left: Smart Login Form ── */}
        <section className="auth-panel">
          {sessionExpiredNotice && (
            <div style={{
              background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b',
              padding: '12px 16px', borderRadius: '10px', marginBottom: '16px',
              fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '8px',
            }}>
              <HiOutlineExclamationCircle style={{ fontSize: '1.2rem', flexShrink: 0 }} />
              <span>Your session has expired. Please sign in again to continue.</span>
            </div>
          )}

          <span className="auth-kicker">{t('login.kicker', 'ServeCircle Access')}</span>
          <h1 className="auth-title">{t('login.title', 'Welcome back')}</h1>
          <p className="auth-subtitle">Select your portal role to quickly log in with demo credentials or enter custom details.</p>

          <form onSubmit={handleSubmit} style={{ marginTop: '20px' }}>
            {/* Smart Segmented Role Selector */}
            <div className="auth-role-tabs" style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(92px, 1fr))',
              gap: '6px',
              background: 'var(--sc-surface-secondary, #E2E8F0)',
              padding: '5px',
              borderRadius: '16px',
              marginBottom: '20px',
            }}>
              {[
                { id: 'customer', label: 'Customer', icon: HiOutlineUser },
                { id: 'worker', label: 'Worker', icon: HiOutlineBriefcase },
                { id: 'manager', label: 'Manager', icon: HiOutlineMapPin },
                { id: 'admin', label: 'Admin', icon: HiOutlineShieldCheck },
                { id: 'b2b', label: 'B2B', icon: HiOutlineBuildingOffice2 },
              ].map((item) => {
                const Icon = item.icon;
                const active = role === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className="auth-role-tab"
                    onClick={() => handleSelectPanel(item.id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '5px',
                      padding: '9px 4px',
                      borderRadius: '12px',
                      border: 'none',
                      cursor: 'pointer',
                      fontSize: '0.82rem',
                      fontWeight: active ? 700 : 600,
                      background: active ? 'var(--sc-dark-accent, #1E40AF)' : 'transparent',
                      color: active ? '#FFFFFF' : 'var(--sc-text-secondary, #6B665C)',
                      boxShadow: active ? '0 2px 8px rgba(15, 23, 42, 0.16)' : 'none',
                      transition: 'all 0.2s ease',
                    }}
                  >
                    <Icon size={16} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Smart Demo Profiles Switcher */}
            <div style={{
              background: 'rgba(226, 232, 240, 0.4)',
              border: '1px solid var(--sc-surface-secondary, #E2E8F0)',
              borderRadius: '14px',
              padding: '14px',
              marginBottom: '20px',
            }}>
              {role === 'customer' && (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--sc-dark-accent, #1E40AF)' }}>
                      1-Click Customer Profiles:
                    </span>
                    <span style={{ fontSize: '0.72rem', color: 'var(--sc-text-secondary, #6B665C)', fontWeight: 600 }}>
                      Pass: <code style={{ color: 'var(--sc-primary-accent, #536D57)', fontWeight: 700 }}>customer123</code>
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {CUSTOMER_OPTIONS.map((c) => {
                      const selected = email === c.email;
                      return (
                        <button
                          key={c.email}
                          type="button"
                          onClick={() => handleCustomerOptionChange(c.email)}
                          style={{
                            padding: '5px 12px',
                            borderRadius: '20px',
                            fontSize: '0.75rem',
                            fontWeight: selected ? 700 : 600,
                            border: `1px solid ${selected ? 'var(--sc-dark-accent, #1E40AF)' : 'var(--sc-surface-tertiary, #CBD5E1)'}`,
                            background: selected ? 'var(--sc-dark-accent, #1E40AF)' : '#FFFFFF',
                            color: selected ? '#FFFFFF' : 'var(--sc-text-main, #0F172A)',
                            cursor: 'pointer',
                            transition: 'all 0.15s ease',
                          }}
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
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--sc-dark-accent, #1E40AF)' }}>
                      {workerTier === 'junior'
                        ? `Select Junior Worker (${juniorList.length} Live Across Categories):`
                        : workerTier === 'rookie'
                        ? `Select Rookie Trainee (${rookieList.length}):`
                        : `Select Senior Worker (${seniorList.length}):`}
                    </span>
                    <span style={{ fontSize: '0.72rem', color: 'var(--sc-text-secondary, #6B665C)', fontWeight: 600 }}>
                      Pass: <code style={{ color: 'var(--sc-primary-accent, #536D57)', fontWeight: 700 }}>{password || 'worker123'}</code>
                    </span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px', marginBottom: '8px' }}>
                    {[
                      { id: 'senior', label: `Senior (${seniorList.length})` },
                      { id: 'junior', label: `Junior (${juniorList.length})` },
                      { id: 'rookie', label: `Rookie (${rookieList.length})` },
                    ].map((tierOption) => {
                      const active = workerTier === tierOption.id;
                      return (
                        <button
                          key={tierOption.id}
                          type="button"
                          onClick={() => handleWorkerTierChange(tierOption.id)}
                          style={{
                            padding: '6px 10px',
                            borderRadius: '8px',
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            border: `1px solid ${active ? 'var(--sc-dark-accent, #1E40AF)' : 'var(--sc-surface-secondary, #E2E8F0)'}`,
                            background: active ? 'var(--sc-dark-accent, #1E40AF)' : '#FFFFFF',
                            color: active ? '#FFFFFF' : 'var(--sc-text-secondary, #6B665C)',
                            transition: 'all 0.15s ease',
                          }}
                        >
                          {tierOption.label}
                        </button>
                      );
                    })}
                  </div>
                  {workerTier === 'junior' && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px', marginBottom: '8px' }}>
                      <select
                        className="input-field"
                        value={juniorCategoryFilter}
                        onChange={(e) => handleJuniorCategoryChange(e.target.value)}
                        style={{ background: '#FFFFFF', fontWeight: 600, fontSize: '0.78rem', borderColor: 'var(--sc-surface-secondary, #E2E8F0)', borderRadius: '10px' }}
                      >
                        <option value="ALL">All Categories ({juniorList.length} Juniors)</option>
                        {juniorCategories.map((c) => (
                          <option key={c.slug} value={c.slug}>
                            {c.name} ({c.count} Juniors)
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        className="input-field"
                        value={juniorSearch}
                        onChange={(e) => {
                          const q = e.target.value;
                          setJuniorSearch(q);
                          const ql = q.trim().toLowerCase();
                          const matches = juniorList.filter((j) => {
                            if (juniorCategoryFilter !== 'ALL' && j.categorySlug !== juniorCategoryFilter) return false;
                            if (!ql) return true;
                            return (
                              (j.name || '').toLowerCase().includes(ql) ||
                              (j.email || '').toLowerCase().includes(ql) ||
                              (j.skill || '').toLowerCase().includes(ql) ||
                              (j.workerCode || '').toLowerCase().includes(ql)
                            );
                          });
                          if (matches.length > 0 && !matches.some((m) => m.email === email)) {
                            setSelectedJuniorWorkerId(matches[0].email);
                            setEmail(matches[0].email);
                            setPassword(matches[0].password);
                          }
                        }}
                        placeholder="Search name, code, skill..."
                        style={{ background: '#FFFFFF', fontSize: '0.78rem', borderColor: 'var(--sc-surface-secondary, #E2E8F0)', borderRadius: '10px' }}
                      />
                    </div>
                  )}
                  <select
                    className="input-field"
                    value={email}
                    onChange={(e) => handleWorkerOptionChange(e.target.value, workerTier)}
                    style={{ background: '#FFFFFF', fontWeight: 600, fontSize: '0.82rem', borderColor: 'var(--sc-surface-secondary, #E2E8F0)', borderRadius: '10px' }}
                  >
                    {workerTier === 'junior' && filteredJuniorWorkers.length === 0 ? (
                      <option value="">No matching Junior worker found</option>
                    ) : (
                      (workerTier === 'junior' ? filteredJuniorWorkers : workerTier === 'rookie' ? rookieList : seniorList).map((w, idx) => (
                        <option key={w.email} value={w.email}>
                          {workerTier === 'junior'
                            ? `${idx + 1}. ${w.name}${w.workerCode ? ` [${w.workerCode}]` : ''} (${w.skill} · ${w.supervisedJobsCompleted ?? 0}/${w.supervisedJobsRequired ?? 20}) — ${w.email}`
                            : workerTier === 'rookie'
                            ? `${idx + 1}. ${w.name} (${w.skill}) — ${w.email}`
                            : `${idx + 1}. ${w.service} — ${w.name ? `${w.name} · ` : ''}${w.email}`}
                        </option>
                      ))
                    )}
                  </select>
                  {workerTier === 'junior' && (() => {
                    const selectedJr = juniorList.find((j) => j.email === email);
                    if (!selectedJr) return null;
                    return (
                      <div style={{ marginTop: '8px', padding: '7px 10px', borderRadius: '8px', background: '#ffffff', border: '1px solid #cbd5e1', fontSize: '0.74rem', color: '#334155', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px' }}>
                        <span>
                          <strong>{selectedJr.categoryName}</strong> · {selectedJr.skill}
                          {selectedJr.workerCode ? ` (${selectedJr.workerCode})` : ''}
                        </span>
                        <span>
                          Progress: <strong>{selectedJr.supervisedJobsCompleted ?? 0}/{selectedJr.supervisedJobsRequired ?? 20}</strong>
                          {selectedJr.dutyStatus ? ` · Duty: ${String(selectedJr.dutyStatus).toUpperCase()}` : ''}
                        </span>
                      </div>
                    );
                  })()}
                </>
              )}

              {role === 'manager' && (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--sc-dark-accent, #1E40AF)' }}>
                      City / Hub Manager Profiles ({liveManagers.length}):
                    </span>
                    <span style={{ fontSize: '0.72rem', color: 'var(--sc-text-secondary, #6B665C)', fontWeight: 600 }}>
                      Pass: <code style={{ color: 'var(--sc-primary-accent, #536D57)', fontWeight: 700 }}>Manager@123</code>
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {liveManagers.map((mgr) => {
                      const selected = email === mgr.email;
                      return (
                        <button
                          key={mgr.email}
                          type="button"
                          onClick={() => {
                            setSelectedManagerEmail(mgr.email);
                            setEmail(mgr.email);
                            setPassword(mgr.password);
                            setError('');
                          }}
                          style={{
                            padding: '5px 12px',
                            borderRadius: '20px',
                            fontSize: '0.75rem',
                            fontWeight: selected ? 700 : 600,
                            border: `1px solid ${selected ? 'var(--sc-dark-accent, #1E40AF)' : 'var(--sc-surface-tertiary, #CBD5E1)'}`,
                            background: selected ? 'var(--sc-dark-accent, #1E40AF)' : '#FFFFFF',
                            color: selected ? '#FFFFFF' : 'var(--sc-text-main, #0F172A)',
                            cursor: 'pointer',
                            transition: 'all 0.15s ease',
                          }}
                        >
                          {mgr.city} ({mgr.name.split(' ')[0]})
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              {role === 'admin' && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.82rem', color: 'var(--sc-dark-accent, #1E40AF)' }}>
                      {ADMIN_OPTION.name}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--sc-text-secondary, #6B665C)' }}>
                      admin2@gmail.com (Password: Admin@123)
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => { setEmail(ADMIN_OPTION.email); setPassword(ADMIN_OPTION.password); setError(''); }}
                    style={{
                      padding: '5px 14px',
                      borderRadius: '16px',
                      background: 'var(--sc-dark-accent, #1E40AF)',
                      color: '#ffffff',
                      border: 'none',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Autofill
                  </button>
                </div>
              )}

              {role === 'b2b' && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.82rem', color: 'var(--sc-dark-accent, #1E40AF)' }}>
                      {B2B_OPTION.name}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--sc-text-secondary, #6B665C)' }}>
                      b2b@gmail.com (Password: B2B@123)
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => { setEmail(B2B_OPTION.email); setPassword(B2B_OPTION.password); setError(''); }}
                    style={{
                      padding: '5px 14px',
                      borderRadius: '16px',
                      background: 'var(--sc-dark-accent, #1E40AF)',
                      color: '#ffffff',
                      border: 'none',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Autofill
                  </button>
                </div>
              )}
            </div>

            <div className="input-group">
              <label htmlFor="login-email"><HiOutlineEnvelope style={{ verticalAlign: 'middle' }} /> {t('login.email', 'Email')}</label>
              <input
                id="login-email"
                type="email"
                className="input-field"
                placeholder="you@example.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="username"
              />
            </div>

            <div className="input-group">
              <label htmlFor="login-password"><HiOutlineLockClosed style={{ verticalAlign: 'middle' }} /> {t('login.password', 'Password')}</label>
              <div style={{ position: 'relative' }}>
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  className="input-field"
                  placeholder={t('login.enterPassword', 'Enter password')}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete="current-password"
                  style={{ paddingRight: '40px' }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label="Toggle password visibility"
                  style={{
                    position: 'absolute',
                    right: '10px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: '#64748b',
                    display: 'flex',
                    alignItems: 'center',
                    padding: '4px',
                  }}
                >
                  {showPassword ? <HiOutlineEyeSlash size={18} /> : <HiOutlineEye size={18} />}
                </button>
              </div>
            </div>

            {error && <p className="auth-error">{error}</p>}

            <div style={{ marginTop: '24px' }}>
              <button
                className="btn btn-primary auth-submit-btn"
                type="submit"
                disabled={isSubmitting}
                style={{
                  width: '100%',
                  padding: '14px',
                  borderRadius: '14px',
                  fontSize: '0.95rem',
                  fontWeight: 700,
                  background: 'var(--sc-dark-accent, #1E40AF)',
                  color: '#FFFFFF',
                  boxShadow: '0 4px 14px rgba(15, 23, 42, 0.18)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  cursor: 'pointer',
                }}
              >
                {isSubmitting ? t('login.signingIn', 'Signing in...') : `Sign In to ${role === 'b2b' ? 'Society B2B' : role.charAt(0).toUpperCase() + role.slice(1)} Dashboard`}
                <HiOutlineArrowRight />
              </button>

              <div style={{ marginTop: '16px', textAlign: 'center', fontSize: '0.84rem', color: 'var(--sc-text-secondary, #6B665C)' }}>
                {role === 'worker' ? (
                  <>Want to join as a service partner? <Link to="/worker-register" style={{ fontWeight: 700, color: 'var(--sc-primary-accent, #536D57)', textDecoration: 'none' }}>Register as Worker →</Link></>
                ) : (
                  <>New to ServeCircle? <Link to="/register" style={{ fontWeight: 700, color: 'var(--sc-primary-accent, #536D57)', textDecoration: 'none' }}>Create an Account →</Link></>
                )}
              </div>
            </div>

            <div style={{ marginTop: '14px', paddingTop: '12px', borderTop: '1px solid #e2e8f0', textAlign: 'center', fontSize: '0.76rem', color: '#64748b', lineHeight: 1.6 }}>
              By continuing, you agree to ServeCircle&apos;s{' '}
              <Link to="/policies" style={{ color: '#1d4ed8', fontWeight: 700, textDecoration: 'underline' }}>
                Platform Rules, Hygiene, Safety &amp; Privacy Policy
              </Link>
              {' '}(including the mandatory 5-job Junior mentorship &amp; accident safety norms).
            </div>
          </form>
        </section>

        {/* ── Right: Context-Aware Smart Sidecard ── */}
        <aside className="auth-panel">
          {role === 'customer' && (
            <div>
              <h2 className="auth-side-title">Customer Demo Profiles</h2>
              <p style={{ fontSize: '0.82rem', color: 'var(--sc-text-secondary, #6B665C)', marginBottom: '14px' }}>
                Click any profile to immediately preview bookings, live tracking, and wallet features:
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {CUSTOMER_OPTIONS.map((c) => {
                  const active = email === c.email;
                  return (
                    <div
                      key={c.email}
                      onClick={() => handleCustomerOptionChange(c.email)}
                      style={{
                        padding: '10px 14px',
                        borderRadius: '12px',
                        background: active ? 'var(--sc-surface-secondary, #E2E8F0)' : '#FFFFFF',
                        border: `1.5px solid ${active ? 'var(--sc-dark-accent, #1E40AF)' : 'var(--sc-surface-secondary, #E2E8F0)'}`,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        transition: 'all 0.15s ease',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '0.85rem', color: 'var(--sc-dark-accent, #1E40AF)' }}>
                          {c.name}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--sc-text-secondary, #6B665C)', fontFamily: 'monospace' }}>
                          {c.email}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--sc-primary-accent, #536D57)' }}>
                          {c.balance}
                        </span>
                        {active && <HiOutlineCheckCircle style={{ color: 'var(--sc-dark-accent, #1E40AF)', fontSize: '1.1rem' }} />}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div style={{ marginTop: '18px', padding: '12px 14px', background: 'rgba(226, 232, 240, 0.45)', borderRadius: '12px', border: '1px solid var(--sc-surface-secondary, #E2E8F0)', fontSize: '0.78rem', color: 'var(--sc-text-main, #0F172A)' }}>
                <strong>Full Access</strong>: All 5 profiles have pre-loaded bookings, warranty items, and wallet credits ready for testing.
              </div>
            </div>
          )}

          {role === 'worker' && (
            <div>
              <h2 className="auth-side-title">
                {workerTier === 'junior'
                  ? `${juniorList.length} Junior Workers (All 19 Categories)`
                  : workerTier === 'rookie'
                  ? `${rookieList.length} Rookie Trainees (Training Academy)`
                  : `${seniorList.length} Senior Worker Services Network`}
              </h2>
              <p style={{ fontSize: '0.82rem', color: 'var(--sc-text-secondary, #6B665C)', marginBottom: '10px' }}>
                {workerTier === 'junior'
                  ? `Direct access for ${juniorList.length} Junior apprentice accounts synced live (Password: `
                  : workerTier === 'rookie'
                  ? 'Direct access for Rookie trainees learning at hubs (Password: '
                  : `Direct access for all ${seniorList.length} Senior service specialists (Password: `}
                <code style={{ color: 'var(--sc-primary-accent, #536D57)', fontWeight: 800 }}>{password || 'worker123'}</code>):
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px', marginBottom: '10px' }}>
                {[
                  { id: 'senior', label: `Senior (${seniorList.length})` },
                  { id: 'junior', label: `Junior (${juniorList.length})` },
                  { id: 'rookie', label: `Rookie (${rookieList.length})` },
                ].map((tierOption) => {
                  const active = workerTier === tierOption.id;
                  return (
                    <button
                      key={tierOption.id}
                      type="button"
                      onClick={() => handleWorkerTierChange(tierOption.id)}
                      style={{
                        padding: '6px 10px',
                        borderRadius: '8px',
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        border: `1px solid ${active ? 'var(--sc-dark-accent, #1E40AF)' : 'var(--sc-surface-secondary, #E2E8F0)'}`,
                        background: active ? 'var(--sc-dark-accent, #1E40AF)' : '#FFFFFF',
                        color: active ? '#FFFFFF' : 'var(--sc-text-secondary, #6B665C)',
                        transition: 'all 0.15s ease',
                      }}
                    >
                      {tierOption.label}
                    </button>
                  );
                })}
              </div>
              {workerTier === 'junior' && (
                <select
                  className="input-field"
                  value={juniorCategoryFilter}
                  onChange={(e) => handleJuniorCategoryChange(e.target.value)}
                  style={{ background: '#FFFFFF', fontWeight: 600, fontSize: '0.78rem', borderColor: 'var(--sc-surface-secondary, #E2E8F0)', borderRadius: '10px', marginBottom: '8px' }}
                >
                  <option value="ALL">All Categories ({juniorList.length})</option>
                  {juniorCategories.map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {c.name} ({c.count})
                    </option>
                  ))}
                </select>
              )}
              <div style={{ maxHeight: '300px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '6px', paddingRight: '4px' }}>
                {(workerTier === 'junior' ? filteredJuniorWorkers : workerTier === 'rookie' ? rookieList : seniorList).map((w, idx) => {
                  const active = email === w.email;
                  return (
                    <div
                      key={w.email}
                      onClick={() => handleWorkerOptionChange(w.email, workerTier)}
                      style={{
                        padding: '8px 12px',
                        borderRadius: '10px',
                        background: active ? 'var(--sc-surface-secondary, #E2E8F0)' : '#FFFFFF',
                        border: `1px solid ${active ? 'var(--sc-dark-accent, #1E40AF)' : 'var(--sc-surface-secondary, #E2E8F0)'}`,
                        cursor: 'pointer',
                        fontSize: '0.78rem',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        transition: 'all 0.15s ease',
                      }}
                    >
                      <div>
                        <strong style={{ color: 'var(--sc-dark-accent, #1E40AF)' }}>
                          {workerTier === 'junior' || workerTier === 'rookie'
                            ? `${idx + 1}. ${w.name}${w.workerCode ? ` (${w.workerCode})` : ''}`
                            : `${idx + 1}. ${w.service}${w.name ? ` · ${w.name}` : ''}`}
                        </strong>
                        {(workerTier === 'junior' || workerTier === 'rookie') && (
                          <span style={{ display: 'block', fontSize: '0.7rem', color: 'var(--sc-primary-accent, #536D57)', fontWeight: 600 }}>
                            {w.skill}
                            {w.area ? ` · ${w.area}` : ''}
                            {workerTier === 'junior' ? ` · ${w.supervisedJobsCompleted ?? 0}/${w.supervisedJobsRequired ?? 20}` : ''}
                          </span>
                        )}
                        <span style={{ display: 'block', fontSize: '0.7rem', color: 'var(--sc-text-secondary, #6B665C)', fontFamily: 'monospace' }}>{w.email}</span>
                      </div>
                      {active && <HiOutlineCheckCircle style={{ color: 'var(--sc-dark-accent, #1E40AF)', fontSize: '1.05rem' }} />}
                    </div>
                  );
                })}
              </div>

              <div style={{ marginTop: '14px', padding: '10px 12px', background: 'rgba(226, 232, 240, 0.45)', borderRadius: '10px', border: '1px solid var(--sc-surface-secondary, #E2E8F0)', fontSize: '0.75rem', color: 'var(--sc-text-main, #0F172A)' }}>
                <strong>Golden Worker Rule</strong>: Zero platform commission on pass-throughs (parts, tolls, stairs carry) + instant UPI payouts.
              </div>
            </div>
          )}

          {role === 'manager' && (
            <div>
              <h2 className="auth-side-title">City &amp; Assessment Centre Manager Portal</h2>
              <p style={{ fontSize: '0.82rem', color: 'var(--sc-text-secondary, #6B665C)', marginBottom: '16px' }}>
                Dedicated regional operations panel to run everything for an assigned City or Hub Centre:
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {liveManagers.map((mgr, idx) => {
                  const active = email === mgr.email;
                  return (
                    <div
                      key={mgr.email}
                      onClick={() => {
                        setSelectedManagerEmail(mgr.email);
                        setEmail(mgr.email);
                        setPassword(mgr.password);
                        setError('');
                      }}
                      style={{
                        padding: '10px 12px',
                        borderRadius: '12px',
                        background: active ? 'var(--sc-surface-secondary, #E2E8F0)' : '#FFFFFF',
                        border: `1px solid ${active ? 'var(--sc-dark-accent, #1E40AF)' : 'var(--sc-surface-secondary, #E2E8F0)'}`,
                        cursor: 'pointer',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '0.84rem', color: 'var(--sc-dark-accent, #1E40AF)' }}>
                          {idx + 1}. {mgr.city} — {mgr.name}
                        </div>
                        <div style={{ fontSize: '0.74rem', color: 'var(--sc-primary-accent, #536D57)', fontWeight: 600 }}>
                          {mgr.centreName}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--sc-text-secondary, #6B665C)', fontFamily: 'monospace' }}>
                          {mgr.email}
                        </div>
                      </div>
                      {active && <HiOutlineCheckCircle style={{ color: 'var(--sc-dark-accent, #1E40AF)', fontSize: '1.05rem' }} />}
                    </div>
                  );
                })}
              </div>

              <div style={{ marginTop: '16px', padding: '10px 12px', background: 'rgba(226, 232, 240, 0.45)', borderRadius: '10px', border: '1px solid var(--sc-surface-secondary, #E2E8F0)', fontSize: '0.75rem', color: 'var(--sc-text-main, #0F172A)' }}>
                <strong>Default Manager Credentials</strong>: <code>manager@gmail.com</code> / <code>Manager@123</code>
              </div>
            </div>
          )}

          {role === 'admin' && (
            <div>
              <h2 className="auth-side-title">Administrator Command Center</h2>
              <p style={{ fontSize: '0.82rem', color: 'var(--sc-text-secondary, #6B665C)', marginBottom: '16px' }}>
                Full system oversight with role-based governance across all platform operations:
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ padding: '12px', borderRadius: '12px', background: '#FFFFFF', border: '1px solid var(--sc-surface-secondary, #E2E8F0)' }}>
                  <div style={{ fontWeight: 700, fontSize: '0.84rem', color: 'var(--sc-dark-accent, #1E40AF)', marginBottom: '2px' }}>
                    1. Worker Verification Desk
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--sc-text-secondary, #6B665C)' }}>
                    In-person interview logs, skill testing, and Rookie-to-Senior Pro badge promotions.
                  </div>
                </div>

                <div style={{ padding: '12px', borderRadius: '12px', background: '#FFFFFF', border: '1px solid var(--sc-surface-secondary, #E2E8F0)' }}>
                  <div style={{ fontWeight: 700, fontSize: '0.84rem', color: 'var(--sc-dark-accent, #1E40AF)', marginBottom: '2px' }}>
                    2. Dynamic Pricing Engine
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--sc-text-secondary, #6B665C)' }}>
                    7 mathematical models with anti-tampering verification and 0% commission pass-through rules.
                  </div>
                </div>

                <div style={{ padding: '12px', borderRadius: '12px', background: '#FFFFFF', border: '1px solid var(--sc-surface-secondary, #E2E8F0)' }}>
                  <div style={{ fontWeight: 700, fontSize: '0.84rem', color: 'var(--sc-dark-accent, #1E40AF)', marginBottom: '2px' }}>
                    3. Live Dispatch Oversight
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--sc-text-secondary, #6B665C)' }}>
                    Real-time citywide tracking of assigned workers, routes, and OTP handoffs.
                  </div>
                </div>
              </div>

              <div style={{ marginTop: '16px', padding: '10px 12px', background: 'rgba(226, 232, 240, 0.45)', borderRadius: '10px', border: '1px solid var(--sc-surface-secondary, #E2E8F0)', fontSize: '0.75rem', color: 'var(--sc-text-main, #0F172A)' }}>
                <strong>Admin Credentials</strong>: <code>admin2@gmail.com</code> / <code>Admin@123</code>
              </div>
            </div>
          )}

          {role === 'b2b' && (
            <div>
              <h2 className="auth-side-title">Society & B2B Partner Portal</h2>
              <p style={{ fontSize: '0.82rem', color: 'var(--sc-text-secondary, #6B665C)', marginBottom: '16px' }}>
                Dedicated management portal for residential societies, commercial complexes, and enterprises:
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ padding: '12px', borderRadius: '12px', background: '#FFFFFF', border: '1px solid var(--sc-surface-secondary, #E2E8F0)' }}>
                  <div style={{ fontWeight: 700, fontSize: '0.84rem', color: 'var(--sc-dark-accent, #1E40AF)', marginBottom: '2px' }}>
                    1. Society AMC & Preventative Care
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--sc-text-secondary, #6B665C)' }}>
                    Annual maintenance contracts for water tanks, elevators, CCTV, and pest control.
                  </div>
                </div>

                <div style={{ padding: '12px', borderRadius: '12px', background: '#FFFFFF', border: '1px solid var(--sc-surface-secondary, #E2E8F0)' }}>
                  <div style={{ fontWeight: 700, fontSize: '0.84rem', color: 'var(--sc-dark-accent, #1E40AF)', marginBottom: '2px' }}>
                    2. Security & Facility Staffing
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--sc-text-secondary, #6B665C)' }}>
                    Deploy verified security guards, housekeeping, and facility attendants with digital attendance.
                  </div>
                </div>

                <div style={{ padding: '12px', borderRadius: '12px', background: '#FFFFFF', border: '1px solid var(--sc-surface-secondary, #E2E8F0)' }}>
                  <div style={{ fontWeight: 700, fontSize: '0.84rem', color: 'var(--sc-dark-accent, #1E40AF)', marginBottom: '2px' }}>
                    3. Consolidated Billing & Invoices
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--sc-text-secondary, #6B665C)' }}>
                    Monthly corporate billing with GST compliant invoicing and detailed work logs.
                  </div>
                </div>
              </div>

              <div style={{ marginTop: '16px', padding: '10px 12px', background: 'rgba(226, 232, 240, 0.45)', borderRadius: '10px', border: '1px solid var(--sc-surface-secondary, #E2E8F0)', fontSize: '0.75rem', color: 'var(--sc-text-main, #0F172A)' }}>
                <strong>B2B Credentials</strong>: <code>b2b@gmail.com</code> / <code>B2B@123</code>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};

export default LoginPage;
