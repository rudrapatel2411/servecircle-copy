import { useEffect, useMemo, useState } from 'react';
import {
  HiOutlineArrowPath,
  HiOutlineBuildingOffice2,
  HiOutlineCheckCircle,
  HiOutlineEnvelope,
  HiOutlineEye,
  HiOutlineEyeSlash,
  HiOutlineKey,
  HiOutlineMapPin,
  HiOutlinePencilSquare,
  HiOutlinePhone,
  HiOutlinePlusCircle,
  HiOutlineTrash,
  HiOutlineUsers,
} from 'react-icons/hi2';
import { requestApi } from '../../utils/authSession';
import { SkeletonTable } from '../../components/ui';
import '../Dashboard.css';
import './AdminPages.css';

const emptyManagerForm = () => ({
  fullName: '',
  email: '',
  phone: '',
  password: '',
  city: 'Ahmedabad',
  customCity: '',
  managedCentreId: '',
  address: '',
  accountStatus: 'ACTIVE',
});

const emptyCentreForm = () => ({
  name: '',
  city: 'Ahmedabad',
  address: '',
  dailyCapacity: '30',
});

const AdminManagers = () => {
  const [managers, setManagers] = useState([]);
  const [centres, setCentres] = useState([]);
  const [cities, setCities] = useState(['Ahmedabad', 'Surat', 'Vadodara', 'Mumbai', 'Rajkot']);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyManagerForm);
  const [showPassword, setShowPassword] = useState(false);

  const [showCentreForm, setShowCentreForm] = useState(false);
  const [centreForm, setCentreForm] = useState(emptyCentreForm);

  const [cityFilter, setCityFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const updateField = (key, val) => setForm((prev) => ({ ...prev, [key]: val }));

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await requestApi('/api/admin/managers');
      setManagers(res.managers || []);
      setCentres(res.centres || []);
      if (Array.isArray(res.cities) && res.cities.length > 0) {
        setCities(res.cities);
      }
    } catch (err) {
      setError(err.message || 'Unable to load City Managers.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const resolvedFormCity = form.city === '__CUSTOM__' ? form.customCity.trim() : form.city;

  const cityMatchingCentres = useMemo(() => {
    if (!resolvedFormCity) return centres;
    return centres.filter((c) => c.city.toLowerCase() === resolvedFormCity.toLowerCase());
  }, [centres, resolvedFormCity]);

  const filteredManagers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return managers.filter((m) => {
      if (cityFilter !== 'ALL' && (m.city || '').toLowerCase() !== cityFilter.toLowerCase()) {
        return false;
      }
      if (!q) return true;
      return (
        (m.fullName || '').toLowerCase().includes(q) ||
        (m.email || '').toLowerCase().includes(q) ||
        (m.phone || '').toLowerCase().includes(q) ||
        (m.city || '').toLowerCase().includes(q) ||
        (m.managedCentre?.name || '').toLowerCase().includes(q)
      );
    });
  }, [managers, cityFilter, searchQuery]);

  const openCreateForm = () => {
    setEditingId(null);
    setForm({
      ...emptyManagerForm(),
      city: cities[0] || 'Ahmedabad',
    });
    setShowCentreForm(false);
    setShowForm(true);
    setError('');
    setSuccess('');
  };

  const openEditForm = (mgr) => {
    const inCitiesList = cities.some((c) => c.toLowerCase() === (mgr.city || '').toLowerCase());
    setEditingId(mgr.id);
    setForm({
      fullName: mgr.fullName || '',
      email: mgr.email || '',
      phone: mgr.phone || '',
      password: '',
      city: inCitiesList ? mgr.city : '__CUSTOM__',
      customCity: inCitiesList ? '' : mgr.city || '',
      managedCentreId: mgr.managedCentreId || '',
      address: mgr.address || '',
      accountStatus: mgr.accountStatus || 'ACTIVE',
    });
    setShowCentreForm(false);
    setShowForm(true);
    setError('');
    setSuccess('');
  };

  const handleCitySelectionChange = (nextCity) => {
    setForm((prev) => ({
      ...prev,
      city: nextCity,
      managedCentreId: '',
    }));
  };

  const handleSubmitManager = async (e) => {
    e.preventDefault();
    const finalCity = resolvedFormCity;
    if (!finalCity || finalCity.length < 2) {
      setError('Please select or enter a valid City for this Manager.');
      return;
    }
    if (!editingId && (!form.password || form.password.length < 8)) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    setSubmitting(true);
    setError('');
    setSuccess('');
    try {
      if (editingId) {
        const payload = {
          fullName: form.fullName.trim(),
          phone: form.phone.trim(),
          city: finalCity,
          managedCentreId: form.managedCentreId ? form.managedCentreId : null,
          address: form.address.trim() || null,
          accountStatus: form.accountStatus,
          ...(form.password.trim() ? { password: form.password.trim() } : {}),
        };
        await requestApi(`/api/admin/managers/${encodeURIComponent(editingId)}`, {
          method: 'PATCH',
          body: payload,
        });
        setSuccess(`Updated Manager "${form.fullName}" (${finalCity}).`);
      } else {
        const payload = {
          fullName: form.fullName.trim(),
          email: form.email.trim().toLowerCase(),
          phone: form.phone.trim(),
          password: form.password,
          city: finalCity,
          managedCentreId: form.managedCentreId ? form.managedCentreId : null,
          ...(form.address.trim() ? { address: form.address.trim() } : {}),
        };
        await requestApi('/api/admin/managers', {
          method: 'POST',
          body: payload,
        });
        setSuccess(
          `Manager "${form.fullName}" created for ${finalCity}! They can now sign in from the Login page -> Manager tab.`
        );
      }
      setShowForm(false);
      setEditingId(null);
      await loadData();
    } catch (err) {
      setError(err.message || 'Could not save Manager.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (mgr) => {
    const nextStatus = mgr.accountStatus === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    setError('');
    setSuccess('');
    try {
      await requestApi(`/api/admin/managers/${encodeURIComponent(mgr.id)}`, {
        method: 'PATCH',
        body: { accountStatus: nextStatus },
      });
      setSuccess(`${mgr.fullName} is now ${nextStatus}.`);
      await loadData();
    } catch (err) {
      setError(err.message || 'Status update failed.');
    }
  };

  const handleDeleteManager = async (mgr) => {
    if (!window.confirm(`Remove City Manager "${mgr.fullName}" (${mgr.city})?`)) return;
    setError('');
    setSuccess('');
    try {
      await requestApi(`/api/admin/managers/${encodeURIComponent(mgr.id)}`, { method: 'DELETE' });
      setSuccess(`Removed Manager ${mgr.fullName}.`);
      await loadData();
    } catch (err) {
      setError(err.message || 'Delete failed.');
    }
  };

  const handleCreateCentre = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setSuccess('');
    try {
      const res = await requestApi('/api/admin/centres', {
        method: 'POST',
        body: {
          name: centreForm.name.trim(),
          city: centreForm.city.trim(),
          address: centreForm.address.trim(),
          dailyCapacity: Number(centreForm.dailyCapacity) || 30,
        },
      });
      setSuccess(`Hub "${res.centre.name}" (${res.centre.city}) is ready for assignment.`);
      setShowCentreForm(false);
      setCentreForm(emptyCentreForm());
      await loadData();
    } catch (err) {
      setError(err.message || 'Could not create centre hub.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="page-content">
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 className="page-title">City &amp; Hub Managers</h1>
          <p className="page-subtitle">
            Create regional managers, assign or change their city &amp; assessment centre, and manage login access ({managers.length} total).
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-outline btn-sm" onClick={loadData} disabled={loading}>
            <HiOutlineArrowPath /> Refresh
          </button>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => {
              setShowCentreForm((v) => !v);
              setShowForm(false);
              setError('');
            }}
          >
            <HiOutlineBuildingOffice2 /> + New City Hub
          </button>
          <button type="button" className="btn btn-primary" onClick={openCreateForm}>
            <HiOutlinePlusCircle /> Create Manager
          </button>
        </div>
      </div>

      {error && (
        <div style={{ padding: '12px 16px', borderRadius: '10px', background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', marginBottom: '16px', fontSize: '0.86rem' }}>
          {error}
        </div>
      )}
      {success && (
        <div style={{ padding: '12px 16px', borderRadius: '10px', background: '#f0fdf4', border: '1px solid #bbf7d0', color: '#166534', marginBottom: '16px', fontSize: '0.86rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <HiOutlineCheckCircle /> <span>{success}</span>
        </div>
      )}

      {showCentreForm && (
        <form onSubmit={handleCreateCentre} className="admin-form-card" style={{ marginBottom: '20px' }}>
          <h3>Add New City Hub / Assessment Centre</h3>
          <div className="form-grid">
            <div className="input-group">
              <label>Hub / Centre Name *</label>
              <input
                className="input-field"
                required
                placeholder="e.g. ServeCircle Rajkot Hub"
                value={centreForm.name}
                onChange={(e) => setCentreForm((p) => ({ ...p, name: e.target.value }))}
              />
            </div>
            <div className="input-group">
              <label>City *</label>
              <input
                className="input-field"
                required
                placeholder="e.g. Rajkot"
                value={centreForm.city}
                onChange={(e) => setCentreForm((p) => ({ ...p, city: e.target.value }))}
              />
            </div>
            <div className="input-group">
              <label>Hub Address *</label>
              <input
                className="input-field"
                required
                placeholder="Full street & landmark address"
                value={centreForm.address}
                onChange={(e) => setCentreForm((p) => ({ ...p, address: e.target.value }))}
              />
            </div>
            <div className="input-group">
              <label>Daily Trainee Capacity</label>
              <input
                type="number"
                min={5}
                max={500}
                className="input-field"
                value={centreForm.dailyCapacity}
                onChange={(e) => setCentreForm((p) => ({ ...p, dailyCapacity: e.target.value }))}
              />
            </div>
          </div>
          <div className="form-actions">
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Saving...' : 'Create Hub'}
            </button>
            <button type="button" className="btn btn-outline" onClick={() => setShowCentreForm(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {showForm && (
        <form onSubmit={handleSubmitManager} className="admin-form-card" style={{ marginBottom: '20px' }}>
          <h3>{editingId ? 'Edit City Manager & Reassign City' : 'Create New City / Hub Manager'}</h3>
          <div className="form-grid">
            <div className="input-group">
              <label>Full Name *</label>
              <input
                className="input-field"
                required
                placeholder="e.g. Siddharth Joshi"
                value={form.fullName}
                onChange={(e) => updateField('fullName', e.target.value)}
              />
            </div>

            <div className="input-group">
              <label>Login Email *</label>
              <input
                type="email"
                className="input-field"
                required
                disabled={Boolean(editingId)}
                placeholder="manager.rajkot@gmail.com"
                value={form.email}
                onChange={(e) => updateField('email', e.target.value)}
              />
            </div>

            <div className="input-group">
              <label>Mobile Number *</label>
              <input
                className="input-field"
                required
                placeholder="9876543210"
                value={form.phone}
                onChange={(e) => updateField('phone', e.target.value)}
              />
            </div>

            <div className="input-group">
              <label>{editingId ? 'Reset Password (optional)' : 'Initial Password * (min 8 chars)'}</label>
              <div style={{ display: 'flex', gap: '6px' }}>
                <input
                  type={showPassword ? 'text' : 'password'}
                  className="input-field"
                  required={!editingId}
                  minLength={editingId ? undefined : 8}
                  placeholder={editingId ? 'Leave blank to keep current password' : 'Manager@123'}
                  value={form.password}
                  onChange={(e) => updateField('password', e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => setShowPassword((v) => !v)}
                  title={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <HiOutlineEyeSlash /> : <HiOutlineEye />}
                </button>
                {!editingId && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      updateField('password', 'Manager@123');
                      setShowPassword(true);
                    }}
                    title="Fill Manager@123"
                  >
                    <HiOutlineKey /> Default
                  </button>
                )}
              </div>
            </div>

            <div className="input-group">
              <label>Assigned City *</label>
              <select
                className="input-field"
                value={form.city}
                onChange={(e) => handleCitySelectionChange(e.target.value)}
              >
                {cities.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
                <option value="__CUSTOM__">+ Enter Custom City...</option>
              </select>
            </div>

            {form.city === '__CUSTOM__' && (
              <div className="input-group">
                <label>Custom City Name *</label>
                <input
                  className="input-field"
                  required
                  placeholder="Enter new city name"
                  value={form.customCity}
                  onChange={(e) => updateField('customCity', e.target.value)}
                />
              </div>
            )}

            <div className="input-group">
              <label>Assigned Hub / Centre Scope</label>
              <select
                className="input-field"
                value={form.managedCentreId}
                onChange={(e) => updateField('managedCentreId', e.target.value)}
              >
                <option value="">Full City Scope (All Hubs &amp; Ops in {resolvedFormCity || 'City'})</option>
                {cityMatchingCentres.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.city})
                  </option>
                ))}
              </select>
            </div>

            <div className="input-group">
              <label>Office / Hub Address (optional)</label>
              <input
                className="input-field"
                placeholder="City hub office address"
                value={form.address}
                onChange={(e) => updateField('address', e.target.value)}
              />
            </div>

            {editingId && (
              <div className="input-group">
                <label>Account Status</label>
                <select
                  className="input-field"
                  value={form.accountStatus}
                  onChange={(e) => updateField('accountStatus', e.target.value)}
                >
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="SUSPENDED">SUSPENDED</option>
                  <option value="DEACTIVATED">DEACTIVATED</option>
                </select>
              </div>
            )}
          </div>

          <div className="form-actions">
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Saving...' : editingId ? 'Save Changes' : 'Create City Manager'}
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                setShowForm(false);
                setEditingId(null);
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Filter bar */}
      <div className="section-card" style={{ marginBottom: '16px', display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
        <input
          type="text"
          className="input-field"
          placeholder="Search manager name, email, phone, or hub..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          style={{ maxWidth: '340px' }}
        />
        <select
          className="input-field"
          value={cityFilter}
          onChange={(e) => setCityFilter(e.target.value)}
          style={{ maxWidth: '200px' }}
        >
          <option value="ALL">All Cities ({managers.length})</option>
          {cities.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </div>

      {/* Managers Table */}
      <div className="section-card">
        {loading ? (
          <SkeletonTable rows={5} cols={6} />
        ) : filteredManagers.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '28px 16px', color: '#64748b' }}>
            <HiOutlineUsers style={{ fontSize: '2rem', marginBottom: '8px' }} />
            <p style={{ margin: 0, fontWeight: 600 }}>No City Managers found for this filter.</p>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Manager</th>
                  <th>Assigned City</th>
                  <th>Hub / Territory Scope</th>
                  <th>Contact</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredManagers.map((m) => (
                  <tr key={m.id}>
                    <td>
                      <div style={{ fontWeight: 700, color: '#0f172a' }}>{m.fullName}</div>
                      <div style={{ fontSize: '0.76rem', color: '#64748b', display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <HiOutlineEnvelope /> {m.email}
                      </div>
                    </td>
                    <td>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '4px 10px', borderRadius: '999px', background: '#dbeafe', color: '#1e40af', fontWeight: 700, fontSize: '0.78rem' }}>
                        <HiOutlineMapPin /> {m.city || 'Unassigned'}
                      </span>
                    </td>
                    <td>
                      {m.managedCentre ? (
                        <div>
                          <div style={{ fontWeight: 600, fontSize: '0.82rem' }}>{m.managedCentre.name}</div>
                          <div style={{ fontSize: '0.74rem', color: '#64748b' }}>{m.managedCentre.address}</div>
                        </div>
                      ) : (
                        <span style={{ fontSize: '0.8rem', color: '#334155', fontWeight: 600 }}>Full City Territory</span>
                      )}
                    </td>
                    <td>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.82rem' }}>
                        <HiOutlinePhone /> {m.phone}
                      </span>
                    </td>
                    <td>
                      <span className={`badge ${m.accountStatus === 'ACTIVE' ? 'badge-success' : 'badge-warning'}`}>
                        {m.accountStatus}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => openEditForm(m)}
                          title="Edit details or reassign city"
                        >
                          <HiOutlinePencilSquare /> Edit / City
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => handleToggleStatus(m)}
                        >
                          {m.accountStatus === 'ACTIVE' ? 'Suspend' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          style={{ color: '#b91c1c', borderColor: '#fecaca' }}
                          onClick={() => handleDeleteManager(m)}
                          title="Delete manager"
                        >
                          <HiOutlineTrash />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminManagers;
