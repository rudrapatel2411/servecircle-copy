import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  HiOutlineArrowRight,
  HiOutlineUserPlus,
  HiOutlineShieldCheck,
  HiOutlineUserGroup,
  HiOutlineClock,
  HiOutlineUser,
  HiOutlineEnvelope,
  HiOutlinePhone,
  HiOutlineMapPin,
  HiOutlineLockClosed,
  HiOutlineBriefcase,
  HiOutlineEye,
  HiOutlineEyeSlash,
} from 'react-icons/hi2';
import { useTranslation } from 'react-i18next';
import { roleHome, requestAuth, saveSession } from '../../utils/authSession.js';
import LanguageToggle from '../../components/LanguageToggle';
import { AlertBanner, IconTile } from '../../components/ui';
import './AuthPages.css';

const RegisterPage = () => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    city: '',
    password: '',
    role: 'customer',
  });
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const update = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (form.role === 'worker') {
      navigate('/worker-register');
      return;
    }
    if (!form.name || !form.email || !form.phone || !form.password) {
      setError(t('auth.validationError', 'Name, email, phone, and password (min 8 chars) are required'));
      return;
    }
    setError('');
    setIsSubmitting(true);
    try {
      const data = await requestAuth('/api/auth/register', {
        fullName: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        city: form.city.trim() || undefined,
        password: form.password,
        role: form.role === 'b2b' ? 'B2B' : 'CUSTOMER',
      });
      saveSession({ token: data.token, user: data.user });
      navigate(roleHome[data.user.role] || '/customer', { replace: true });
    } catch (err) {
      setError(err.message || 'Unable to register account');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      {/* Dedicated Frosted Glass Top Bar */}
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
        <section className="auth-panel gl gl-static">
          <span className="auth-kicker">
            <HiOutlineUserPlus size={14} />
            {t('auth.join', 'Join ServeCircle')}
          </span>
          <h1 className="auth-title">{t('auth.createAccount', 'Create account')}</h1>
          <p className="auth-subtitle">{t('auth.setupProfile', 'Set up your profile and get into your panel in one step.')}</p>

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <label className="lb" htmlFor="register-name">{t('auth.fullName', 'Full name')}</label>
              <div className="fw sk">
                <HiOutlineUser className="ti" />
                <input
                  id="register-name"
                  className="fld"
                  value={form.name}
                  onChange={(event) => update('name', event.target.value)}
                  placeholder={t('auth.enterFullName', 'Enter full name')}
                />
              </div>
            </div>

            <div>
              <label className="lb" htmlFor="register-email">{t('auth.email', 'Email')}</label>
              <div className="fw sk">
                <HiOutlineEnvelope className="ti" />
                <input
                  id="register-email"
                  type="email"
                  className="fld"
                  value={form.email}
                  onChange={(event) => update('email', event.target.value)}
                  placeholder="you@example.com"
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(210px, 100%), 1fr))', gap: '14px' }}>
              <div>
                <label className="lb" htmlFor="register-phone">{t('auth.phone', 'Phone')}</label>
                <div className="fw sk">
                  <HiOutlinePhone className="ti" />
                  <input
                    id="register-phone"
                    className="fld"
                    value={form.phone}
                    onChange={(event) => update('phone', event.target.value)}
                    placeholder={t('auth.tenDigitPhone', '10-digit phone')}
                  />
                </div>
              </div>

              <div>
                <label className="lb" htmlFor="register-city">{t('auth.city', 'City')}</label>
                <div className="fw sk">
                  <HiOutlineMapPin className="ti" />
                  <input
                    id="register-city"
                    className="fld"
                    value={form.city}
                    onChange={(event) => update('city', event.target.value)}
                    placeholder="e.g., Ahmedabad, Pune"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="lb" htmlFor="register-password">{t('auth.password', 'Password')}</label>
              <div className="fw sk">
                <HiOutlineLockClosed className="ti" />
                <input
                  id="register-password"
                  type={showPassword ? 'text' : 'password'}
                  className="fld"
                  value={form.password}
                  onChange={(event) => update('password', event.target.value)}
                  placeholder={t('auth.createPassword', 'Create password')}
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

            <div>
              <label className="lb" htmlFor="register-role">{t('auth.accountType', 'Account type')}</label>
              <div className="fw sk">
                <HiOutlineBriefcase className="ti" />
                <select
                  id="register-role"
                  className="fld"
                  value={form.role}
                  onChange={(event) => update('role', event.target.value)}
                >
                  <option value="customer">{t('auth.customer', 'Customer')}</option>
                  <option value="b2b">{t('auth.b2b', 'B2B Partner')}</option>
                  <option value="worker">{t('auth.worker', 'Worker (Skill Assessment Onboarding)')}</option>
                </select>
              </div>
            </div>

            {error && <AlertBanner tone="er" message={error} />}

            <div className="auth-form-footer">
              <button className="pb" type="submit" disabled={isSubmitting}>
                {isSubmitting ? t('auth.creatingAccount', 'Creating account...') : t('auth.createAccountBtn', 'Create account')}
                <HiOutlineArrowRight />
              </button>
              <span className="auth-hint">
                {t('auth.alreadyRegistered', 'Already registered? ')} <Link to="/login" className="auth-alt-link">{t('auth.signIn', 'Sign in')}</Link>
              </span>
            </div>
          </form>
        </section>

        <aside className="auth-panel gl gl-static">
          <h2 className="auth-side-title">{t('auth.whatYouGet', 'What you get')}</h2>
          <div className="auth-role-grid">
            <div className="auth-role-card" style={{ display: 'flex', gap: '14px', alignItems: 'flex-start' }}>
              <IconTile icon={HiOutlineClock} tone="inf" />
              <div>
                <div className="auth-role-name">{t('auth.benefit1Title', 'Under 30-min Response')}</div>
                <p className="auth-role-text">{t('auth.benefit1Desc', 'Get verified professionals at your doorstep instantly or schedule for later.')}</p>
              </div>
            </div>
            <div className="auth-role-card" style={{ display: 'flex', gap: '14px', alignItems: 'flex-start' }}>
              <IconTile icon={HiOutlineShieldCheck} tone="ok" />
              <div>
                <div className="auth-role-name">{t('auth.benefit2Title', 'Secure & Verified')}</div>
                <p className="auth-role-text">{t('auth.benefit2Desc', 'Every service provider undergoes a strict police verification and background check.')}</p>
              </div>
            </div>
            <div className="auth-role-card" style={{ display: 'flex', gap: '14px', alignItems: 'flex-start' }}>
              <IconTile icon={HiOutlineUserGroup} tone="wn" />
              <div>
                <div className="auth-role-name">{t('auth.benefit3Title', 'Community Discounts')}</div>
                <p className="auth-role-text">{t('auth.benefit3Desc', "Join your society's active bookings and unlock up to 30% group discounts.")}</p>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};

export default RegisterPage;
