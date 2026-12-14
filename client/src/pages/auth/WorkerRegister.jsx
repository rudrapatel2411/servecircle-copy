import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  HiOutlineArrowRight,
  HiOutlineArrowLeft,
  HiOutlineCheckCircle,
  HiOutlineWrenchScrewdriver,
  HiOutlineBolt,
  HiOutlineSparkles,
  HiOutlineTruck,
  HiOutlineHome,
  HiOutlineHeart,
  HiOutlineShieldCheck,
  HiOutlineMapPin,
  HiOutlineCalendarDays,
  HiOutlineTv,
  HiOutlineCube,
  HiOutlineBriefcase,
  HiOutlineAcademicCap,
  HiOutlineBuildingOffice2,
  HiOutlineSun,
  HiOutlineUsers,
  HiOutlineCake,
  HiOutlineMagnifyingGlass,
  HiOutlineUser,
  HiOutlineEnvelope,
  HiOutlinePhone,
  HiOutlineLockClosed,
  HiOutlineXMark,
} from 'react-icons/hi2';
import LanguageToggle from '../../components/LanguageToggle';
import { requestApi, requestAuth, saveSession } from '../../utils/authSession';
import { setWorkerSession } from '../worker/workerApi';
import {
  AlertBanner,
  BookingTimeline,
  IconTile,
  SkeletonCardGrid,
  StatusPill,
} from '../../components/ui';
import './AuthPages.css';

const CATEGORY_ICONS = {
  'home-repairs': HiOutlineWrenchScrewdriver,
  'vehicle-services': HiOutlineTruck,
  'cleaning-hygiene': HiOutlineSparkles,
  'home-it-smart-devices': HiOutlineTv,
  'care-family': HiOutlineHeart,
  'utility-daily-help': HiOutlineHome,
  'learning-support': HiOutlineAcademicCap,
  'property-society': HiOutlineBuildingOffice2,
  'seasonal-festive': HiOutlineBolt,
  'furniture-decor': HiOutlineCube,
  'garden-outdoor': HiOutlineSun,
  'packers-movers': HiOutlineTruck,
  'health-wellness': HiOutlineShieldCheck,
  'kids-elderly-care': HiOutlineUsers,
  'pet-services': HiOutlineHeart,
  'food-kitchen': HiOutlineCake,
  'travel-commute': HiOutlineMapPin,
  'society-management': HiOutlineBriefcase,
  'events-hub': HiOutlineCalendarDays,
};

const EXPERIENCE_OPTIONS = [
  { value: 'fresher', label: 'Fresher (No experience — will learn)' },
  { value: '1_2_years', label: '1–2 Years Experience' },
  { value: '3_5_years', label: '3–5 Years Experience' },
  { value: '5_plus', label: '5+ Years (Expert Level)' },
];

const WorkerRegister = () => {
  const navigate = useNavigate();
  const [step, setStep] = useState(1); // 1 = Basic Info, 2 = Skills, 3 = Success
  const [categories, setCategories] = useState([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [activeCategoryId, setActiveCategoryId] = useState('');
  const [skillQuery, setSkillQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [submittedResult, setSubmittedResult] = useState(null);

  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
    city: '',
    address: '',
    skillIds: [],
    experienceBand: 'fresher',
    experienceNotes: '',
  });

  useEffect(() => {
    let mounted = true;
    requestApi('/api/catalog/categories')
      .then((res) => {
        if (!mounted) return;
        const cats = res.categories || [];
        setCategories(cats);
        if (cats.length > 0) setActiveCategoryId(cats[0].id);
      })
      .catch((err) => {
        if (mounted) setError(err.message || 'Failed to load service catalog');
      })
      .finally(() => {
        if (mounted) setCatalogLoading(false);
      });
    return () => { mounted = false; };
  }, []);

  const update = (key, value) => {
    if (error) setError('');
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const toggleSkill = (skillId) => {
    if (error) setError('');
    setForm((prev) => ({
      ...prev,
      skillIds: prev.skillIds.includes(skillId)
        ? prev.skillIds.filter((s) => s !== skillId)
        : [...prev.skillIds, skillId],
    }));
  };

  const selectedCategoryObj = categories.find((c) => c.id === activeCategoryId);
  const selectedSkillObjects = categories
    .flatMap((c) => c.skills || [])
    .filter((s) => form.skillIds.includes(s.id));

  const trimmedQuery = skillQuery.trim().toLowerCase();
  const visibleSkills = trimmedQuery
    ? categories
        .flatMap((c) => (c.skills || []).map((s) => ({ ...s, categoryName: c.name })))
        .filter((s) => s.name.toLowerCase().includes(trimmedQuery) || s.categoryName.toLowerCase().includes(trimmedQuery))
    : selectedCategoryObj?.skills || [];

  const validateStep1 = () => {
    if (form.fullName.trim().length < 2) {
      return 'Please enter your full name (at least 2 characters).';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      return 'Please enter a valid email address.';
    }
    if (!/^[0-9+\-\s]{10,15}$/.test(form.phone.trim())) {
      return 'Please enter a valid 10–15 digit mobile number.';
    }
    if (form.password.length < 8) {
      return `Password must be at least 8 characters (currently ${form.password.length}).`;
    }
    if (form.city.trim().length < 2) {
      return 'Please enter your city (at least 2 characters).';
    }
    return null;
  };

  const handleNextStep = () => {
    const validationError = validateStep1();
    if (validationError) {
      setError(validationError);
      return;
    }
    setError('');
    setStep(2);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (step === 1) {
      handleNextStep();
      return;
    }
    if (form.skillIds.length === 0) {
      setError('Please select at least one skill to apply for.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await requestAuth('/api/auth/register/worker', {
        fullName: form.fullName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        password: form.password,
        city: form.city.trim(),
        address: form.address.trim() || undefined,
        experienceBand: form.experienceBand,
        experienceNotes: form.experienceNotes.trim() || undefined,
        skillIds: form.skillIds,
      });

      const sessionData = { token: data.token, user: data.user };
      saveSession(sessionData);
      setWorkerSession(sessionData);
      setSubmittedResult(data);
      setStep(3);
    } catch (err) {
      setError(err.message || 'Registration failed. Please check your details.');
    } finally {
      setLoading(false);
    }
  };

  const renderTopBar = (rightLink) => (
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
          {rightLink}
        </div>
      </div>
    </header>
  );

  // ── Step 3: Success Screen ──
  if (step === 3) {
    const apps = submittedResult?.applications || [];
    return (
      <div className="auth-page">
        {renderTopBar(
          <Link to="/" className="sb gl sm sz-s">
            ← <span className="sc-hide-phone">Back to </span>Home
          </Link>
        )}

        <div className="container" style={{ maxWidth: '660px', padding: '24px 16px 48px' }}>
          <div className="gl gl-static auth-panel" style={{ textAlign: 'center' }}>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '14px' }}>
              <IconTile icon={HiOutlineCheckCircle} tone="ok" size="lg" />
            </div>
            <h1 className="auth-title" style={{ marginBottom: '10px' }}>
              Account Created &amp; Skill Applications Submitted!
            </h1>
            <p style={{ color: 'var(--ink-2, #4E5F85)', fontSize: '0.95rem', lineHeight: 1.6, marginBottom: '22px' }}>
              Your worker profile (<strong>{submittedResult?.workerProfile?.workerCode}</strong>) is registered. The next step is to <strong>visit your nearest ServeCircle Hub/Office</strong> for a brief in-person interview and practical skill test.
            </p>

            <div className="sk" style={{ borderRadius: '20px', padding: '16px', marginBottom: '18px', textAlign: 'left' }}>
              <h3 style={{ fontWeight: 800, fontSize: '0.92rem', marginBottom: '10px', color: 'var(--navy, #0B1E4F)' }}>Submitted Skill Applications</h3>
              {apps.map((app) => (
                <div key={app.id} className="rw" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 4px', gap: '10px' }}>
                  <div>
                    <strong style={{ color: 'var(--navy, #0B1E4F)' }}>{app.skill?.name}</strong>{' '}
                    <span style={{ color: 'var(--ink-2, #4E5F85)', fontSize: '0.82rem' }}>({app.skill?.category?.name})</span>
                    <div style={{ fontSize: '0.76rem', color: 'var(--ink-2, #4E5F85)' }}>ID: {app.applicationCode}</div>
                  </div>
                  <StatusPill status={app.status} />
                </div>
              ))}
            </div>

            <div style={{ textAlign: 'left', marginBottom: '16px' }}>
              <AlertBanner
                tone="wn"
                title="What Happens Next?"
                message="1. Bring Aadhar/ID to Hub · 2. Short practical test · 3. Skill activation within 24h · 4. Senior shadowing if Junior · 5. Track status inside Onboarding Portal."
              />
            </div>

            <div style={{ textAlign: 'left', marginBottom: '24px' }}>
              <AlertBanner
                tone="ok"
                icon={HiOutlineMapPin}
                title={`ServeCircle Hub, ${form.city || 'Ahmedabad'}`}
                message={`Our team will contact you on ${form.phone} to schedule your visit slot.`}
              />
            </div>

            <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => navigate('/worker', { replace: true })}
                className="pb"
              >
                Go to Worker Onboarding Portal <HiOutlineArrowRight />
              </button>
              <Link to="/login" className="sb gl sm">
                Go to Sign In
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-page">
      {renderTopBar(
        <Link to="/login" className="sb gl sm sz-s">
          <span className="sc-hide-phone">Already Registered? </span>Sign In
        </Link>
      )}

      <div className="container auth-grid">
        {/* LEFT: Glass Form Panel */}
        <section className="auth-panel gl gl-static">
          <div style={{ marginBottom: '20px' }}>
            <BookingTimeline steps={['Basic Info', 'Skills & Experience']} currentIndex={step - 1} />
          </div>

          <span className="auth-kicker">{step === 1 ? 'Join as a Worker' : 'Step 2 of 2'}</span>
          <h1 className="auth-title" style={{ marginBottom: '6px' }}>
            {step === 1 ? 'Register & Apply for Skills' : 'Your Skills & Services'}
          </h1>
          <p className="auth-subtitle" style={{ marginBottom: '20px' }}>
            {step === 1
              ? 'Step 1 of 2 — Enter your personal & contact details to create your worker account.'
              : 'Choose your service categories, specific skills, and experience level.'}
          </p>

          {error && <AlertBanner tone="er" message={error} />}

          <form onSubmit={handleSubmit}>
            {step === 1 && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))', gap: '14px' }}>
                <div>
                  <label className="lb">Full Name *</label>
                  <div className="fw sk">
                    <HiOutlineUser className="ti" />
                    <input
                      className="fld"
                      required
                      value={form.fullName}
                      onChange={(e) => update('fullName', e.target.value)}
                      placeholder="As on Aadhar Card"
                    />
                  </div>
                </div>
                <div>
                  <label className="lb">Email Address *</label>
                  <div className="fw sk">
                    <HiOutlineEnvelope className="ti" />
                    <input
                      type="email"
                      className="fld"
                      required
                      value={form.email}
                      onChange={(e) => update('email', e.target.value)}
                      placeholder="you@example.com"
                    />
                  </div>
                </div>
                <div>
                  <label className="lb">Mobile Number *</label>
                  <div className="fw sk">
                    <HiOutlinePhone className="ti" />
                    <input
                      className="fld"
                      required
                      value={form.phone}
                      onChange={(e) => update('phone', e.target.value)}
                      placeholder="10-digit mobile"
                    />
                  </div>
                </div>
                <div>
                  <label className="lb">Password (min 8 chars) *</label>
                  <div className="fw sk">
                    <HiOutlineLockClosed className="ti" />
                    <input
                      type="password"
                      className="fld"
                      required
                      minLength={8}
                      value={form.password}
                      onChange={(e) => update('password', e.target.value)}
                      placeholder="Minimum 8 characters"
                    />
                  </div>
                  {form.password.length > 0 && form.password.length < 8 && (
                    <span className="hp wn">{form.password.length}/8 characters minimum</span>
                  )}
                </div>
                <div>
                  <label className="lb">Your City *</label>
                  <div className="fw sk">
                    <HiOutlineMapPin className="ti" />
                    <input
                      className="fld"
                      required
                      value={form.city}
                      onChange={(e) => update('city', e.target.value)}
                      placeholder="e.g., Ahmedabad, Surat, Vadodara"
                    />
                  </div>
                </div>
                <div>
                  <label className="lb">Address (Optional)</label>
                  <div className="fw sk">
                    <HiOutlineHome className="ti" />
                    <input
                      className="fld"
                      value={form.address}
                      onChange={(e) => update('address', e.target.value)}
                      placeholder="Area / Street"
                    />
                  </div>
                </div>

                <div className="auth-form-footer" style={{ gridColumn: '1 / -1', marginTop: '12px' }}>
                  <span className="auth-hint">
                    Already registered? <Link to="/login" className="auth-alt-link">Sign in</Link>
                  </span>
                  <button type="button" onClick={handleNextStep} className="pb">
                    Next: Select Skills <HiOutlineArrowRight />
                  </button>
                </div>
              </div>
            )}

            {step === 2 && (
              <div>
                {/* Search Skills */}
                <div style={{ marginBottom: '16px' }}>
                  <label className="lb">Search Skills Across All Categories</label>
                  <div className="fw sk">
                    <HiOutlineMagnifyingGlass className="ti" />
                    <input
                      className="fld"
                      value={skillQuery}
                      onChange={(e) => setSkillQuery(e.target.value)}
                      placeholder="Search e.g. Plumber, AC Technician, Deep Cleaning..."
                    />
                    {skillQuery && (
                      <button
                        type="button"
                        className="xb"
                        onClick={() => setSkillQuery('')}
                        aria-label="Clear search"
                      >
                        <HiOutlineXMark size={14} />
                      </button>
                    )}
                  </div>
                </div>

                {/* Service Category Grid */}
                {!trimmedQuery && (
                  <div style={{ marginBottom: '16px' }}>
                    <label className="lb">1. Browse Service Category ({categories.length} Categories)</label>
                    {catalogLoading ? (
                      <SkeletonCardGrid count={6} />
                    ) : (
                      <div className="auth-cat-grid">
                        {categories.map((cat) => {
                          const active = cat.id === activeCategoryId;
                          const Icon = CATEGORY_ICONS[cat.slug] || HiOutlineWrenchScrewdriver;
                          const selectedCountInCat = (cat.skills || []).filter((sk) => form.skillIds.includes(sk.id)).length;
                          return (
                            <button
                              key={cat.id}
                              type="button"
                              onClick={() => setActiveCategoryId(cat.id)}
                              className={`auth-cat-pill ${active ? 'active' : ''}`}
                            >
                              <span style={{ display: 'flex', alignItems: 'center', gap: '7px', minWidth: 0 }}>
                                <Icon size={16} style={{ flexShrink: 0 }} />
                                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{cat.name}</span>
                              </span>
                              {selectedCountInCat > 0 && (
                                <span
                                  style={{
                                    fontSize: '0.7rem',
                                    background: active ? 'rgba(255,255,255,0.25)' : 'var(--primary, #1646D6)',
                                    color: '#FFFFFF',
                                    borderRadius: '9999px',
                                    padding: '2px 7px',
                                    flexShrink: 0,
                                  }}
                                >
                                  {selectedCountInCat}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Skills Selection */}
                {(trimmedQuery || selectedCategoryObj) && (
                  <div className="sk" style={{ marginBottom: '16px', padding: '14px', borderRadius: '20px' }}>
                    <div style={{ fontWeight: 800, fontSize: '0.86rem', marginBottom: '10px', color: 'var(--navy, #0B1E4F)' }}>
                      {trimmedQuery
                        ? `Matching Skills (${visibleSkills.length})`
                        : `2. Specific Skills in ${selectedCategoryObj.name} (Select all that apply) *`}
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                      {visibleSkills.length === 0 ? (
                        <span style={{ fontSize: '0.82rem', color: 'var(--ink-2, #4E5F85)' }}>No matching skills found.</span>
                      ) : (
                        visibleSkills.map((skill) => {
                          const selected = form.skillIds.includes(skill.id);
                          return (
                            <button
                              key={skill.id}
                              type="button"
                              onClick={() => toggleSkill(skill.id)}
                              className={`chip gl sm ${selected ? 'active' : ''}`}
                            >
                              {selected && <HiOutlineCheckCircle size={14} />}
                              {skill.name}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}

                {selectedSkillObjects.length > 0 && (
                  <div style={{ marginBottom: '16px' }}>
                    <AlertBanner
                      tone="inf"
                      title={`Selected Skills (${selectedSkillObjects.length})`}
                      message={selectedSkillObjects.map((s) => s.name).join(', ')}
                    />
                  </div>
                )}

                {/* Experience Level Cards */}
                <div style={{ marginBottom: '16px' }}>
                  <label className="lb">3. Your Experience Level *</label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {EXPERIENCE_OPTIONS.map((opt) => {
                      const active = form.experienceBand === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => update('experienceBand', opt.value)}
                          className={`auth-profile-row ${active ? 'active' : ''}`}
                          style={{ width: '100%', textAlign: 'left', fontWeight: 700, fontSize: '0.84rem', color: 'var(--navy, #0B1E4F)' }}
                        >
                          <span>{opt.label}</span>
                          {active && <HiOutlineCheckCircle size={18} style={{ color: 'var(--primary, #1646D6)', flexShrink: 0 }} />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Experience Summary */}
                <div style={{ marginBottom: '18px' }}>
                  <label className="lb">Experience Summary (Optional)</label>
                  <div className="fw sk">
                    <HiOutlineBriefcase className="ti" />
                    <input
                      className="fld"
                      value={form.experienceNotes}
                      onChange={(e) => update('experienceNotes', e.target.value)}
                      placeholder="Certifications, past work, tools you own..."
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '10px', marginTop: '18px', flexWrap: 'wrap' }}>
                  <button type="button" onClick={() => setStep(1)} className="sb gl sm" style={{ flex: '1 1 120px' }}>
                    <HiOutlineArrowLeft /> Back
                  </button>
                  <button type="submit" disabled={loading} className="pb" style={{ flex: '2 1 200px' }}>
                    {loading ? 'Submitting Application...' : 'Submit Application'} {!loading && <HiOutlineArrowRight />}
                  </button>
                </div>
              </div>
            )}
          </form>
        </section>

        {/* RIGHT: How It Works Glass Panel */}
        <aside className="auth-panel gl gl-static">
          <h2 className="auth-side-title">How the Process Works</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {[
              { num: '1.', title: 'Register Online', desc: 'Fill your details and choose your service categories & specific skills.', icon: HiOutlineUser },
              { num: '2.', title: 'Visit ServeCircle Hub', desc: 'Come to our office with your Aadhar Card for a short interview and practical skill test.', icon: HiOutlineMapPin },
              { num: '3.', title: 'Get Approved', desc: 'Our team verifies your skills and activates your worker profile within 24 hours.', icon: HiOutlineCheckCircle },
              { num: '4.', title: 'Rookie / Junior Training', desc: 'If new, you will shadow a Senior Pro for supervised jobs while building experience.', icon: HiOutlineAcademicCap },
              { num: '5.', title: 'Start Earning Solo', desc: 'Once approved, receive jobs directly with instant payouts and zero commission on pass-throughs.', icon: HiOutlineBriefcase },
            ].map((item) => (
              <div key={item.title} className="auth-role-card" style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
                <IconTile icon={item.icon} tone="inf" />
                <div>
                  <div className="auth-role-head" style={{ marginBottom: '2px' }}>
                    <span className="auth-role-name">{item.num} {item.title}</span>
                  </div>
                  <p className="auth-role-text">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>
          <div style={{ marginTop: '16px' }}>
            <AlertBanner
              tone="ok"
              icon={HiOutlineShieldCheck}
              title="100% Secure"
              message="Your data is encrypted. Physical ID verification happens at our ServeCircle Hub only."
            />
          </div>
        </aside>
      </div>
    </div>
  );
};

export default WorkerRegister;
