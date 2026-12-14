import { useState, useEffect, useCallback } from 'react';
import { fetchAdminB2BOverview, updateAdminB2BInvoice } from '../../utils/b2bApi';
import { SkeletonTable } from '../../components/ui';
import '../Dashboard.css';
import './B2BPages.css';

const B2BInvoices = () => {
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');

  const loadData = useCallback(async () => {
    try {
      const res = await fetchAdminB2BOverview();
      setInvoices(res.invoices || []);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleMarkPaid = async (id) => {
    setBusyId(id);
    try {
      await updateAdminB2BInvoice(id, { status: 'PAID', paymentMethod: 'Verified by Admin' });
      await loadData();
    } finally {
      setBusyId('');
    }
  };

  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <h1 className="page-title">Admin B2B Invoices & Collections</h1>
          <p className="page-subtitle">Monitor B2B society GST invoices and verify settlement status.</p>
        </div>
      </div>

      {loading ? (
        <SkeletonTable rows={4} columns={6} />
      ) : invoices.length === 0 ? (
        <div className="empty-state">No B2B invoices generated yet.</div>
      ) : (
        <div className="b2b-card" style={{ padding: '16px' }}>
          <div className="sc-table-scroll">
            <table className="data-table b2b-table sc-table-cards">
              <thead>
                <tr>
                  <th>Invoice #</th>
                  <th>Organization & POC</th>
                  <th>Service</th>
                  <th>Total (incl. GST)</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td data-label="Invoice #"><strong>{inv.invoiceNumber}</strong></td>
                    <td data-label="Organization">
                      <div><strong>{inv.organization?.name}</strong></div>
                      <div style={{ fontSize: '0.76rem', color: '#64748b' }}>
                        {inv.organization?.contactName} ({inv.organization?.contactPhone})
                      </div>
                    </td>
                    <td data-label="Service">{inv.title}</td>
                    <td data-label="Total (incl. GST)" className="sc-tnum"><strong>₹{inv.totalAmountInr.toLocaleString('en-IN')}</strong></td>
                    <td data-label="Status">
                      <span className={`pl pill ${inv.status === 'PAID' ? 's-ok' : 's-wn'}`}>{inv.status}</span>
                    </td>
                    <td data-label="Action">
                      {inv.status !== 'PAID' ? (
                        <button className="btn btn-primary btn-sm" disabled={busyId === inv.id} onClick={() => handleMarkPaid(inv.id)}>
                          Mark Paid
                        </button>
                      ) : (
                        <span style={{ fontSize: '0.8rem', color: '#16a34a', fontWeight: 700 }}>{inv.paymentMethod || 'Paid'}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default B2BInvoices;
