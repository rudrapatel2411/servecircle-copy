import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  HiOutlineShieldCheck, HiOutlineCheckCircle, HiOutlineLockClosed,
  HiOutlineBuildingLibrary, HiOutlinePhone,
} from 'react-icons/hi2';
import { IconTile } from '../../components/ui';
import '../Dashboard.css';
import './CustomerPages.css';

const TrustSafety = () => {
  const { t } = useTranslation();

  // Verification Steps State
  const [activeStep, setActiveStep] = useState(0);

  const verificationSteps = [
    {
      title: 'KYC & Aadhaar Verification',
      desc: 'Real-time validation of Aadhaar, PAN, and address proof using government API databases to verify absolute authenticity.',
      details: 'Every worker must supply bio-data and government ID cards. These are cross-referenced with national records to prevent identity theft.'
    },
    {
      title: 'Criminal Records Check',
      desc: 'Thorough background search of local police station records and court records to guarantee clean history.',
      details: 'We partner with premium background-check agencies who scan court records across national databases for past criminal histories.'
    },
    {
      title: 'Skill Assessment & Interview',
      desc: 'Every applicant undergoes an in-person hands-on skill test supervised by industry veterans before approval.',
      details: 'Electricians are tested on complex wiring, painters on finishes, and cleaning staff on standard hygiene protocols.'
    },
    {
      title: 'Safety Training & Code of Conduct',
      desc: 'Mandatory safe-behavior seminar including customer-privacy protocols, professional behavior, and hygiene standards.',
      details: 'Workers learn house entry protocols, respect guidelines, mask/sanitizer usage, and direct-to-app communication standards.'
    },
    {
      title: 'Continuous Review Audit',
      desc: 'Automated monitoring of customer feedback. Any worker dropping below 4.5 rating is suspended for retrial.',
      details: 'If a worker receives a low rating, an automated system holds their next dispatches and sends them for review.'
    }
  ];

  const protections = [
    {
      title: 'Call Masking / Number Privacy',
      desc: 'Your actual phone number is never shared. The app uses masked calls so workers only see a temporary virtual routing number.',
      icon: <HiOutlineLockClosed style={{ color: 'var(--accent-violet-text)' }} />
    },
    {
      title: '₹10,000 Damage Insurance',
      desc: 'Any accidental home damage caused during service execution is fully covered up to ₹10,000 by ServeCircle insurance partners.',
      icon: <HiOutlineBuildingLibrary style={{ color: 'var(--blue)' }} />
    },
    {
      title: '100% Satisfaction SLA',
      desc: 'Not satisfied with the service quality? We will dispatch another professional completely free or offer a full 100% refund.',
      icon: <HiOutlineShieldCheck style={{ color: 'var(--blue)' }} />
    }
  ];

  return (
    <div className="page-content">
      {/* Page Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('customer.trustSafety')}</h1>
          <p className="page-subtitle">Your safety is our absolute priority. Learn about our 5-tier verification process, caller-privacy protocols, and cash protection guarantees.</p>
        </div>
      </div>

      <div className="dashboard-grid sc-split-aside">

        {/* LEFT COLUMN: 5-TIER VERIFICATION PROCESS & PROTECTIONS */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>

          {/* Background Check Verification Steps */}
          <div className="gl gl-static" style={{ padding: '26px', borderRadius: '26px' }}>
            <h3 style={{ fontSize: '1.2rem', color: 'var(--navy, #0B1E4F)', fontWeight: 800, marginBottom: '8px' }}>
              The 5-Tier Background Check Process
            </h3>
            <p style={{ fontSize: '0.84rem', color: 'var(--ink-2, #4E5F85)', marginBottom: '20px' }}>
              Only <strong>1 out of 5 applicants</strong> makes it past our background screening checks. Click any tier below to inspect:
            </p>

            {/* Interactive Steps List */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {verificationSteps.map((step, idx) => {
                const isActive = activeStep === idx;
                return (
                  <div
                    key={idx}
                    onClick={() => setActiveStep(idx)}
                    className={isActive ? 'gl gl-static al inf' : 'sk'}
                    style={{
                      padding: '16px',
                      borderRadius: '20px',
                      cursor: 'pointer',
                      display: 'block',
                      border: isActive ? '1.5px solid var(--primary, #1646D6)' : undefined,
                    }}
                  >
                    <div style={{ display: 'flex', gap: '14px', alignItems: 'center' }}>
                      <span style={{
                        width: '30px',
                        height: '30px',
                        borderRadius: '50%',
                        background: isActive ? 'var(--primary, #1646D6)' : 'rgba(255,255,255,0.75)',
                        color: isActive ? '#FFFFFF' : 'var(--navy, #0B1E4F)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 800,
                        fontSize: '0.82rem',
                        flexShrink: 0,
                      }}>
                        {idx + 1}
                      </span>

                      <div style={{ flex: 1 }}>
                        <h4 style={{ fontSize: '0.94rem', fontWeight: 800, color: 'var(--navy, #0B1E4F)', margin: 0 }}>
                          {step.title}
                        </h4>
                        <p style={{ fontSize: '0.78rem', color: 'var(--ink-2, #4E5F85)', marginTop: '3px', marginBottom: 0 }}>
                          {step.desc}
                        </p>
                      </div>

                      <HiOutlineCheckCircle style={{ color: 'var(--primary, #1646D6)', fontSize: '1.2rem', flexShrink: 0 }} />
                    </div>

                    {isActive && (
                      <div className="sk" style={{ marginTop: '12px', padding: '12px 14px', borderRadius: '14px', fontSize: '0.8rem', color: 'var(--navy, #0B1E4F)', lineHeight: 1.5 }}>
                        <strong>Implementation Detail:</strong> {step.details}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Customer Protection SLA Guarantee */}
          <div className="gl gl-static" style={{ padding: '26px', borderRadius: '26px' }}>
            <h3 style={{ fontSize: '1.15rem', color: 'var(--navy, #0B1E4F)', fontWeight: 800, marginBottom: '20px' }}>
              Three-Tier Protection Guarantee
            </h3>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {protections.map((p, i) => (
                <div key={i} className="sk" style={{ display: 'flex', gap: '16px', alignItems: 'flex-start', padding: '16px', borderRadius: '20px' }}>
                  <IconTile icon={i === 0 ? HiOutlineLockClosed : i === 1 ? HiOutlineBuildingLibrary : HiOutlineShieldCheck} tone={i === 0 ? 'vi' : i === 1 ? 'inf' : 'ok'} />
                  <div>
                    <h4 style={{ fontSize: '0.95rem', fontWeight: 800, color: 'var(--navy, #0B1E4F)', margin: 0 }}>{p.title}</h4>
                    <p style={{ fontSize: '0.82rem', color: 'var(--ink-2, #4E5F85)', marginTop: '4px', marginBottom: 0, lineHeight: 1.5 }}>
                      {p.desc}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

        </div>

        {/* RIGHT COLUMN: INTEGRATED HELPDESK & POLICY ACCORDION */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Helpdesk Support Panel */}
          <div className="gl gl-static" style={{ padding: '24px', borderRadius: '26px' }}>
            <h3 style={{ fontSize: '1.08rem', color: 'var(--navy, #0B1E4F)', fontWeight: 800, marginBottom: '12px' }}>
              Need Help With a Booking?
            </h3>

            <p style={{ fontSize: '0.82rem', color: 'var(--ink-2, #4E5F85)', marginBottom: '18px', lineHeight: 1.5 }}>
              Our dedicated trust officers are available around the clock to support you with ongoing dispute resolutions or checking worker verification documents.
            </p>

            <a
              href="tel:18002477233"
              className="gl"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                padding: '14px',
                borderRadius: '20px',
                cursor: 'pointer',
                textDecoration: 'none',
              }}
            >
              <IconTile icon={HiOutlinePhone} tone="inf" />
              <div>
                <h4 style={{ fontSize: '0.85rem', fontWeight: 800, color: 'var(--navy, #0B1E4F)', margin: 0 }}>Safety Toll-Free Line</h4>
                <p style={{ fontSize: '0.74rem', color: 'var(--ink-2, #4E5F85)', marginTop: '2px', marginBottom: 0 }}>Click to call: 1800-247-SAFE</p>
              </div>
            </a>
          </div>

          <details className="ac gl gl-static" style={{ borderRadius: '22px' }}>
            <summary>
              <span>Read Full Platform Rules &amp; DPDP Policy</span>
              <span className="chev" aria-hidden="true">▾</span>
            </summary>
            <div className="ac-b">
              Review all worker hygiene rules, ₹199 visiting fee policy, and masked contact safeguards.{' '}
              <Link to="/policies" style={{ color: 'var(--primary, #1646D6)', fontWeight: 700 }}>Open Policies Charter →</Link>
            </div>
          </details>
        </div>

      </div>
    </div>
  );
};

export default TrustSafety;
