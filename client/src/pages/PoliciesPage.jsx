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
import { IconTile, SegmentedTabs } from '../components/ui';
import './Dashboard.css';

const SECTIONS = [
  { id: 'all', label: 'All Policies' },
  { id: 'junior', label: 'Junior 5-Job Rule' },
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
    <div style={{ minHeight: '100dvh', background: 'var(--bg, #E3EBFA)', padding: '24px 14px 56px' }}>
      <div style={{ maxWidth: '1040px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '18px' }}>
        {/* Header Bar */}
        <div className="gl gl-static" style={{ padding: '22px 24px', borderRadius: '26px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '14px' }}>
          <div style={{ minWidth: 0, flex: '1 1 320px' }}>
            <span className="pl inf" style={{ marginBottom: '10px' }}>
              <HiOutlineShieldCheck size={14} /> ServeCircle India Trust &amp; Compliance Charter
            </span>
            <h1 style={{ margin: 0, fontSize: 'clamp(1.35rem, 3vw, 1.9rem)', fontWeight: 900, color: 'var(--navy, #0B1E4F)' }}>
              Platform Rules, Hygiene, Safety &amp; Privacy Policy
            </h1>
            <p style={{ margin: '6px 0 0', fontSize: '0.88rem', color: 'var(--ink-2, #4E5F85)' }}>
              Clear, fair standards for Customers, Senior &amp; Junior Professionals, B2B Societies, and Accident Protection across India.
            </p>
          </div>
          <div className="sc-actions-wrap">
            <button type="button" className="sb gl sm sz-s" onClick={() => navigate(-1)}>
              <HiOutlineArrowLeft /> Back
            </button>
            <Link to={session?.user?.role ? `/${session.user.role}` : '/login'} className="pb sz-s">
              {session?.user?.role ? 'Go to Dashboard' : 'Back to Login'}
            </Link>
          </div>
        </div>

        {/* Category Tabs */}
        <div style={{ overflowX: 'auto', paddingBottom: '2px' }}>
          <SegmentedTabs tabs={SECTIONS} value={activeTab} onChange={setActiveTab} />
        </div>

        {/* 1. Junior 5-Job Mandatory Mentorship Rule */}
        {showSection('junior') && (
          <section className="gl gl-static" style={{ padding: '24px', borderRadius: '26px', borderLeft: '4px solid var(--primary, #1646D6)' }}>
            <h2 style={{ margin: '0 0 10px', fontSize: '1.15rem', fontWeight: 800, color: 'var(--navy, #0B1E4F)', display: 'flex', alignItems: 'center', gap: '10px' }}>
              <IconTile icon={HiOutlineUserGroup} tone="inf" /> Junior Worker 5-Job Mandatory Training Rule (With Senior)
            </h2>
            <p style={{ margin: '0 0 12px', fontSize: '0.88rem', color: 'var(--ink-2, #4E5F85)', lineHeight: 1.6 }}>
              Naye / Junior professionals ko independent solo jobs milne se pehle <strong>minimum 5 supervised jobs</strong> ek verified <strong>Senior Specialist</strong> (same service category) ke saath complete karni mandatory hain:
            </p>
            <ul style={{ margin: 0, paddingLeft: '20px', display: 'grid', gap: '8px', fontSize: '0.86rem', color: 'var(--navy, #0B1E4F)', lineHeight: 1.55 }}>
              <li><strong>Practical SOP &amp; Hygiene Learning:</strong> Junior on-site customer greeting, shoe-cover / clean uniform discipline, tool sanitization, aur safe repair steps Senior ki dekh-rekh me seekhta hai.</li>
              <li><strong>App &amp; OTP Workflow Mastery:</strong> Live GPS tracking, Start OTP verification, before/after service photo proofs, aur transparent quotation billing Senior ke saath practice hoti hai.</li>
              <li><strong>Customer Safety &amp; Etiquette:</strong> Ghar ya society me respectful bhasha, privacy respect, aur kaam ke baad safai ki aadat verify hoti hai.</li>
              <li><strong>Senior Pairing &amp; Graduation:</strong> Same service category ka Senior apni booking me Junior ko saath bula sakta hai; 5 successful supervised jobs aur clean feedback ke baad Junior solo dispatch ke liye eligible hota hai.</li>
            </ul>
          </section>
        )}

        {/* 2. Worker Code of Conduct & Hygiene */}
        {showSection('worker') && (
          <section className="gl gl-static" style={{ padding: '24px', borderRadius: '26px' }}>
            <h2 style={{ margin: '0 0 12px', fontSize: '1.15rem', fontWeight: 800, color: 'var(--navy, #0B1E4F)', display: 'flex', alignItems: 'center', gap: '10px' }}>
              <IconTile icon={HiOutlineSparkles} tone="ok" /> Worker Hygiene, Discipline &amp; Conduct Standards
            </h2>
            <div className="sc-responsive-2col">
              <div className="sk" style={{ padding: '16px', borderRadius: '20px' }}>
                <strong style={{ display: 'block', marginBottom: '8px', color: 'var(--navy, #0B1E4F)' }}>Personal &amp; Tool Hygiene</strong>
                <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '0.84rem', color: 'var(--ink-2, #4E5F85)', display: 'grid', gap: '6px' }}>
                  <li>Clean uniform, valid ServeCircle Digital QR ID Card, aur trimmed/clean appearance.</li>
                  <li>Sanitized tools, clean drop-cloth/mat, aur shoe covers (indoor/kitchen/bathroom jobs par compulsory).</li>
                  <li>Kaam khatam hone ke baad dust/debris saaf karke site hand-over karna mandatory hai.</li>
                </ul>
              </div>
              <div className="sk" style={{ padding: '16px', borderRadius: '20px' }}>
                <strong style={{ display: 'block', marginBottom: '8px', color: 'var(--navy, #0B1E4F)' }}>Behavior &amp; Fair Platform Rules</strong>
                <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '0.84rem', color: 'var(--ink-2, #4E5F85)', display: 'grid', gap: '6px' }}>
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
          <section className="gl gl-static" style={{ padding: '24px', borderRadius: '26px' }}>
            <h2 style={{ margin: '0 0 12px', fontSize: '1.15rem', fontWeight: 800, color: 'var(--navy, #0B1E4F)', display: 'flex', alignItems: 'center', gap: '10px' }}>
              <IconTile icon={HiOutlineCheckCircle} tone="inf" /> Customer Etiquette, OTP &amp; Visiting Fee Policy
            </h2>
            <ul style={{ margin: 0, paddingLeft: '20px', display: 'grid', gap: '8px', fontSize: '0.86rem', color: 'var(--navy, #0B1E4F)', lineHeight: 1.55 }}>
              <li><strong>Respect &amp; Safe Workspace:</strong> Workers ke saath dignified vyavahar rakhein aur kaam ki jagah (paani, light/power point, ladder access) safe aur accessible dein.</li>
              <li><strong>Start OTP Rule:</strong> Apna 4-digit Start OTP tabhi share karein jab verified worker aapke doorstep par pahunch jaye aur QR ID match ho.</li>
              <li><strong>₹199 Compulsory Visiting Fee:</strong> Agar worker doorstep par arrive ho chuka hai aur customer uske baad booking cancel karta hai ya diagnostic quotation reject karta hai, toh worker ke travel aur time ke liye ₹199 visiting fee lagu hoti hai (85% seedha worker ko milta hai).</li>
              <li><strong>No Off-Platform Cash Bypass:</strong> Warranty (7–15 days) aur ₹10,000 Damage Cover sirf in-app verified bookings aur approved quotations par valid rehte hain.</li>
            </ul>
          </section>
        )}

        {/* 4. Accident, Injury & Damage Protection */}
        {showSection('accident') && (
          <section className="gl gl-static" style={{ padding: '24px', borderRadius: '26px', borderLeft: '4px solid #D9382E' }}>
            <h2 style={{ margin: '0 0 12px', fontSize: '1.15rem', fontWeight: 800, color: 'var(--navy, #0B1E4F)', display: 'flex', alignItems: 'center', gap: '10px' }}>
              <IconTile icon={HiOutlineExclamationTriangle} tone="er" /> Accident, Injury &amp; Property Damage Protocol
            </h2>
            <div className="sc-responsive-2col">
              <div className="gl gl-static al er" style={{ padding: '16px', borderRadius: '20px', display: 'block' }}>
                <strong style={{ display: 'block', marginBottom: '8px', color: '#991B1B' }}>On-Site Accident / Medical Emergency</strong>
                <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '0.84rem', color: '#7F1D1D', display: 'grid', gap: '6px' }}>
                  <li>Electrical, AC, height/ladder, ya chemical work se pehle MCB off karna, insulated gloves, safety belt aur mask (PPE) compulsory hain.</li>
                  <li>Kisi bhi chot ya medical emergency me turant <strong>112 / 108 Ambulance</strong> call karein aur app me <strong>SOS Alert</strong> trigger karein.</li>
                  <li>Har incident ko 24 ghante ke andar photos aur booking ID ke saath Admin Support par report karna zaroori hai.</li>
                </ul>
              </div>
              <div className="gl gl-static al wn" style={{ padding: '16px', borderRadius: '20px', display: 'block' }}>
                <strong style={{ display: 'block', marginBottom: '8px', color: '#92400E' }}>Customer Property &amp; HomeFixr Cover</strong>
                <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '0.84rem', color: '#78350F', display: 'grid', gap: '6px' }}>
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
          <section className="gl gl-static" style={{ padding: '24px', borderRadius: '26px' }}>
            <h2 style={{ margin: '0 0 12px', fontSize: '1.15rem', fontWeight: 800, color: 'var(--navy, #0B1E4F)', display: 'flex', alignItems: 'center', gap: '10px' }}>
              <IconTile icon={HiOutlineBuildingOffice2} tone="vi" /> B2B &amp; Housing Society Operations Policy
            </h2>
            <ul style={{ margin: 0, paddingLeft: '20px', display: 'grid', gap: '8px', fontSize: '0.86rem', color: 'var(--navy, #0B1E4F)', lineHeight: 1.55 }}>
              <li>Society Work Orders par verified Site Contact Person (POC) ka valid mobile number aur Gate/Lift access instructions dena zaroori hai.</li>
              <li>Security gate par worker ki ServeCircle Digital ID verify hogi; bulk teams ke liye Site Lead designated hota hai.</li>
              <li>B2B invoices 18% GST compliant hote hain aur AMC SLAs ke mutabik monthly/order-wise settle kiye jate hain.</li>
            </ul>
          </section>
        )}

        {/* 6. Privacy & Data Protection */}
        {showSection('privacy') && (
          <section className="gl gl-static" style={{ padding: '24px', borderRadius: '26px' }}>
            <h2 style={{ margin: '0 0 12px', fontSize: '1.15rem', fontWeight: 800, color: 'var(--navy, #0B1E4F)', display: 'flex', alignItems: 'center', gap: '10px' }}>
              <IconTile icon={HiOutlineLockClosed} tone="sl" /> Privacy &amp; Data Protection Policy (India DPDP Aligned)
            </h2>
            <ul style={{ margin: 0, paddingLeft: '20px', display: 'grid', gap: '8px', fontSize: '0.86rem', color: 'var(--navy, #0B1E4F)', lineHeight: 1.55 }}>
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
