import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  HiOutlineHeart, HiOutlineShieldCheck, HiOutlineSparkles,
  HiOutlinePlusCircle, HiOutlineClock, HiOutlineChevronRight,
  HiOutlineInbox, HiOutlineTrash, HiOutlineCheckCircle,
  HiOutlineExclamationTriangle, HiOutlineWrench, HiOutlineTv,
  HiOutlineCube, HiOutlineBolt, HiOutlineHome, HiOutlineXMark,
  HiOutlineArrowDownTray
} from 'react-icons/hi2';
import { AlertBanner, ConfirmDialog, IconTile, ProgressRing, StatusPill } from '../../components/ui';
import '../Dashboard.css';
import './CustomerPages.css';

const DEFAULT_APPLIANCES = [
  {
    id: 1,
    name: 'Master Bedroom AC',
    brand: 'Daikin',
    model: 'FTKF50TV16U Inverter 1.5T',
    serialNumber: 'SN-DKN-88294021',
    purchaseDate: '2025-06-12',
    warrantyYears: 5,
    type: 'AC',
    status: 'Filter Cleaning Due',
    statusColor: 'var(--status-warning-text)'
  },
  {
    id: 2,
    name: 'Living Room Smart TV',
    brand: 'Sony',
    model: 'Bravia XR 55A80K OLED',
    serialNumber: 'SN-SNY-33104928',
    purchaseDate: '2024-10-18',
    warrantyYears: 2,
    type: 'TV',
    status: 'Healthy',
    statusColor: 'var(--status-success-text)'
  },
  {
    id: 3,
    name: 'Double-Door Refrigerator',
    brand: 'LG',
    model: 'GL-T382VESX 340L',
    serialNumber: 'SN-LG-99214739',
    purchaseDate: '2023-01-05',
    warrantyYears: 10,
    type: 'Refrigerator',
    status: 'Compressor check suggested',
    statusColor: 'var(--blue)'
  }
];

const HomeFixrWarranty = () => {
  const { t } = useTranslation();
  
  // Synchronized persistent state with MyHomeDashboard
  const [appliances, setAppliances] = useState(() => {
    try {
      const saved = localStorage.getItem('servecircle_myhome_appliances');
      if (saved) return JSON.parse(saved);
    } catch {
      // Fallback
    }
    return DEFAULT_APPLIANCES;
  });

  useEffect(() => {
    try {
      localStorage.setItem('servecircle_myhome_appliances', JSON.stringify(appliances));
    } catch {
      // Storage safe
    }
  }, [appliances]);

  const [formData, setFormData] = useState({
    name: '',
    brand: '',
    purchaseDate: '',
    warrantyYears: 2,
    type: 'AC'
  });

  const [showAddForm, setShowAddForm] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [toast, setToast] = useState(null);
  const [deleteCandidate, setDeleteCandidate] = useState(null);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  // Calculate HomeFixr Health Score dynamically
  const calculateScore = () => {
    let baseScore = 75;
    appliances.forEach((app) => {
      if (app.status === 'Healthy' || !app.status) baseScore += 5;
      else if (app.status && app.status.includes('check')) baseScore += 2;
    });
    return Math.min(100, baseScore);
  };

  const currentScore = calculateScore();

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleRegister = (e) => {
    e.preventDefault();
    if (!formData.name || !formData.brand || !formData.purchaseDate) {
      setAlertMsg('Please fill in all fields!');
      return;
    }

    const newApp = {
      id: Date.now(),
      name: formData.name,
      brand: formData.brand,
      model: `${formData.brand} Standard`,
      serialNumber: `SN-${formData.brand.slice(0, 3).toUpperCase()}-${Math.floor(10000000 + Math.random() * 90000000)}`,
      purchaseDate: formData.purchaseDate,
      warrantyYears: parseInt(formData.warrantyYears) || 2,
      type: formData.type,
      status: 'Healthy',
      statusColor: 'var(--status-success-text)',
      fileName: 'warranty_invoice.pdf'
    };

    setAppliances((prev) => [newApp, ...prev]);
    setFormData({
      name: '',
      brand: '',
      purchaseDate: '',
      warrantyYears: 2,
      type: 'AC'
    });
    setShowAddForm(false);
    setAlertMsg('');
    setToast(`"${newApp.name}" registered successfully! HomeFixr score increased.`);
  };

  const handleConfirmDelete = () => {
    if (!deleteCandidate) return;
    setAppliances((prev) => prev.filter((app) => app.id !== deleteCandidate.id));
    setToast(`Removed "${deleteCandidate.name}" from warranty tracker.`);
    setDeleteCandidate(null);
  };

  const handleDownloadInvoice = (app) => {
    const slipText = `=====================================================
SERVECIRCLE™ OFFICIAL DIGITAL WARRANTY SLIP
Appliance:     ${app.name}
Brand:         ${app.brand}
Serial Number: ${app.serialNumber || 'SN-SC-GEN-' + app.id}
Purchase Date: ${app.purchaseDate}
Warranty Term: ${app.warrantyYears} Years
=====================================================
Customer Care: 1800-SERVE-CIRCLE`;

    const blob = new Blob([slipText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Invoice_${app.brand}_${app.id}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setToast(`Invoice slip for ${app.name} downloaded successfully.`);
  };

  const getWarrantyStatus = (app) => {
    const pDate = new Date(app.purchaseDate);
    const expDate = new Date(pDate.setFullYear(pDate.getFullYear() + (parseInt(app.warrantyYears) || 2)));
    const now = new Date();
    
    if (now > expDate) {
      return { label: 'Expired', color: 'var(--status-danger-text)' };
    } else {
      const diffTime = Math.abs(expDate - now);
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      return { label: `Active (Expires in ${diffDays} days)`, color: 'var(--status-success-text)' };
    }
  };

  return (
    <div className="page-content" style={{ maxWidth: '1200px', margin: '0 auto' }}>
      
      {/* Toast */}
      {toast && (
        <div className="tc" style={{ top: '24px' }}>
          <div className="gl ts show" role="status">
            <span className="dt ok" />
            <span>{toast}</span>
          </div>
        </div>
      )}

      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '14px', marginBottom: '24px' }}>
        <div>
          <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: 0 }}>
            {t('customer.homefixr', 'HomeFixr™ Smart Warranty Vault')} <HiOutlineHeart style={{ color: '#C2423D' }} />
          </h1>
          <p className="page-subtitle" style={{ margin: '4px 0 0 0', color: 'var(--ink-2, #4E5F85)' }}>
            AI-powered home health intelligence and proactive warranty monitoring.
          </p>
        </div>

        <Link to="/customer/my-home" className="sb gl sm sz-s" style={{ textDecoration: 'none' }}>
          <HiOutlineHome /> Open My Home Cockpit
        </Link>
      </div>

      <div className="dashboard-grid sc-split-aside">
        {/* Left Side: HomeFixr Score Dashboard (Light Frosted Glass + ProgressRing) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div className="gl gl-static" style={{ padding: '28px', textAlign: 'center', borderRadius: '28px' }}>
            <h3 style={{ fontSize: '1.15rem', fontWeight: 800, marginBottom: '18px', color: 'var(--navy, #0B1E4F)' }}>
              Your HomeFixr Health Score
            </h3>

            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '18px' }}>
              <ProgressRing percent={currentScore} size={140} value={`${currentScore}`} label="Score" />
            </div>

            <p style={{ fontSize: '0.84rem', lineHeight: 1.55, color: 'var(--ink-2, #4E5F85)', margin: '0 8px 20px' }}>
              Based on your registered appliances, safety inspections, and preventive maintenance status.
            </p>

            <Link
              to="/customer/my-home"
              className="pb"
              style={{ width: '100%', textDecoration: 'none' }}
            >
              Go to Full Home Cockpit →
            </Link>
          </div>
        </div>

        {/* Right Side: Registered Appliance List */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div className="gl gl-static" style={{ padding: '24px', borderRadius: '28px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '10px' }}>
              <div>
                <h3 style={{ fontSize: '1.18rem', fontWeight: 800, color: 'var(--navy, #0B1E4F)', margin: 0 }}>Registered Home Appliances</h3>
                <p style={{ fontSize: '0.8rem', color: 'var(--ink-2, #4E5F85)', margin: '2px 0 0 0' }}>Keep track of guarantee slips, repair schedules &amp; breakdown risk.</p>
              </div>
              <button
                type="button"
                className={showAddForm ? 'sb gl sm sz-s' : 'pb sz-s'}
                onClick={() => setShowAddForm(!showAddForm)}
              >
                <HiOutlinePlusCircle /> {showAddForm ? 'Close' : 'Add Appliance'}
              </button>
            </div>

            {/* Registration Form Accordion */}
            <AnimatePresence>
              {showAddForm && (
                <motion.form
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  onSubmit={handleRegister}
                  className="sk"
                  style={{
                    padding: '20px',
                    borderRadius: '22px',
                    marginBottom: '20px',
                  }}
                >
                  <h4 style={{ fontWeight: 800, marginBottom: '14px', color: 'var(--navy, #0B1E4F)', fontSize: '0.94rem' }}>Register Appliance</h4>

                  {alertMsg && <AlertBanner tone="er" message={alertMsg} />}

                  <div className="dashboard-grid sc-responsive-2col">
                    <div style={{ marginBottom: 0 }}>
                      <label className="lb">Appliance Name *</label>
                      <input type="text" name="name" className="input-field" placeholder="e.g. Living Room AC" value={formData.name} onChange={handleInputChange} />
                    </div>
                    <div style={{ marginBottom: 0 }}>
                      <label className="lb">Brand / Manufacturer *</label>
                      <input type="text" name="brand" className="input-field" placeholder="e.g. Daikin, Sony" value={formData.brand} onChange={handleInputChange} />
                    </div>
                    <div style={{ marginBottom: 0 }}>
                      <label className="lb">Purchase Date *</label>
                      <input type="date" name="purchaseDate" className="input-field" value={formData.purchaseDate} onChange={handleInputChange} />
                    </div>
                    <div style={{ marginBottom: 0 }}>
                      <label className="lb">Warranty Duration (Years)</label>
                      <input type="number" min="1" max="15" name="warrantyYears" className="input-field" value={formData.warrantyYears} onChange={handleInputChange} />
                    </div>
                  </div>

                  <div style={{ marginTop: '14px', marginBottom: 0 }}>
                    <label className="lb">Category</label>
                    <select name="type" className="input-field" value={formData.type} onChange={handleInputChange}>
                      <option value="AC">Air Conditioner</option>
                      <option value="TV">Television</option>
                      <option value="Refrigerator">Refrigerator</option>
                      <option value="Washing Machine">Washing Machine</option>
                      <option value="Water Purifier">RO Water Purifier</option>
                    </select>
                  </div>

                  <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '16px' }}>
                    <button type="button" className="sb gl sm sz-s" onClick={() => setShowAddForm(false)}>Cancel</button>
                    <button type="submit" className="pb sz-s">Confirm &amp; Save</button>
                  </div>
                </motion.form>
              )}
            </AnimatePresence>

            {/* List of Registered items */}
            {appliances.length === 0 ? (
              <div className="sk" style={{ textAlign: 'center', padding: '40px 16px', borderRadius: '20px' }}>
                <HiOutlineInbox style={{ fontSize: '2.8rem', color: 'var(--ink-2, #4E5F85)', marginBottom: '8px' }} />
                <h4 style={{ color: 'var(--ink-2, #4E5F85)', margin: 0 }}>No appliances registered yet</h4>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {appliances.map((app) => {
                  const wInfo = getWarrantyStatus(app);
                  const isExpired = wInfo.label === 'Expired';
                  return (
                    <div
                      key={app.id}
                      className="sk"
                      style={{
                        padding: '16px 18px',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        borderRadius: '20px',
                        flexWrap: 'wrap',
                        gap: '12px'
                      }}
                    >
                      <div style={{ display: 'flex', gap: '14px', alignItems: 'center' }}>
                        <IconTile
                          icon={app.type === 'AC' ? HiOutlineBolt : app.type === 'TV' ? HiOutlineTv : app.type === 'Refrigerator' ? HiOutlineCube : HiOutlineWrench}
                          tone="inf"
                        />
                        <div>
                          <h4 style={{ fontSize: '0.96rem', fontWeight: 800, color: 'var(--navy, #0B1E4F)', margin: 0 }}>{app.name}</h4>
                          <p style={{ fontSize: '0.78rem', color: 'var(--ink-2, #4E5F85)', margin: '3px 0 0 0' }}>
                            {app.brand} • Purchased: {app.purchaseDate}
                          </p>
                        </div>
                      </div>

                      <div style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '8px' }}>
                        <StatusPill tone={isExpired ? 'er' : 'ok'} label={wInfo.label} />

                        <div style={{ display: 'flex', gap: '8px' }}>
                          <button
                            type="button"
                            className="sb gl sm sz-s"
                            onClick={() => handleDownloadInvoice(app)}
                          >
                            <HiOutlineArrowDownTray /> Invoice
                          </button>
                          <button
                            type="button"
                            className="sb gl sm sz-s"
                            style={{ color: '#C2423D' }}
                            onClick={() => setDeleteCandidate(app)}
                            title="Remove appliance"
                          >
                            <HiOutlineTrash />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      <ConfirmDialog
        open={Boolean(deleteCandidate)}
        tone="rd"
        title="Remove Appliance?"
        message={deleteCandidate ? `Remove "${deleteCandidate.name}" from warranty tracking?` : ''}
        confirmLabel="Remove"
        cancelLabel="Cancel"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteCandidate(null)}
      />

    </div>
  );
};

export default HomeFixrWarranty;
