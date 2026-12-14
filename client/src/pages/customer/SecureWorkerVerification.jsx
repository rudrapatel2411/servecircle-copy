import React, { useState, useEffect } from 'react';
import { useSearchParams, useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
 HiOutlineShieldCheck,
 HiOutlineCheckCircle,
 HiOutlineXCircle,
 HiOutlineStar,
 HiOutlineAcademicCap,
 HiOutlineBriefcase,
 HiOutlineLanguage,
 HiOutlineCalendarDays,
 HiOutlineArrowRight,
 HiOutlineExclamationTriangle,
 HiOutlineUserCircle,
} from 'react-icons/hi2';
import { AlertBanner, IconTile, SkeletonDetail, StatusPill } from '../../components/ui';
import '../Dashboard.css';
import './CustomerPages.css';

// UI-only Worker verification page

const SecureWorkerVerification = () => {
 const [searchParams] = useSearchParams();
 const params = useParams();
 const workerId = params.workerIdCode || searchParams.get('code') || searchParams.get('workerId') || 'SC-W-1001';
 const bookingId = searchParams.get('bookingId');
 const navigate = useNavigate();

 const [loading, setLoading] = useState(true);
 const [data, setData] = useState(null);
 const [error, setError] = useState('');

  useEffect(() => {
    setLoading(false);
    setError('');
    setData({
      isAuthorized: true,
      worker: {
        name: 'Verified Partner',
        workerIdCode: workerId,
        serviceCategory: 'Home Services',
        rating: 4.9,
        isVerified: true,
      },
    });
  }, [workerId, bookingId]);

  const handleContinueToOtp = () => {
    navigate('/customer/services');
  };

 if (loading) {
 return (
 <div className="page-content" style={{ maxWidth: '960px', margin: '0 auto' }}>
   <SkeletonDetail />
 </div>
 );
 }

 // CASE 1: WORKER IS SUSPENDED, DELETED, BLOCKED, EXPIRED, OR NOT AUTHORIZED
 if (error || (data && !data.isAuthorized)) {
 return (
 <div style={{ maxWidth: '520px', margin: '40px auto', padding: '0 16px' }}>
 <motion.div
 initial={{ opacity: 0, scale: 0.96 }}
 animate={{ opacity: 1, scale: 1 }}
 className="gl gl-static"
 style={{ borderRadius: '28px', padding: '32px 24px', textAlign: 'center', border: '1.5px solid rgba(217, 56, 46, 0.35)' }}
 >
 <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '16px' }}>
 <IconTile icon={HiOutlineXCircle} tone="er" size="lg" />
 </div>

 <h2 style={{ fontSize: '1.35rem', fontWeight: 900, color: '#991B1B', marginBottom: '12px' }}>
 Authorization Warning
 </h2>

 <div style={{ textAlign: 'left', marginBottom: '16px' }}>
 <AlertBanner
 tone="er"
 title="Worker Not Authorized"
 message="Worker is NOT currently authorized by ServeCircle."
 />
 </div>

 <p style={{ fontSize: '0.86rem', color: 'var(--ink-2, #4E5F85)', lineHeight: 1.6, marginBottom: '22px' }}>
 Do not allow this person entry. If anyone claiming to be a ServeCircle partner arrives with this ID, please contact emergency support immediately.
 </p>

 <button disabled className="pb rd" style={{ width: '100%' }}>
 Continue Disabled
 </button>
 </motion.div>
 </div>
 );
 }

 const profile = data?.profile || data?.worker;

 // CASE 2: NON-BOOKING QR SCAN (Random Person Scans Worker QR)
 if (data && !data.hasActiveBooking) {
 return (
 <div style={{ maxWidth: '460px', margin: '40px auto', padding: '0 16px' }}>
 <motion.div
 initial={{ opacity: 0, y: 15 }}
 animate={{ opacity: 1, y: 0 }}
 className="gl gl-static"
 style={{ borderRadius: '28px', padding: '32px 24px', textAlign: 'center' }}
 >
 <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '16px' }}>
 <IconTile icon={HiOutlineCheckCircle} tone="ok" size="lg" />
 </div>

 <StatusPill tone="ok" label="Verified by ServeCircle" />

 <h2 style={{ fontSize: '1.4rem', fontWeight: 900, color: 'var(--navy, #0B1E4F)', margin: '14px 0 4px' }}>
 {profile?.name}
 </h2>

 <div style={{ fontSize: '0.9rem', color: 'var(--primary, #1646D6)', fontWeight: 800, marginBottom: '20px' }}>
 Worker ID: {profile?.workerId || profile?.workerIdCode}
 </div>

 <div className="sk" style={{ borderRadius: '18px', padding: '16px', fontSize: '0.85rem', color: 'var(--ink-2, #4E5F85)', textAlign: 'left', marginBottom: '18px' }}>
 <div className="rw" style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '8px' }}>
 <span style={{ fontWeight: 700, color: 'var(--ink-2, #4E5F85)' }}>Service Domain:</span>
 <span style={{ fontWeight: 800, color: 'var(--navy, #0B1E4F)' }}>{profile?.currentStatus || profile?.serviceCategory || 'Verified Pro'}</span>
 </div>
 <div className="rw" style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '8px', borderBottom: 'none' }}>
 <span style={{ fontWeight: 700, color: 'var(--ink-2, #4E5F85)' }}>Verification Status:</span>
 <StatusPill tone="ok" label={profile?.verificationBadge || 'ServeCircle Verified'} />
 </div>
 </div>

 <AlertBanner
 tone="inf"
 message="Privacy Protection: Detailed worker profile and active job credentials are only visible to the customer linked to today's assigned booking."
 />

 <button onClick={handleContinueToOtp} className="pb" style={{ width: '100%', marginTop: '18px' }}>
 Continue to ServeCircle <HiOutlineArrowRight />
 </button>
 </motion.div>
 </div>
 );
 }

 // CASE 3: ACTIVE WORKER LINKED TO TODAY'S BOOKING (Full Verification Profile)
 return (
 <div style={{ maxWidth: '580px', margin: '30px auto', padding: '0 16px' }}>
 <motion.div
 initial={{ opacity: 0, y: 15 }}
 animate={{ opacity: 1, y: 0 }}
 className="gl gl-static"
 style={{ borderRadius: '28px', overflow: 'hidden' }}
 >
 {/* Verification Banner */}
 <div style={{
 background: 'linear-gradient(135deg, #0B1E4F 0%, #1646D6 100%)',
 color: '#FFFFFF', padding: '24px', textAlign: 'center', position: 'relative',
 }}>
 <div style={{
 display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'rgba(255, 255, 255, 0.2)',
 backdropFilter: 'blur(6px)', padding: '5px 14px', borderRadius: '9999px', fontSize: '0.78rem',
 fontWeight: 800, letterSpacing: '0.03em', marginBottom: '16px',
 }}>
 <HiOutlineShieldCheck style={{ fontSize: '1rem' }} /> Verified Live by ServeCircle
 </div>

 {/* Photo & Identity */}
 <div style={{ position: 'relative', width: '90px', height: '90px', margin: '0 auto 12px' }}>
 {profile?.photo ? (
 <img
 src={profile.photo}
 alt={profile?.name}
 style={{
 width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover',
 border: '4px solid white', boxShadow: '0 8px 16px rgba(0,0,0,0.18)',
 }}
 />
 ) : (
 <div style={{ width: '100%', height: '100%', borderRadius: '50%', background: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '2.4rem', fontWeight: 900, border: '3px solid white' }}>
 {profile?.name?.charAt(0) || 'P'}
 </div>
 )}
 </div>

 <h2 style={{ fontSize: '1.45rem', fontWeight: 900, margin: '0 0 4px', color: '#FFFFFF' }}>
 {profile?.name}
 </h2>
 <div style={{ fontSize: '0.88rem', opacity: 0.92, fontWeight: 700 }}>
 ID: {profile?.workerId || profile?.workerIdCode} · {profile?.role || profile?.serviceCategory}
 </div>
 </div>

 {/* Details Content */}
 <div style={{ padding: '24px' }}>
 {/* Key Metrics Grid */}
 <div className="sc-responsive-3col sc-responsive-2col--keep2" style={{ marginBottom: '20px', textAlign: 'center' }}>
 <div className="sk" style={{ padding: '12px 8px', borderRadius: '18px' }}>
 <span style={{ fontSize: '0.72rem', color: 'var(--ink-2, #4E5F85)', fontWeight: 700, display: 'block', marginBottom: '2px' }}>Rating</span>
 <span style={{ fontSize: '1.1rem', fontWeight: 900, color: '#9A5B13' }}>
 <HiOutlineStar style={{ verticalAlign: 'middle', marginRight: '3px' }} />
 {profile?.rating || '4.9'}
 </span>
 </div>
 <div className="sk" style={{ padding: '12px 8px', borderRadius: '18px' }}>
 <span style={{ fontSize: '0.72rem', color: 'var(--ink-2, #4E5F85)', fontWeight: 700, display: 'block', marginBottom: '2px' }}>Completed Jobs</span>
 <span style={{ fontSize: '1.1rem', fontWeight: 900, color: 'var(--navy, #0B1E4F)' }}>
 <HiOutlineBriefcase style={{ verticalAlign: 'middle', marginRight: '3px' }} />
 {profile?.completedJobs || '100'}+
 </span>
 </div>
 <div className="sk" style={{ padding: '12px 8px', borderRadius: '18px' }}>
 <span style={{ fontSize: '0.72rem', color: 'var(--ink-2, #4E5F85)', fontWeight: 700, display: 'block', marginBottom: '2px' }}>Experience</span>
 <span style={{ fontSize: '1.05rem', fontWeight: 900, color: '#1F6A4A' }}>
 {profile?.experience || '3+ yrs'}
 </span>
 </div>
 </div>

 {/* Details List */}
 <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginBottom: '24px' }}>
 <div>
 <span style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--ink-2, #4E5F85)', display: 'block', marginBottom: '6px' }}>
 Skills &amp; Specializations
 </span>
 <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
 {(profile?.skills || [profile?.serviceCategory || 'Verified Pro']).map((skill, idx) => (
 <span key={idx} className="chip gl sm" style={{ cursor: 'default' }}>
 {skill}
 </span>
 ))}
 </div>
 </div>

 {Array.isArray(profile?.certificates) && profile.certificates.length > 0 && (
 <div>
 <span style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--ink-2, #4E5F85)', display: 'block', marginBottom: '6px' }}>
 Verified Certificates
 </span>
 <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
 {profile.certificates.map((cert, idx) => (
 <div key={idx} style={{ fontSize: '0.82rem', color: 'var(--navy, #0B1E4F)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
 <HiOutlineAcademicCap style={{ color: '#1F6A4A', fontSize: '1rem' }} /> {cert}
 </div>
 ))}
 </div>
 </div>
 )}

 {Array.isArray(profile?.languages) && profile.languages.length > 0 && (
 <div>
 <span style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--ink-2, #4E5F85)', display: 'block', marginBottom: '6px' }}>
 Languages Spoken
 </span>
 <div style={{ fontSize: '0.82rem', color: 'var(--navy, #0B1E4F)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
 <HiOutlineLanguage style={{ color: 'var(--primary, #1646D6)', fontSize: '1rem' }} /> {profile.languages.join(', ')}
 </div>
 </div>
 )}

 {profile?.todaysBookingStatus && (
 <AlertBanner
 tone="ok"
 title="Today's Booking Linked"
 message={`${profile.todaysBookingStatus.service} (${profile.todaysBookingStatus.bookingId})`}
 />
 )}
 </div>

 {/* Action Button to Continue to OTP */}
 <button onClick={handleContinueToOtp} className="pb" style={{ width: '100%' }}>
 Press Continue to Proceed to OTP <HiOutlineArrowRight />
 </button>
 </div>
 </motion.div>
 </div>
 );
};

export default SecureWorkerVerification;
