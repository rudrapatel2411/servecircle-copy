import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  HiOutlineArrowRight,
  HiOutlineShieldCheck,
  HiOutlineClock,
  HiOutlineCheckCircle,
  HiOutlineXCircle,
  HiOutlineExclamationTriangle,
  HiOutlineNoSymbol,
  HiOutlineUserPlus,
  HiOutlinePhone,
} from 'react-icons/hi2';
import '../Dashboard.css';
import { useTranslation } from 'react-i18next';

const STATUS_SCREENS = {
  pending_interview: {
    icon: <HiOutlineClock size={40} />,
    title: 'Application Received',
    color: '#d97706',
    bg: '#fffbeb',
    border: '#fde68a',
    message: 'Your registration is submitted. Please visit your nearest ServeCircle Hub for the in-person interview and practical skill test. Our team will contact you to schedule your slot.',
    steps: [
      '1. Registration submitted successfully.',
      '2. Visit ServeCircle Hub with your Aadhaar Card.',
      '3. Complete the practical skill interview.',
      '4. Get approved and start receiving service requests.',
    ],
  },
  interview_done: {
    icon: <HiOutlineCheckCircle size={40} />,
    title: 'Interview Completed',
    color: '#2563eb',
    bg: '#eff6ff',
    border: '#bfdbfe',
    message: 'You have completed the in-person interview. Our verification team is reviewing your profile. You will receive a notification once your account is activated.',
    steps: [
      '1. Registration submitted.',
      '2. Hub interview completed.',
      '3. Verification under review.',
      '4. Account will be activated shortly.',
    ],
  },
  rejected: {
    icon: <HiOutlineXCircle size={40} />,
    title: 'Application Not Approved',
    color: '#dc2626',
    bg: '#fef2f2',
    border: '#fecaca',
    message: 'Your application was not approved at this time. Please contact ServeCircle support for more details.',
    steps: null,
  },
  suspended: {
    icon: <HiOutlineExclamationTriangle size={40} />,
    title: 'Account Suspended',
    color: '#d97706',
    bg: '#fffbeb',
    border: '#fde68a',
    message: 'Your worker account has been temporarily suspended. Please contact support to review compliance issues and restore standing.',
    steps: null,
  },
  blocked: {
    icon: <HiOutlineNoSymbol size={40} />,
    title: 'Account Blocked',
    color: '#dc2626',
    bg: '#fef2f2',
    border: '#fecaca',
    message: 'Your worker account has been blocked due to policy violations. Please reach out to support if you believe this was an error.',
    steps: null,
  },
  expired: {
    icon: <HiOutlineClock size={40} />,
    title: 'Verification Expired',
    color: '#475569',
    bg: '#f8fafc',
    border: '#e2e8f0',
    message: 'Your verification credentials have expired. Please submit updated identification to renew your standing.',
    steps: null,
  },
};

const WorkerAuthPrompt = ({ onSignIn, loading, error, currentUser, workerStatus }) => {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [formError, setFormError] = useState('');

  // If user is logged in but not approved, show a status screen instead of login form
  if (currentUser && workerStatus && !['approved_rookie', 'approved_junior', 'approved_senior', 'approved', 'active'].includes(workerStatus)) {
    const screen = STATUS_SCREENS[workerStatus] || {
      icon: <HiOutlineClock size={40} />,
      title: 'Application Under Review',
      color: '#2563eb',
      bg: '#eff6ff',
      border: '#bfdbfe',
      message: `Your account status is "${workerStatus}". Our administration team is reviewing your profile.`,
      steps: null,
    };
    return (
      <div className="page-content">
        <div style={{ maxWidth: '560px', margin: '0 auto' }}>
          <div className="gl gl-static" style={{
            borderRadius: '26px',
            padding: '36px 32px',
            textAlign: 'center',
          }}>
            <div style={{ color: screen.color, display: 'flex', justifyContent: 'center', marginBottom: '16px' }}>
              {screen.icon}
            </div>
            <h2 style={{ fontWeight: 700, fontSize: '1.4rem', color: 'var(--ink)', marginBottom: '10px' }}>
              {screen.title}
            </h2>
            <p style={{ fontSize: '0.9rem', color: 'var(--sub)', lineHeight: 1.6, marginBottom: '24px' }}>
              {screen.message}
            </p>

            {screen.steps && (
              <div className="sk" style={{ borderRadius: '16px', padding: '16px 20px', textAlign: 'left', marginBottom: '24px' }}>
                {screen.steps.map((step, i) => (
                  <div key={i} style={{ fontSize: '0.85rem', color: 'var(--ink)', padding: '5px 0', fontWeight: 500 }}>
                    {step}
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
              <a href="tel:1800123456" className="pb sz-s" style={{ textDecoration: 'none' }}>
                <HiOutlinePhone /> Call ServeCircle Support
              </a>
              <button
                className="sb gl sm sz-s"
                onClick={() => {
                  localStorage.removeItem('servecircle_worker_session');
                  localStorage.removeItem('servecircle_session');
                  window.location.href = '/login';
                }}
              >
                Logout
              </button>
            </div>

            {workerStatus === 'pending_interview' && currentUser && (
              <div style={{ marginTop: '20px', fontSize: '0.8125rem', color: 'var(--navy-500)' }}>
                Logged in as <strong>{currentUser.name}</strong> ({currentUser.email})
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Default: Login form for workers
  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError('');
    if (!email || !password) {
      setFormError('Email and password are required');
      return;
    }
    try {
      await onSignIn(email, password);
    } catch {
      // Error shown from parent state
    }
  };

  return (
    <div className="page-content">
      <div style={{ maxWidth: '480px', margin: '0 auto' }}>
        <div className="page-header" style={{ textAlign: 'center', justifyContent: 'center' }}>
          <div>
            <h1 className="page-title">Worker Panel</h1>
            <p className="page-subtitle">Sign in to manage your jobs, schedule, and earnings.</p>
          </div>
        </div>

        <div className="gl gl-static" style={{ padding: '32px', borderRadius: '26px' }}>
          <h3 style={{ marginBottom: '6px', fontWeight: 700, color: 'var(--ink)' }}>Worker Sign In</h3>
          <p style={{ color: 'var(--sub)', marginBottom: '20px', fontSize: '0.875rem' }}>
            Enter your registered service professional credentials.
          </p>

          <form onSubmit={handleSubmit}>
            <div style={{ marginBottom: '14px' }}>
              <label className="lb" htmlFor="worker-email">Email Address</label>
              <div className="fw sk">
                <input
                  id="worker-email"
                  className="fld"
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  autoComplete="username"
                />
              </div>
            </div>

            <div style={{ marginBottom: '16px' }}>
              <label className="lb" htmlFor="worker-password">Password</label>
              <div className="fw sk">
                <input
                  id="worker-password"
                  className="fld"
                  type="password"
                  placeholder="Enter password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete="current-password"
                />
              </div>
            </div>

            {(formError || error) && (
              <div className="gl gl-static al" style={{ padding: '10px 14px', borderRadius: '14px', marginBottom: '14px', fontSize: '0.85rem', color: 'var(--er)', borderColor: 'rgba(224,53,43,0.28)' }}>
                {formError || error}
              </div>
            )}

            <button className="pb sz-l" type="submit" disabled={loading} style={{ width: '100%', marginBottom: '14px' }}>
              {loading ? 'Signing in...' : 'Sign In as Worker'} {!loading && <HiOutlineArrowRight />}
            </button>
          </form>

          <div style={{ borderTop: '1px solid var(--gb2)', paddingTop: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <Link to="/worker-register" className="sb gl sm" style={{ width: '100%', textAlign: 'center', display: 'flex', justifyContent: 'center', gap: '8px', textDecoration: 'none' }}>
              <HiOutlineUserPlus /> New Worker? Apply to Join
            </Link>
          </div>
        </div>

        {/* Verification info note */}
        <div className="gl gl-static al" style={{ marginTop: '16px', borderRadius: '18px', padding: '14px 16px', fontSize: '0.8125rem', color: 'var(--sub)', display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
          <HiOutlineShieldCheck style={{ fontSize: '1.25rem', flexShrink: 0, marginTop: '1px', color: 'var(--blue)' }} />
          <div>
            <strong style={{ color: 'var(--ink)' }}>Verification Policy:</strong> Only registered professionals who have completed the in-person skill interview and been approved by ServeCircle Administration can access active job dispatches.
          </div>
        </div>
      </div>
    </div>
  );
};

export default WorkerAuthPrompt;
