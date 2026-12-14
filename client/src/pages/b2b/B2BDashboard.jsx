import { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  HiOutlineDocumentText,
  HiOutlineMapPin,
  HiOutlineUserGroup,
  HiOutlineReceiptPercent,
  HiOutlinePhone,
  HiOutlineClock,
  HiOutlineWrenchScrewdriver,
  HiOutlineXMark,
  HiOutlineCheckCircle,
} from 'react-icons/hi2';
import {
  assignAdminB2BWorkers,
  fetchAdminB2BOverview,
  replyAdminB2BSupportTicket,
  updateAdminB2BWorkOrderStatus,
} from '../../utils/b2bApi';
import { subscribeRealtimeEvent } from '../../utils/realtimeClient';
import { SkeletonStatRow, SkeletonCardGrid } from '../../components/ui';
import '../Dashboard.css';
import './B2BPages.css';

const STATUS_STYLE = {
  REQUESTED: { bg: '#fef3c7', color: '#92400e', label: 'New Request' },
  ASSIGNED: { bg: '#dbeafe', color: '#1e40af', label: 'Crew Assigned' },
  IN_PROGRESS: { bg: '#e0e7ff', color: '#3730a3', label: 'In Progress' },
  COMPLETED: { bg: '#dcfce7', color: '#166534', label: 'Completed' },
  CANCELLED: { bg: '#fee2e2', color: '#991b1b', label: 'Cancelled' },
};

const B2BDashboard = () => {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('ALL');
  const [assignModalOrder, setAssignModalOrder] = useState(null);
  const [selectedWorkers, setSelectedWorkers] = useState([]);
  const [adminNotes, setAdminNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [ticketReply, setTicketReply] = useState({});

  const loadOverview = useCallback(async () => {
    try {
      const res = await fetchAdminB2BOverview();
      setData(res);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
    const u1 = subscribeRealtimeEvent('b2b:work_order_created', loadOverview);
    const u2 = subscribeRealtimeEvent('b2b:contract_requested', loadOverview);
    const u3 = subscribeRealtimeEvent('b2b:support_ticket_created', loadOverview);
    const u4 = subscribeRealtimeEvent('b2b:work_order_completed', loadOverview);
    return () => {
      u1(); u2(); u3(); u4();
    };
  }, [loadOverview]);

  const workOrders = data?.workOrders || [];
  const contracts = data?.contracts || [];
  const invoices = data?.invoices || [];
  const tickets = data?.supportTickets || [];
  const workers = data?.availableWorkers || [];

  const openAssignModal = (wo) => {
    setAssignModalOrder(wo);
    setSelectedWorkers((wo.assignments || []).map((a) => a.workerProfileId));
    setAdminNotes(wo.adminNotes || '');
  };

  const toggleWorker = (id) => {
    setSelectedWorkers((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleAssignSubmit = async (e) => {
    e.preventDefault();
    if (!assignModalOrder || selectedWorkers.length === 0) return;
    setBusy(true);
    try {
      await assignAdminB2BWorkers(assignModalOrder.id, {
        workerProfileIds: selectedWorkers,
        adminNotes,
      });
      setAssignModalOrder(null);
      await loadOverview();
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (woId, status) => {
    setBusy(true);
    try {
      await updateAdminB2BWorkOrderStatus(woId, { status });
      await loadOverview();
    } finally {
      setBusy(false);
    }
  };

  const handleReplyTicket = async (ticketId) => {
    const reply = (ticketReply[ticketId] || '').trim();
    if (!reply) return;
    setBusy(true);
    try {
      await replyAdminB2BSupportTicket(ticketId, { status: 'RESOLVED', adminReply: reply });
      setTicketReply((prev) => ({ ...prev, [ticketId]: '' }));
      await loadOverview();
    } finally {
      setBusy(false);
    }
  };

  const filteredOrders = workOrders.filter((w) => filter === 'ALL' || w.status === filter);
  const pendingOrdersCount = workOrders.filter((w) => w.status === 'REQUESTED').length;
  const activeContractsCount = contracts.filter((c) => c.status === 'ACTIVE').length;
  const pendingContractsCount = contracts.filter((c) => c.status === 'PENDING_APPROVAL').length;
  const unpaidInvoicesTotal = invoices.filter((i) => i.status === 'UNPAID').reduce((s, i) => s + i.totalAmountInr, 0);

  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <h1 className="page-title">Admin B2B Command Hub</h1>
          <p className="page-subtitle">Review incoming B2B society requests, inspect client phone & site details, and dispatch verified workers.</p>
        </div>
        <div className="sc-actions-wrap">
          <button className="btn btn-outline" onClick={() => navigate('/admin/b2b/contracts')}>
            AMCs ({pendingContractsCount} pending)
          </button>
          <button className="btn btn-primary" onClick={() => navigate('/admin/b2b/booking')}>
            + Create B2B Order
          </button>
        </div>
      </div>

      {loading ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <SkeletonStatRow count={4} />
          <SkeletonCardGrid count={4} />
        </div>
      ) : (
        <>
          <div className="b2b-kpi-strip">
            <div className="b2b-kpi" style={{ cursor: 'pointer' }} onClick={() => setFilter('REQUESTED')}>
              <span className="b2b-kpi-label"><HiOutlineWrenchScrewdriver style={{ verticalAlign: 'middle' }} /> New B2B Requests</span>
              <span className="b2b-kpi-value sc-tnum" style={{ color: pendingOrdersCount > 0 ? '#d97706' : '#0f172a' }}>{pendingOrdersCount}</span>
            </div>
            <div className="b2b-kpi" style={{ cursor: 'pointer' }} onClick={() => navigate('/admin/b2b/contracts')}>
              <span className="b2b-kpi-label"><HiOutlineDocumentText style={{ verticalAlign: 'middle' }} /> Active / Pending AMCs</span>
              <span className="b2b-kpi-value sc-tnum">{activeContractsCount} / {pendingContractsCount}</span>
            </div>
            <div className="b2b-kpi" style={{ cursor: 'pointer' }} onClick={() => navigate('/admin/b2b/locations')}>
              <span className="b2b-kpi-label"><HiOutlineMapPin style={{ verticalAlign: 'middle' }} /> Registered Sites</span>
              <span className="b2b-kpi-value sc-tnum">{(data?.locations || []).length}</span>
            </div>
            <div className="b2b-kpi" style={{ cursor: 'pointer' }} onClick={() => navigate('/admin/b2b/invoices')}>
              <span className="b2b-kpi-label"><HiOutlineReceiptPercent style={{ verticalAlign: 'middle' }} /> Unpaid B2B Billing</span>
              <span className="b2b-kpi-value sc-tnum">₹{unpaidInvoicesTotal.toLocaleString('en-IN')}</span>
            </div>
          </div>

          {/* Incoming B2B Work Orders */}
          <div className="b2b-card" style={{ marginBottom: '24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
              <h3 style={{ margin: 0 }}>Incoming Society & Enterprise Work Orders</h3>
              <div className="tabs-bar" style={{ margin: 0 }}>
                {['ALL', 'REQUESTED', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED'].map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    className={`tab-btn ${filter === tab ? 'active' : ''}`}
                    onClick={() => setFilter(tab)}
                  >
                    {tab === 'ALL' ? 'All' : tab.replace('_', ' ')}
                  </button>
                ))}
              </div>
            </div>

            {filteredOrders.length === 0 ? (
              <div className="empty-state">
                <p style={{ margin: 0 }}>No B2B work orders match this filter yet.</p>
              </div>
            ) : (
              <div className="sc-auto-grid-wide">
                {filteredOrders.map((wo) => {
                  const st = STATUS_STYLE[wo.status] || STATUS_STYLE.REQUESTED;
                  return (
                    <div key={wo.id} className="sk" style={{ borderRadius: '18px', padding: '16px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '12px' }}>
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                          <strong style={{ color: 'var(--blue)', fontSize: '0.82rem' }}>{wo.orderCode} · {wo.urgency}</strong>
                          <span style={{ padding: '3px 10px', borderRadius: '999px', fontSize: '0.72rem', fontWeight: 700, background: st.bg, color: st.color }}>
                            {st.label}
                          </span>
                        </div>
                        <h4 style={{ margin: '0 0 6px', fontSize: '1.05rem', fontWeight: 700, color: 'var(--ink)' }}>{wo.serviceName}</h4>
                        <div style={{ fontSize: '0.84rem', color: 'var(--ink2)', display: 'grid', gap: '5px' }}>
                          <div><strong>Organization:</strong> {wo.orgNameSnapshot} {wo.gstinSnapshot ? `(GST: ${wo.gstinSnapshot})` : ''}</div>
                          <div>
                            <HiOutlinePhone style={{ verticalAlign: 'middle', color: 'var(--ok)' }} />{' '}
                            <strong>Client POC:</strong> {wo.contactName} —{' '}
                            <a href={`tel:${wo.contactPhone}`} style={{ color: 'var(--blue)', fontWeight: 700 }}>
                              {wo.contactPhone}
                            </a>
                            {wo.alternatePhone ? ` (Alt: ${wo.alternatePhone})` : ''}
                          </div>
                          <div><HiOutlineMapPin style={{ verticalAlign: 'middle' }} /> <strong>Site:</strong> {wo.locationLabel} — {wo.fullSiteAddress} {wo.pincode || ''}</div>
                          <div><HiOutlineClock style={{ verticalAlign: 'middle' }} /> {wo.executionDate} · {wo.timeSlot}</div>
                          <div><HiOutlineUserGroup style={{ verticalAlign: 'middle' }} /> Required Crew: <strong>{wo.workersRequired} workers</strong> · Billing: {wo.engagementType}</div>
                          {wo.accessInstructions && (
                            <div className="gl gl-static" style={{ padding: '8px 10px', borderRadius: '10px', fontSize: '0.8rem' }}>
                              <strong>Gate / Scope Notes:</strong> {wo.accessInstructions}
                            </div>
                          )}
                        </div>

                        {wo.assignments?.length > 0 && (
                          <div className="gl gl-static" style={{ marginTop: '10px', padding: '8px 10px', borderRadius: '12px', fontSize: '0.8rem' }}>
                            <strong>Dispatched Crew ({wo.assignments.length}):</strong>{' '}
                            {wo.assignments.map((a) => `${a.workerProfile?.user?.fullName} (${a.status})`).join(', ')}
                          </div>
                        )}
                      </div>

                      <div style={{ borderTop: '1px solid var(--gb2)', paddingTop: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                        <strong className="sc-tnum" style={{ fontSize: '1.05rem', color: 'var(--ink)' }}>
                          ₹{(wo.totalAmountInr || 0).toLocaleString('en-IN')} <span style={{ fontSize: '0.72rem', color: 'var(--sub)', fontWeight: 500 }}>(incl. GST)</span>
                        </strong>
                        <div className="sc-actions-wrap">
                          {wo.status !== 'COMPLETED' && wo.status !== 'CANCELLED' && (
                            <button type="button" className="pb sz-s" onClick={() => openAssignModal(wo)}>
                              Assign Workers
                            </button>
                          )}
                          {wo.status === 'ASSIGNED' && (
                            <button type="button" className="sb gl sm sz-s" disabled={busy} onClick={() => handleStatusChange(wo.id, 'IN_PROGRESS')}>
                              Start
                            </button>
                          )}
                          {(wo.status === 'ASSIGNED' || wo.status === 'IN_PROGRESS') && (
                            <button type="button" className="sb gl sm sz-s" disabled={busy} onClick={() => handleStatusChange(wo.id, 'COMPLETED')}>
                              <HiOutlineCheckCircle /> Complete &amp; Invoice
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Support Tickets from B2B Clients */}
          <div className="b2b-card">
            <h3 style={{ marginBottom: '14px' }}>B2B Client Support Escalations ({tickets.length})</h3>
            {tickets.length === 0 ? (
              <p style={{ margin: 0, color: '#64748b', fontSize: '0.86rem' }}>No support tickets from B2B partners.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {tickets.map((tk) => (
                  <div key={tk.id} style={{ padding: '14px', borderRadius: '12px', border: '1px solid #e2e8f0', background: '#f8fafc' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', marginBottom: '6px' }}>
                      <strong>{tk.ticketCode} · {tk.organization?.name} — {tk.subject}</strong>
                      <span className={`badge ${tk.status === 'RESOLVED' ? 'badge-success' : 'badge-warning'}`}>{tk.status}</span>
                    </div>
                    <p style={{ margin: '0 0 6px', fontSize: '0.84rem', color: '#475569' }}>{tk.description}</p>
                    <div style={{ fontSize: '0.8rem', color: '#334155', marginBottom: '8px' }}>
                      POC: <strong>{tk.contactName}</strong> · <a href={`tel:${tk.contactPhone}`} style={{ color: '#1d4ed8', fontWeight: 700 }}>{tk.contactPhone}</a>
                    </div>
                    {tk.status !== 'RESOLVED' ? (
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        <input
                          type="text"
                          className="input-field"
                          style={{ flex: 1, minWidth: '200px' }}
                          placeholder="Type resolution update for client..."
                          value={ticketReply[tk.id] || ''}
                          onChange={(e) => setTicketReply((prev) => ({ ...prev, [tk.id]: e.target.value }))}
                        />
                        <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => handleReplyTicket(tk.id)}>
                          Reply & Resolve
                        </button>
                      </div>
                    ) : (
                      <div style={{ fontSize: '0.82rem', color: '#166534', fontWeight: 600 }}>Resolved: {tk.adminReply}</div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {/* Admin Worker Assignment Modal */}
      {assignModalOrder && createPortal(
        <div className="b2b-modal-overlay" role="dialog" aria-modal="true" onClick={(e) => { if (e.target === e.currentTarget) setAssignModalOrder(null); }}>
          <div className="b2b-modal-content">
            <div className="b2b-modal-header">
              <div>
                <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#2563eb', textTransform: 'uppercase' }}>
                  Dispatch Verified Crew · {assignModalOrder.orderCode}
                </span>
                <h2 style={{ margin: '4px 0 0', fontSize: '1.15rem', fontWeight: 800 }}>{assignModalOrder.serviceName}</h2>
              </div>
              <button type="button" className="b2b-modal-close" onClick={() => setAssignModalOrder(null)}><HiOutlineXMark /></button>
            </div>
            <form id="admin-b2b-assign-form" onSubmit={handleAssignSubmit} className="b2b-modal-body">
              <div style={{ marginBottom: '12px', padding: '10px 12px', borderRadius: '10px', background: '#eff6ff', fontSize: '0.84rem' }}>
                <strong>{assignModalOrder.orgNameSnapshot}</strong> ({assignModalOrder.locationLabel}) · Requested{' '}
                <strong>{assignModalOrder.workersRequired} workers</strong> · POC: {assignModalOrder.contactName} ({assignModalOrder.contactPhone})
              </div>
              <div className="input-group" style={{ marginBottom: '12px' }}>
                <label>Admin Dispatch Note for Workers / Client</label>
                <input type="text" value={adminNotes} onChange={(e) => setAdminNotes(e.target.value)} placeholder="e.g. Report to Gate 2 at 8 AM sharp" />
              </div>
              <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, marginBottom: '8px' }}>
                Select Verified Workers ({selectedWorkers.length} selected):
              </label>
              <div style={{ display: 'grid', gap: '8px', maxHeight: '280px', overflowY: 'auto' }}>
                {workers.map((w) => {
                  const checked = selectedWorkers.includes(w.id);
                  return (
                    <label
                      key={w.id}
                      className={checked ? 'gl gl-static' : 'sk'}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '10px',
                        padding: '10px 12px',
                        borderRadius: '14px',
                        border: checked ? '1.5px solid var(--blue)' : undefined,
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                        <input type="checkbox" checked={checked} onChange={() => toggleWorker(w.id)} />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--ink)' }}>
                            {w.fullName} ({w.workerCode})
                          </div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--sub)' }}>
                            {w.categories.slice(0, 2).join(', ') || 'General'} · {w.phone}
                          </div>
                        </div>
                      </div>
                      <span className={`pl pill ${w.dutyStatus === 'online' ? 's-ok' : 's-def'}`}>
                        {w.dutyStatus}
                      </span>
                    </label>
                  );
                })}
              </div>
            </form>
            <div className="b2b-modal-footer">
              <button type="button" className="btn btn-outline" onClick={() => setAssignModalOrder(null)}>Cancel</button>
              <button type="submit" form="admin-b2b-assign-form" className="btn btn-primary" disabled={busy || selectedWorkers.length === 0}>
                {busy ? 'Assigning...' : `Assign ${selectedWorkers.length} Worker(s)`}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default B2BDashboard;
