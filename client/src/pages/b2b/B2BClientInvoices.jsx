import { useState, useEffect, useCallback } from 'react';
import { HiOutlineCheckCircle, HiOutlineReceiptPercent } from 'react-icons/hi2';
import { fetchB2BClientOverview, payB2BInvoiceApi } from '../../utils/b2bApi';
import { subscribeRealtimeEvent } from '../../utils/realtimeClient';
import { SkeletonTable } from '../../components/ui';
import '../Dashboard.css';
import './B2BPages.css';

const B2BClientInvoices = () => {
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [payingId, setPayingId] = useState('');

  const loadInvoices = useCallback(async () => {
    try {
      const data = await fetchB2BClientOverview();
      setInvoices(data.invoices || []);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInvoices();
    return subscribeRealtimeEvent('b2b:invoice_updated', loadInvoices);
  }, [loadInvoices]);

  const handlePay = async (id) => {
    setPayingId(id);
    try {
      await payB2BInvoiceApi(id, 'Corporate UPI / NEFT');
      await loadInvoices();
    } finally {
      setPayingId('');
    }
  };

  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <h1 className="page-title">GST Invoices & Corporate Billing</h1>
          <p className="page-subtitle">Invoices are generated automatically when B2B Work Orders are completed.</p>
        </div>
      </div>

      {loading ? (
        <SkeletonTable rows={4} columns={5} />
      ) : invoices.length === 0 ? (
        <div className="empty-state">
          <HiOutlineReceiptPercent style={{ fontSize: '2.2rem', color: '#94a3b8', marginBottom: '8px' }} />
          <p style={{ margin: 0, fontWeight: 600 }}>No B2B invoices generated yet. Completed Work Orders automatically create GST invoices here.</p>
        </div>
      ) : (
        <div className="b2b-card" style={{ padding: '16px' }}>
          <div className="sc-table-scroll">
            <table className="data-table b2b-table sc-table-cards">
              <thead>
                <tr>
                  <th>Invoice #</th>
                  <th>Description</th>
                  <th>Subtotal + GST</th>
                  <th>Total Payable</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td data-label="Invoice #"><strong>{inv.invoiceNumber}</strong></td>
                    <td data-label="Description">{inv.title}</td>
                    <td data-label="Subtotal + GST" className="sc-tnum">₹{inv.subtotalInr.toLocaleString('en-IN')} + ₹{inv.gstAmountInr.toLocaleString('en-IN')}</td>
                    <td data-label="Total Payable" className="sc-tnum"><strong>₹{inv.totalAmountInr.toLocaleString('en-IN')}</strong></td>
                    <td data-label="Status">
                      <span className={`pl pill ${inv.status === 'PAID' ? 's-ok' : 's-wn'}`}>
                        {inv.status}
                      </span>
                    </td>
                    <td data-label="Action">
                      {inv.status === 'PAID' ? (
                        <span style={{ color: '#16a34a', fontWeight: 700, fontSize: '0.82rem' }}>
                          <HiOutlineCheckCircle style={{ verticalAlign: 'middle' }} /> Settled ({inv.paymentMethod || 'Paid'})
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={payingId === inv.id}
                          onClick={() => handlePay(inv.id)}
                        >
                          {payingId === inv.id ? 'Processing...' : 'Pay Now'}
                        </button>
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

export default B2BClientInvoices;
