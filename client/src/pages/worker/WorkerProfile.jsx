import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  HiOutlineCamera,
  HiOutlineCheckBadge,
  HiOutlineIdentification,
  HiOutlineLockClosed,
  HiOutlineUserCircle,
} from 'react-icons/hi2';
import { useWorkerAuth } from './useWorkerAuth';
import {
  fetchWorkerIdCard,
  fetchWorkerProfile,
  setWorkerSession,
  updateWorkerProfile,
  uploadWorkerProfilePhoto,
} from './workerApi';
import { getSession, saveSession } from '../../utils/authSession';
import WorkerIDCardModal from '../../components/WorkerIDCardModal';
import JuniorSelfMentorshipCard from '../../components/JuniorSelfMentorshipCard';
import { SkeletonDetail } from '../../components/ui';
import '../Dashboard.css';
import './WorkerPages.css';

function compressImageToDataUrl(file, maxDim = 420) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.84));
      };
      img.onerror = () => reject(new Error('Could not read selected image file.'));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

const WorkerProfile = () => {
  const { token, refreshProfile } = useWorkerAuth();
  const [profile, setProfile] = useState(null);
  const [idCard, setIdCard] = useState(null);
  const [showIdCardModal, setShowIdCardModal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    city: '',
    address: '',
    bio: '',
    experienceBand: 'fresher',
    yearsOfExperience: 0,
  });

  const loadData = async () => {
    if (!token) return;
    setLoading(true);
    try {
      const [p, card] = await Promise.all([
        fetchWorkerProfile(token),
        fetchWorkerIdCard(token).catch(() => null),
      ]);
      setProfile(p);
      setIdCard(card);
      setForm({
        fullName: p.fullName || '',
        phone: p.phone || '',
        city: p.city || '',
        address: p.address || '',
        bio: p.bio || '',
        experienceBand: p.experienceBand || 'fresher',
        yearsOfExperience: p.yearsOfExperience || 0,
      });
    } catch (err) {
      setError(err.message || 'Could not load profile');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [token]);

  const handlePhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoBusy(true);
    setError('');
    setSuccess('');
    try {
      const dataUrl = await compressImageToDataUrl(file, 420);
      const res = await uploadWorkerProfilePhoto(token, dataUrl);
      setProfile((prev) => (prev ? { ...prev, avatarUrl: res.avatarUrl } : prev));
      const sess = getSession();
      if (sess?.user) {
        const updatedSess = { ...sess, user: { ...sess.user, avatarUrl: res.avatarUrl } };
        saveSession(updatedSess);
        setWorkerSession(updatedSess);
      }
      const updatedCard = await fetchWorkerIdCard(token).catch(() => null);
      if (updatedCard) setIdCard(updatedCard);
      await refreshProfile().catch(() => {});
      setSuccess('Profile photo saved! It is now active on your Official ServeCircle ID Card and profile.');
    } catch (err) {
      setError(err.message || 'Could not upload profile photo');
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const updated = await updateWorkerProfile(token, {
        ...form,
        yearsOfExperience: Number(form.yearsOfExperience) || 0,
      });
      setProfile((prev) => ({ ...prev, ...updated }));
      await refreshProfile().catch(() => {});
      setSuccess('Profile updated successfully.');
    } catch (err) {
      setError(err.message || 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="page-content">
        <SkeletonDetail />
      </div>
    );
  }

  return (
    <div className="page-content">
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 className="page-title">Worker Profile &amp; ID Card</h1>
          <p className="page-subtitle">Worker Code: <strong>{profile?.workerCode}</strong></p>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {idCard?.eligible && idCard?.encryptedQrPayload && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setShowIdCardModal(true)}
            >
              <HiOutlineIdentification size={16} /> View Official ID Card
            </button>
          )}
          <Link to="/worker" className="btn btn-outline btn-sm">← Dashboard</Link>
        </div>
      </div>

      {error && <div style={{ background: '#fef2f2', color: '#b91c1c', padding: '10px 14px', borderRadius: '10px', marginBottom: '16px' }}>{error}</div>}
      {success && <div style={{ background: '#f0fdf4', color: '#166534', padding: '10px 14px', borderRadius: '10px', marginBottom: '16px' }}>{success}</div>}

      {/* Mandatory Photo Prompt After Passing Test */}
      {idCard?.requiresPhoto && (
        <div style={{ background: '#fffbeb', border: '1.5px solid #fde68a', color: '#92400e', padding: '14px 16px', borderRadius: '14px', marginBottom: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <div style={{ fontSize: '0.86rem', fontWeight: 600 }}>
            <strong>Test Passed!</strong> Upload your real profile photo below to activate your Official ServeCircle Encrypted ID Card.
          </div>
          <label htmlFor="worker-photo-upload" className="btn btn-primary btn-sm" style={{ cursor: 'pointer' }}>
            <HiOutlineCamera size={16} /> {photoBusy ? 'Uploading...' : 'Upload Photo Now'}
          </label>
        </div>
      )}

      <div className="card" style={{ padding: '22px', maxWidth: '720px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '14px', marginBottom: '20px', paddingBottom: '16px', borderBottom: '1px solid #e2e8f0' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            {profile?.avatarUrl ? (
              <img
                src={profile.avatarUrl}
                alt={profile.fullName}
                style={{ width: '64px', height: '64px', borderRadius: '16px', objectFit: 'cover', border: '2px solid #1E40AF', flexShrink: 0 }}
              />
            ) : (
              <HiOutlineUserCircle size={56} style={{ color: '#1E40AF', flexShrink: 0 }} />
            )}
            <div>
              <div style={{ fontWeight: 800, fontSize: '1.05rem' }}>{profile?.fullName}</div>
              <div style={{ fontSize: '0.82rem', color: '#64748b' }}>
                {profile?.email} ·{' '}
                {profile?.isApprovedWorker ? (
                  <span style={{ color: '#16a34a', fontWeight: 700 }}>
                    <HiOutlineCheckBadge style={{ verticalAlign: 'middle' }} /> Verified Worker
                  </span>
                ) : (
                  <span>Onboarding Applicant</span>
                )}
              </div>
              {idCard?.eligible && idCard?.encryptedQrPayload && (
                <div style={{ fontSize: '0.74rem', color: '#1d4ed8', fontWeight: 700, marginTop: '3px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <HiOutlineLockClosed size={12} /> Encrypted ServeCircle ID Card Active
                </div>
              )}
            </div>
          </div>

          <div>
            <label
              htmlFor="worker-photo-upload"
              className="btn btn-outline btn-sm"
              style={{ cursor: photoBusy ? 'wait' : 'pointer' }}
            >
              <HiOutlineCamera size={16} /> {photoBusy ? 'Saving Photo...' : profile?.avatarUrl ? 'Change Photo' : 'Add Profile Photo'}
            </label>
            <input
              id="worker-photo-upload"
              type="file"
              accept="image/*"
              capture="user"
              onChange={handlePhotoUpload}
              disabled={photoBusy}
              style={{ display: 'none' }}
            />
          </div>
        </div>

        <form onSubmit={handleSave} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(240px, 100%), 1fr))', gap: '14px' }}>
          <div>
            <label className="form-label">Full Name</label>
            <input className="form-input" required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
          </div>
          <div>
            <label className="form-label">Mobile Number</label>
            <input className="form-input" required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </div>
          <div>
            <label className="form-label">City</label>
            <input className="form-input" required value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
          </div>
          <div>
            <label className="form-label">Address</label>
            <input className="form-input" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </div>
          <div>
            <label className="form-label">Experience Band</label>
            <select className="form-input" value={form.experienceBand} onChange={(e) => setForm({ ...form, experienceBand: e.target.value })}>
              <option value="fresher">Fresher</option>
              <option value="1_2_years">1–2 Years</option>
              <option value="3_5_years">3–5 Years</option>
              <option value="5_plus">5+ Years</option>
            </select>
          </div>
          <div>
            <label className="form-label">Years of Experience</label>
            <input type="number" min={0} max={50} className="form-input" value={form.yearsOfExperience} onChange={(e) => setForm({ ...form, yearsOfExperience: e.target.value })} />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label className="form-label">Professional Bio</label>
            <textarea className="form-input" rows={3} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} placeholder="Describe your practical skills and tools..." />
          </div>
          <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
            <Link to="/policies" className="btn btn-outline btn-sm">
              Rules, Hygiene &amp; 20-Job Policy →
            </Link>
            <button type="submit" disabled={saving} className="btn btn-primary">
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </form>
      </div>

      {profile?.juniorMentorship && (
        <div style={{ marginTop: '20px', maxWidth: '860px' }}>
          <JuniorSelfMentorshipCard mentorship={profile.juniorMentorship} />
        </div>
      )}

      {showIdCardModal && idCard && (
        <WorkerIDCardModal idCard={idCard} onClose={() => setShowIdCardModal(false)} />
      )}
    </div>
  );
};

export default WorkerProfile;
