import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  HiOutlineBell,
  HiOutlinePaperAirplane,
  HiOutlineTrash,
  HiOutlineUsers,
  HiOutlineMegaphone,
  HiOutlineSparkles,
  HiOutlineCog6Tooth,
  HiOutlinePhone,
  HiOutlineArrowPath,
} from 'react-icons/hi2';
import { broadcastAdminNotification } from '../../utils/bookingApi';
import '../Dashboard.css';
import './AdminPages.css';
import Pagination from '../../components/Pagination';

const renderTypeIcon = (type) => {
 switch (type) {
 case 'broadcast': return <HiOutlineMegaphone size={18} />;
 case 'promotion': return <HiOutlineSparkles size={18} />;
 case 'alert': return <HiOutlineBell size={18} />;
 case 'system': return <HiOutlineCog6Tooth size={18} />;
 case 'call_request': return <HiOutlinePhone size={18} />;
 default: return <HiOutlineBell size={18} />;
 }
};

const audienceLabels = {
 all: 'All Users',
 customers: 'Customers',
 workers: 'Workers',
 b2b: 'B2B Partners',
};

const typeColors = {
 broadcast: '#3b82f6',
 promotion: '#ec4899',
 alert: '#ef4444',
 system: '#8b5cf6',
 call_request: '#10b981',
 personal: '#f59e0b',
};

const AdminNotifications = () => {
  const { t } = useTranslation();
  const [notifications, setNotifications] = useState([]);
  const [liveNotifs, setLiveNotifs] = useState([]);
  const [callRequests] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(8);
  const [loading] = useState(false);
  const [sending, setSending] = useState(false);
  const [form, setForm] = useState({ title: '', message: '', type: 'broadcast', audience: 'all' });

  const update = (k, v) => setForm((p) => ({ ...p, [k]: v }));
  const fetchNotifications = () => {};
  const fetchCallRequests = () => {};

  const handleSend = async () => {
    if (!form.title || !form.message) return;
    setSending(true);
    try {
      const audienceMap = { all: 'ALL', customers: 'CUSTOMERS', workers: 'WORKERS', b2b: 'B2B' };
      const priorityMap = { alert: 'URGENT', promotion: 'HIGH', broadcast: 'NORMAL', system: 'HIGH' };
      const res = await broadcastAdminNotification({
        title: form.title,
        message: form.message,
        audience: audienceMap[form.audience] || 'ALL',
        priority: priorityMap[form.type] || 'NORMAL',
      });
      const newNotif = {
        _id: `notif_${Date.now()}`,
        ...form,
        audience: form.audience,
        date: new Date().toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
        reads: res.recipientsCount || 0,
      };
      setNotifications((p) => [newNotif, ...p]);
      setShowForm(false);
      setForm({ title: '', message: '', type: 'broadcast', audience: 'all' });
    } catch (err) {
      alert(err.message || 'Broadcast failed');
    } finally {
      setSending(false);
    }
  };

  const deleteNotif = async (id) => {
    setNotifications((p) => p.filter((n) => (n._id || n.id) !== id));
    setLiveNotifs((p) => p.filter((n) => (n._id || n.id) !== id));
  };

 const allNotifs = [...liveNotifs, ...notifications].filter(
 (v, i, a) => a.findIndex((tItem) => (tItem._id || tItem.id) === (v._id || v.id)) === i
 );
 const activeOrAcceptedCalls = callRequests.filter((r) => r.status === 'pending' || r.status === 'accepted');

 return (
 <div className="page-content">
 <div className="page-header">
 <div>
 <h1 className="page-title">{t('admin.notifications')}</h1>
 <p className="page-subtitle">
 Manage broadcast notifications &amp; monitor call requests
 {liveNotifs.length > 0 && (
 <span className="pl pill s-bad" style={{ marginLeft: '10px' }}>
 {liveNotifs.length} new live
 </span>
 )}
 </p>
 </div>
 <div style={{ display: 'flex', gap: '10px' }}>
 <button
 className="sb gl sm sz-s"
 onClick={() => { fetchNotifications(); fetchCallRequests(); }}
 title="Refresh"
 >
 <HiOutlineArrowPath />
 </button>
 <button className="pb sz-s" onClick={() => setShowForm(!showForm)}>
 <HiOutlineMegaphone /> New Broadcast
 </button>
 </div>
 </div>

 {/* Active & Accepted Call Requests Panel */}
 {activeOrAcceptedCalls.length > 0 && (
 <div
 className="gl gl-static"
 style={{
 background: 'linear-gradient(155deg, rgba(236, 253, 245, 0.8), rgba(255, 255, 255, 0.72))',
 borderColor: 'rgba(22, 163, 74, 0.25)',
 borderRadius: '22px',
 padding: '16px 20px',
 marginBottom: '24px',
 }}
 >
 <h3 style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--ok)', margin: '0 0 12px', display: 'flex', alignItems: 'center', gap: '8px' }}>
 <HiOutlinePhone style={{ color: 'var(--ok)' }} />
 Live Call Requests ({activeOrAcceptedCalls.filter((r) => r.status === 'pending').length} pending · {activeOrAcceptedCalls.filter((r) => r.status === 'accepted').length} accepted)
 </h3>
 <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
 {activeOrAcceptedCalls.map((req) => (
 <div
 key={req.requestId}
 className="sk"
 style={{
 borderRadius: '14px',
 padding: '12px 16px',
 display: 'flex',
 justifyContent: 'space-between',
 alignItems: 'center',
 flexWrap: 'wrap',
 gap: '8px',
 }}
 >
 <div>
 <p style={{ fontWeight: 700, color: 'var(--ink)', margin: '0 0 2px', fontSize: '0.88rem' }}>
 {req.customerName} — {req.serviceType}
 </p>
 <p style={{ color: 'var(--sub)', margin: 0, fontSize: '0.8rem' }}>
 +91 {req.phone} · {new Date(req.createdAt).toLocaleTimeString('en-IN')}
 </p>
 </div>
 {req.status === 'accepted' ? (
 <span className="pl pill s-ok">
 Accepted by {req.acceptedByWorkerName || 'Worker'}{req.acceptedByWorkerEmail ? ` (${req.acceptedByWorkerEmail})` : ''}
 </span>
 ) : (
 <span className="pl pill s-wn">
 Waiting for worker...
 </span>
 )}
 </div>
 ))}
 </div>
 </div>
 )}

 {/* Broadcast Form */}
 {showForm && (
 <div className="admin-form-card animate-fade-in-up">
 <h3>Send Broadcast Notification</h3>
 <div className="input-group">
 <label>Title</label>
 <input className="input-field" placeholder="Notification title..." value={form.title} onChange={(e) => update('title', e.target.value)} />
 </div>
 <div className="input-group">
 <label>Message</label>
 <textarea className="input-field" rows={3} placeholder="Write your message here..." value={form.message} onChange={(e) => update('message', e.target.value)} />
 </div>
 <div className="form-grid" style={{ marginBottom: 0 }}>
 <div className="input-group">
 <label>Type</label>
 <select className="input-field" value={form.type} onChange={(e) => update('type', e.target.value)}>
 <option value="broadcast">Broadcast</option>
 <option value="promotion">Promotion</option>
 <option value="alert">Alert</option>
 <option value="system">System</option>
 </select>
 </div>
 <div className="input-group">
 <label>Target Audience</label>
 <select className="input-field" value={form.audience} onChange={(e) => update('audience', e.target.value)}>
 <option value="all">All Users</option>
 <option value="customers">Customers Only</option>
 <option value="workers">Workers Only</option>
 <option value="b2b">B2B Partners</option>
 </select>
 </div>
 </div>
 <div className="form-actions">
 <button
 className="btn btn-primary"
 onClick={handleSend}
 disabled={!form.title || !form.message || sending}
 >
 <HiOutlinePaperAirplane /> {sending ? 'Sending...' : 'Send Now'}
 </button>
 <button className="btn btn-outline" onClick={() => setShowForm(false)}>Cancel</button>
 </div>
 </div>
 )}

 {/* Notifications List */}
 <div className="notifications-list">
 {loading && (
 <div style={{ textAlign: 'center', padding: '40px', color: 'var(--gray-500)' }}>
 Loading notifications...
 </div>
 )}
 {allNotifs
 .slice((currentPage - 1) * pageSize, currentPage * pageSize)
 .map((n) => {
 const id = n._id || n.id;
 const color = typeColors[n.type] || '#6b7280';
 return (
 <div key={id} className="notif-card" style={{ borderLeft: `3px solid ${color}` }}>
 <div className="notif-icon" style={{ color }}>{renderTypeIcon(n.type)}</div>
 <div className="notif-content">
 <h4 className="notif-title">
 {n.title}
 {n._isLive && (
 <span className="pl pill s-bad" style={{ marginLeft: '8px', verticalAlign: 'middle' }}>
 LIVE
 </span>
 )}
 </h4>
 <p className="notif-message">{n.message}</p>
 <div className="notif-meta">
 <span className="notif-audience">
 <HiOutlineUsers /> {audienceLabels[n.audience || n.targetAudience] || 'All'}
 </span>
 <span className="notif-date">{n.date || (n.createdAt ? new Date(n.createdAt).toLocaleString('en-IN') : '')}</span>
 <span className="notif-reads">{(n.reads || 0).toLocaleString()} reads</span>
 </div>
 </div>
 <button className="btn-icon-sm danger" onClick={() => deleteNotif(id)}>
 <HiOutlineTrash />
 </button>
 </div>
 );
 })}
 {!loading && allNotifs.length === 0 && (
 <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--gray-400)' }}>
 <HiOutlineBell style={{ fontSize: '3rem', marginBottom: '12px', display: 'block', margin: '0 auto 12px' }} />
 <p style={{ fontWeight: 600 }}>No notifications yet</p>
 <p style={{ fontSize: '0.85rem' }}>Send a broadcast to notify users</p>
 </div>
 )}
 </div>

 {allNotifs.length > 0 && (
 <Pagination
 currentPage={currentPage}
 totalItems={allNotifs.length}
 pageSize={pageSize}
 pageSizeOptions={[8, 16, 32]}
 onPageChange={(page) => setCurrentPage(page)}
 onPageSizeChange={(size) => {
 setPageSize(size);
 setCurrentPage(1);
 }}
 itemName="notifications"
 />
 )}
 </div>
 );
};

export default AdminNotifications;
