import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  HiOutlineShieldCheck,
  HiOutlineUserGroup,
  HiOutlineSparkles,
  HiOutlineExclamationTriangle,
  HiOutlineLockClosed,
  HiOutlineBuildingOffice2,
  HiOutlineArrowLeft,
  HiOutlineCheckCircle,
} from 'react-icons/hi2';
import { getSession } from '../utils/authSession';
import './Dashboard.css';

const SECTIONS = [
  { id: 'all', label: 'All Policies' },
  { id: 'junior', label: 'Junior 20-Job Rule' },
  { id: 'worker', label: 'Worker & Hygiene' },
  { id: 'customer', label: 'Customer Rules' },
  { id: 'accident', label: 'Accident & Safety' },
  { id: 'b2b', label: 'B2B / Society' },
  { id: 'privacy', label: 'Privacy Policy' },
];

const PoliciesPage = () => {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('all');
  const session = getSession();
  const showSection = (id) => activeTab === 'all' || activeTab === id;

  return (
    <div style={{ minHeight: '100dvh', background: 'linear-gradient(180deg, #eff4fb 0%, #f8fafc 100%)', padding: '20px 14px 48px' }}>
      <div style={{ maxWidth: '1040px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '18px' }}>
        {/* Header Bar */}
        <div className="glass" style={{ padding: '20px 22px', borderRadius: '22px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <span className="pill" style={{ background: '#eff6ff', color: '#1d4ed8', marginBottom: '8px' }}>
              <HiOutlineShieldCheck /> ServeCircle India Trust & Compliance Charter
            </span>
            <h1 style={{ margin: 0, fontSize: 'clamp(1.35rem, 3vw, 1.9rem)', fontWeight: 800, color: '#0f172a' }}>
              Platform Rules, Hygiene, Safety &amp; Privacy Policy
            </h1>
            <p style={{ margin: '6px 0 0', fontSize: '0.88rem', color: '#475569' }}>
              Clear, fair standards for Customers, Senior &amp; Junior Professionals, B2B Societies, and Accident Protection across India.
            </p>
          </div>
          <div className="sc-actions-wrap">
            <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate(-1)}>
              <HiOutlineArrowLeft /> Back
            </button>
            <Link to={session?.user?.role ? `/${session.user.role}` : '/login'} className="btn btn-primary btn-sm">
              {session?.user?.role ? 'Go to Dashboard' : 'Back to Login'}
            </Link>
          </div>
        </div>

        {/* Category Tabs */}
        <div className="tabs-bar" style={{ overflowX: 'auto', display: 'flex', gap: '6px', flexWrap: 'nowrap' }}>
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`tab-btn ${activeTab === s.id ? 'active' : ''}`}
              style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
              onClick={() => setActiveTab(s.id)}
            >
              {s.label}
            </button>
          ))}
        </div>

        {/* 1. Junior 20-Job Mandatory Mentorship Rule */}
        {showSection('junior') && (
          <section className="glass" style={{ padding: '22px', borderRadius: '22px', borderLeft: '4px solid #2563eb' }}>
            <h2 style={{ margin: '0 0 10px', fontSize: '1.15rem', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <HiOutlineUserGroup style={{ color: '#2563eb' }} /> Junior Worker 20-Job Mandatory Training Rule (With Senior)
            </h2>
            <p style={{ margin: '0 0 12px', fontSize: '0.88rem', color: '#334155', lineHeight: 1.6 }}>
              Naye / Junior professionals ko Senior Specialist banne se pehle <strong>minimum 20 supervised services</strong> verified <strong>Senior Specialists</strong> (same service category) ke saath complete karni aur har service ke baad Senior review pass karna mandatory hai:
            </p>
            <ul style={{ margin: 0, paddingLeft: '20px', display: 'grid', gap: '8px', fontSize: '0.86rem', color: '#334155', lineHeight: 1.55 }}>
              <li><strong>Practical SOP &amp; Hygiene Learning:</strong> Junior on-site customer greeting, shoe-cover / clean uniform discipline, tool sanitization, aur safe repair steps Senior ki dekh-rekh me seekhta hai.</li>
              <li><strong>App &amp; OTP Workflow Mastery:</strong> Live GPS tracking, Start OTP verification, before/after service photo proofs, aur transparent quotation billing Senior ke saath practice hoti hai.</li>
              <li><strong>Customer Safety &amp; Etiquette:</strong> Ghar ya society me respectful bhasha, privacy respect, aur kaam ke baad safai ki aadat verify hoti hai.</li>
              <li><strong>Compulsory Senior Review &amp; 20-Job Promotion Gate:</strong> Same service category ka Senior apni booking me On-Duty Free Junior ko saath bula sakta hai aur uski poori history dekh sakta hai. Har service ke baad Senior review mandatory hai; 20 completed supervised jobs aur final approval ke baad Junior Senior level par promote hota hai (ya Senior Hold (+5 jobs) de sakta hai).</li>
            </ul>
          </section>
        )}

        {/* 2. Worker Code of Conduct & Hygiene */}
        {showSection('worker') && (
          <section className="glass" style={{ padding: '22px', borderRadius: '22px' }}>
            <h2 style={{ margin: '0 0 10px', fontSize: '1.15rem', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <HiOutlineSparkles style={{ color: '#059669' }} /> Worker Hygiene, Discipline &amp; Conduct Standards
            </h2>
            <div className="sc-responsive-2col">
              <div style={{ background: 'rgba(255,255,255,0.75)', padding: '14px', borderRadius: '14px', border: '1px solid #e2e8f0' }}>
                <strong style={{ display: 'block', marginBottom: '6px', color: '#0f172a' }}>Personal &amp; Tool Hygiene</strong>
                <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '0.84rem', color: '#475569', display: 'grid', gap: '5px' }}>
                  <li>Clean uniform, valid ServeCircle Digital QR ID Card, aur trimmed/clean appearance.</li>
                  <li>Sanitized tools, clean drop-cloth/mat, aur shoe covers (indoor/kitchen/bathroom jobs par compulsory).</li>
                  <li>Kaam khatam hone ke baad dust/debris saaf karke site hand-over karna mandatory hai.</li>
                </ul>
              </div>
              <div style={{ background: 'rgba(255,255,255,0.75)', padding: '14px', borderRadius: '14px', border: '1px solid #e2e8f0' }}>
                <strong style={{ display: 'block', marginBottom: '6px', color: '#0f172a' }}>Behavior &amp; Fair Platform Rules</strong>
                <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '0.84rem', color: '#475569', display: 'grid', gap: '5px' }}>
                  <li>Customer ya family members se hamesha polite aur respectful vyavahar (zero tobacco/alcohol/misconduct tolerance).</li>
                  <li>Arrival ke baad bina OTP ya genuine reason ke job cancel karne par strike penalty aur temporary cooldown lagta hai.</li>
                  <li>Extra kaam ya spare parts ke liye pehle app me clear quotation approve karwana zaroori hai.</li>
                </ul>
              </div>
            </div>
          </section>
        )}

        {/* 3. Customer Rules & Fair Pricing */}
        {showSection('customer') && (
          <section className="glass" style={{ padding: '22px', borderRadius: '22px' }}>
            <h2 style={{ margin: '0 0 10px', fontSize: '1.15rem', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <HiOutlineCheckCircle style={{ color: '#2563eb' }} /> Customer Etiquette, OTP &amp; Visiting Fee Policy
            </h2>
            <ul style={{ margin: 0, paddingLeft: '20px', display: 'grid', gap: '8px', fontSize: '0.86rem', color: '#334155', lineHeight: 1.55 }}>
              <li><strong>Respect &amp; Safe Workspace:</strong> Workers ke saath dignified vyavahar rakhein aur kaam ki jagah (paani, light/power point, ladder access) safe aur accessible dein.</li>
              <li><strong>Start OTP Rule:</strong> Apna 4-digit Start OTP tabhi share karein jab verified worker aapke doorstep par pahunch jaye aur QR ID match ho.</li>
              <li><strong>₹199 Compulsory Visiting Fee:</strong> Agar worker doorstep par arrive ho chuka hai aur customer uske baad booking cancel karta hai ya diagnostic quotation reject karta hai, toh worker ke travel aur time ke liye ₹199 visiting fee lagu hoti hai (85% seedha worker ko milta hai).</li>
              <li><strong>No Off-Platform Cash Bypass:</strong> Warranty (7–15 days) aur ₹10,000 Damage Cover sirf in-app verified bookings aur approved quotations par valid rehte hain.</li>
            </ul>
          </section>
        )}

        {/* 4. Accident, Injury & Damage Protection */}
        {showSection('accident') && (
          <section className="glass" style={{ padding: '22px', borderRadius: '22px', borderLeft: '4px solid #dc2626' }}>
            <h2 style={{ margin: '0 0 10px', fontSize: '1.15rem', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <HiOutlineExclamationTriangle style={{ color: '#dc2626' }} /> Accident, Injury &amp; Property Damage Protocol
            </h2>
            <div className="sc-responsive-2col">
              <div style={{ background: '#fef2f2', padding: '14px', borderRadius: '14px', border: '1px solid #fecaca' }}>
                <strong style={{ display: 'block', marginBottom: '6px', color: '#991b1b' }}>On-Site Accident / Medical Emergency</strong>
                <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '0.84rem', color: '#7f1d1d', display: 'grid', gap: '5px' }}>
                  <li>Electrical, AC, height/ladder, ya chemical work se pehle MCB off karna, insulated gloves, safety belt aur mask (PPE) compulsory hain.</li>
                  <li>Kisi bhi chot ya medical emergency me turant <strong>112 / 108 Ambulance</strong> call karein aur app me <strong>SOS Alert</strong> trigger karein.</li>
                  <li>Har incident ko 24 ghante ke andar photos aur booking ID ke saath Admin Support par report karna zaroori hai.</li>
                </ul>
              </div>
              <div style={{ background: '#fffbeb', padding: '14px', borderRadius: '14px', border: '1px solid #fde68a' }}>
                <strong style={{ display: 'block', marginBottom: '6px', color: '#92400e' }}>Customer Property &amp; HomeFixr Cover</strong>
                <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '0.84rem', color: '#78350f', display: 'grid', gap: '5px' }}>
                  <li>Verified in-app completed jobs par <strong>₹10,000 tak ka HomeFixr Damage Cover</strong> aur Free Rework Warranty milti hai.</li>
                  <li>Before &amp; After photos audit ke liye mandatory hain taaki kisi bhi damage claim ka fair settlement ho sake.</li>
                  <li>Intentional negligence ya safety bypass karne par worker review/suspension ke dayre me aata hai.</li>
                </ul>
              </div>
            </div>
          </section>
        )}

        {/* 5. B2B & Housing Society Rules */}
        {showSection('b2b') && (
          <section className="glass" style={{ padding: '22px', borderRadius: '22px' }}>
            <h2 style={{ margin: '0 0 10px', fontSize: '1.15rem', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <HiOutlineBuildingOffice2 style={{ color: '#4f46e5' }} /> B2B &amp; Housing Society Operations Policy
            </h2>
            <ul style={{ margin: 0, paddingLeft: '20px', display: 'grid', gap: '8px', fontSize: '0.86rem', color: '#334155', lineHeight: 1.55 }}>
              <li>Society Work Orders par verified Site Contact Person (POC) ka valid mobile number aur Gate/Lift access instructions dena zaroori hai.</li>
              <li>Security gate par worker ki ServeCircle Digital ID verify hogi; bulk teams ke liye Site Lead designated hota hai.</li>
              <li>B2B invoices 18% GST compliant hote hain aur AMC SLAs ke mutabik monthly/order-wise settle kiye jate hain.</li>
            </ul>
          </section>
        )}

        {/* 6. Privacy & Data Protection */}
        {showSection('privacy') && (
          <section className="glass" style={{ padding: '22px', borderRadius: '22px' }}>
            <h2 style={{ margin: '0 0 10px', fontSize: '1.15rem', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <HiOutlineLockClosed style={{ color: '#0f172a' }} /> Privacy &amp; Data Protection Policy (India DPDP Aligned)
            </h2>
            <ul style={{ margin: 0, paddingLeft: '20px', display: 'grid', gap: '8px', fontSize: '0.86rem', color: '#334155', lineHeight: 1.55 }}>
              <li><strong>Address &amp; Phone Masking:</strong> Booking accept/confirm hone se pehle customer ka exact ghar ka pata aur personal mobile number workers se masked rehta hai.</li>
              <li><strong>Active-Only GPS Location:</strong> Worker ki live location sirf tab track hoti hai jab worker Online duty par ho ya active booking execute kar raha ho — offline hone par tracking band ho jati hai.</li>
              <li><strong>Encrypted Verification &amp; Zero Data Sale:</strong> Passwords, OTPs aur QR tokens encrypted store hote hain; aapka personal data kisi third-party advertiser ko nahi becha jata.</li>
              <li><strong>Grievance &amp; Data Deletion:</strong> Kisi bhi privacy request ya account deletion ke liye in-app Support / Admin Grievance Desk se sampark karein.</li>
            </ul>
          </section>
        )}
      </div>
    </div>
  );
};

export default PoliciesPage;
