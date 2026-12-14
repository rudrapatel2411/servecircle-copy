import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  HiOutlineArrowPath,
  HiOutlinePencilSquare,
  HiOutlinePlusCircle,
  HiOutlineTicket,
  HiOutlineTrash,
} from 'react-icons/hi2';
import { requestApi } from '../../utils/authSession';
import Pagination from '../../components/Pagination';
import { AlertBanner, ConfirmDialog, EmptyState, SkeletonCardGrid, Toggle } from '../../components/ui';
import '../Dashboard.css';
import './AdminPages.css';

const todayIso = () => new Date().toISOString().slice(0, 10);
const nextMonthIso = () => new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);

const emptyForm = () => ({
  code: '',
  description: '',
  discountType: 'PERCENTAGE',
  discountValue: '20',
  maxDiscountInr: '200',
  minOrderInr: '0',
  usageLimit: '100',
  perUserLimit: '1',
  validFrom: todayIso(),
  validUntil: nextMonthIso(),
});

const AdminCoupons = () => {
  const { t } = useTranslation();
  const [coupons, setCoupons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [confirmDeleteCoupon, setConfirmDeleteCoupon] = useState(null);
  const [deletingCoupon, setDeletingCoupon] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(6);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyForm);

  const update = (k, v) => setForm((p) => ({ ...p, [k]: v }));

  const loadCoupons = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await requestApi('/api/admin/coupons');
      setCoupons(res.coupons || []);
    } catch (err) {
      setError(err.message || 'Could not load coupons');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCoupons();
  }, []);

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm());
    setShowForm((prev) => !prev || Boolean(editingId));
  };

  const openEdit = (c) => {
    setEditingId(c.id);
    setForm({
      code: c.code,
      description: c.description,
      discountType: c.discountType,
      discountValue: String(c.discountValue),
      maxDiscountInr: String(c.maxDiscountInr ?? 0),
      minOrderInr: String(c.minOrderInr ?? 0),
      usageLimit: String(c.usageLimit ?? 100),
      perUserLimit: String(c.perUserLimit ?? 1),
      validFrom: c.validFromIso || todayIso(),
      validUntil: c.validUntilIso || nextMonthIso(),
    });
    setShowForm(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setSuccess('');
    try {
      const payload = {
        description: form.description,
        discountType: form.discountType,
        discountValue: Number(form.discountValue),
        maxDiscountInr: Number(form.maxDiscountInr || 0),
        minOrderInr: Number(form.minOrderInr || 0),
        usageLimit: Number(form.usageLimit || 100),
        perUserLimit: Number(form.perUserLimit || 1),
        validFrom: form.validFrom,
        validUntil: form.validUntil,
      };
      if (editingId) {
        await requestApi(`/api/admin/coupons/${editingId}`, { method: 'PATCH', body: payload });
        setSuccess(`Updated coupon ${form.code}.`);
      } else {
        await requestApi('/api/admin/coupons', {
          method: 'POST',
          body: { ...payload, code: form.code.trim().toUpperCase() },
        });
        setSuccess(`Created social-media coupon ${form.code.trim().toUpperCase()}.`);
      }
      setShowForm(false);
      setEditingId(null);
      setForm(emptyForm());
      await loadCoupons();
    } catch (err) {
      setError(err.message || 'Could not save coupon');
    } finally {
      setSubmitting(false);
    }
  };

  const toggleActive = async (c) => {
    setError('');
    setSuccess('');
    try {
      await requestApi(`/api/admin/coupons/${c.id}`, {
        method: 'PATCH',
        body: { isActive: !c.isActive },
      });
      setSuccess(`${c.code} is now ${!c.isActive ? 'Active' : 'Paused'}.`);
      await loadCoupons();
    } catch (err) {
      setError(err.message || 'Could not update coupon status');
    }
  };

  const deleteCoupon = async (c) => {
    setDeletingCoupon(true);
    setError('');
    setSuccess('');
    try {
      await requestApi(`/api/admin/coupons/${c.id}`, { method: 'DELETE' });
      setSuccess(`Deleted coupon ${c.code}.`);
      setConfirmDeleteCoupon(null);
      await loadCoupons();
    } catch (err) {
      setError(err.message || 'Could not delete coupon');
    } finally {
      setDeletingCoupon(false);
    }
  };

  return (
    <div className="page-content">
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 className="page-title">{t('admin.coupons', 'Social Media Coupons')}</h1>
          <p className="page-subtitle">
            {coupons.length} coupons · {coupons.filter((c) => c.isActive).length} active · <strong>Private to Admin</strong> (never listed on customer site; customers enter codes at payment)
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button type="button" className="sb gl sm sz-s" onClick={loadCoupons}>
            <HiOutlineArrowPath /> Refresh
          </button>
          <button type="button" className="pb sz-s" onClick={openCreate}>
            <HiOutlinePlusCircle /> Create Coupon
          </button>
        </div>
      </div>

      {error && (
        <AlertBanner tone="er" message={error} style={{ marginBottom: '16px' }} />
      )}
      {success && (
        <AlertBanner tone="ok" message={success} style={{ marginBottom: '16px' }} />
      )}

      {showForm && (
        <form onSubmit={handleSave} className="admin-form-card animate-fade-in-up">
          <h3>{editingId ? `Edit Coupon (${form.code})` : 'Create Social Media Coupon'}</h3>
          <div className="form-grid">
            <div className="input-group">
              <label>Coupon Code *</label>
              <input
                required
                disabled={Boolean(editingId)}
                className="input-field"
                placeholder="e.g. INSTA20"
                value={form.code}
                onChange={(e) => update('code', e.target.value.toUpperCase().replace(/\s+/g, ''))}
              />
            </div>
            <div className="input-group">
              <label>Campaign Description *</label>
              <input
                required
                className="input-field"
                placeholder="e.g. Instagram Reel Promo 20% Off"
                value={form.description}
                onChange={(e) => update('description', e.target.value)}
              />
            </div>
            <div className="input-group">
              <label>Discount Type</label>
              <select className="input-field" value={form.discountType} onChange={(e) => update('discountType', e.target.value)}>
                <option value="PERCENTAGE">Percentage (%)</option>
                <option value="FLAT">Flat (₹)</option>
              </select>
            </div>
            <div className="input-group">
              <label>Discount Value *</label>
              <input required className="input-field" type="number" min={1} value={form.discountValue} onChange={(e) => update('discountValue', e.target.value)} />
            </div>
            <div className="input-group">
              <label>Max Discount (₹, 0 = No Cap)</label>
              <input className="input-field" type="number" min={0} value={form.maxDiscountInr} onChange={(e) => update('maxDiscountInr', e.target.value)} />
            </div>
            <div className="input-group">
              <label>Min Order (₹)</label>
              <input className="input-field" type="number" min={0} value={form.minOrderInr} onChange={(e) => update('minOrderInr', e.target.value)} />
            </div>
            <div className="input-group">
              <label>Total Usage Limit</label>
              <input required className="input-field" type="number" min={1} value={form.usageLimit} onChange={(e) => update('usageLimit', e.target.value)} />
            </div>
            <div className="input-group">
              <label>Per-User Limit</label>
              <input required className="input-field" type="number" min={1} value={form.perUserLimit} onChange={(e) => update('perUserLimit', e.target.value)} />
            </div>
            <div className="input-group">
              <label>Valid From *</label>
              <input required className="input-field" type="date" value={form.validFrom} onChange={(e) => update('validFrom', e.target.value)} />
            </div>
            <div className="input-group">
              <label>Valid Until *</label>
              <input required className="input-field" type="date" value={form.validUntil} onChange={(e) => update('validUntil', e.target.value)} />
            </div>
          </div>
          <div className="form-actions">
            <button type="submit" className="pb" disabled={submitting}>
              {submitting ? 'Saving...' : editingId ? 'Save Changes' : 'Create Coupon'}
            </button>
            <button type="button" className="sb gl sm" onClick={() => { setShowForm(false); setEditingId(null); }}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <SkeletonCardGrid count={3} />
      ) : coupons.length === 0 ? (
        <EmptyState
          icon={HiOutlineTicket}
          title="No promo coupons created yet"
          description='Click "Create Coupon" to generate a code for Instagram, WhatsApp, or social campaigns.'
        />
      ) : (
        <div className="coupons-grid">
          {coupons
            .slice((currentPage - 1) * pageSize, currentPage * pageSize)
            .map((c) => {
              const pctUsed = c.usageLimit > 0 ? Math.min(100, Math.round((c.usedCount / c.usageLimit) * 100)) : 0;
              return (
                <div key={c.id} className={`coupon-card ${!c.isActive ? 'inactive' : ''}`}>
                  <div className="coupon-top">
                    <div className="coupon-code">{c.code}</div>
                    <Toggle
                      small
                      checked={Boolean(c.isActive)}
                      onChange={() => toggleActive(c)}
                      title="Toggle Active / Paused"
                      aria-label={`Toggle coupon ${c.code}`}
                    />
                  </div>
                  <p className="coupon-desc">{c.description}</p>
                  <div className="coupon-value">
                    {c.discountType === 'PERCENTAGE' ? `${c.discountValue}% OFF` : `₹${c.discountValue} OFF`}
                  </div>
                  <div className="coupon-meta">
                    {c.maxDiscountInr > 0 && <span>Max: ₹{c.maxDiscountInr}</span>}
                    {c.minOrderInr > 0 && <span>Min: ₹{c.minOrderInr}</span>}
                    <span>Limit: {c.perUserLimit}/user</span>
                  </div>
                  <div className="coupon-usage">
                    <div className="pg sk" style={{ flex: 1 }}>
                      <div className="f" style={{ width: `${pctUsed}%` }} />
                    </div>
                    <span className="usage-text">{c.usedCount}/{c.usageLimit} used</span>
                  </div>
                  <div className="coupon-dates">
                    <span>{c.validFromIso} → {c.validUntilIso}</span>
                  </div>
                  <div className="coupon-actions">
                    <button type="button" className="sb gl sm sz-s" onClick={() => openEdit(c)}>
                      <HiOutlinePencilSquare /> Edit
                    </button>
                    <button type="button" className="pb rd sz-s" onClick={() => setConfirmDeleteCoupon(c)}>
                      <HiOutlineTrash /> Delete
                    </button>
                  </div>
                </div>
              );
            })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDeleteCoupon)}
        title={`Delete coupon ${confirmDeleteCoupon?.code || ''}?`}
        message="This removes the promo code immediately and customers will no longer be able to apply it at checkout."
        confirmLabel="Delete Coupon"
        busy={deletingCoupon}
        onConfirm={() => confirmDeleteCoupon && deleteCoupon(confirmDeleteCoupon)}
        onCancel={() => !deletingCoupon && setConfirmDeleteCoupon(null)}
      />

      {coupons.length > 0 && (
        <Pagination
          currentPage={currentPage}
          totalItems={coupons.length}
          pageSize={pageSize}
          pageSizeOptions={[6, 12, 24]}
          onPageChange={(page) => setCurrentPage(page)}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setCurrentPage(1);
          }}
          itemName="coupons"
        />
      )}
    </div>
  );
};

export default AdminCoupons;
