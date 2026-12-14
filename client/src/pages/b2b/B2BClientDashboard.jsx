import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import {
  HiOutlineCalendarDays,
  HiOutlineMapPin,
  HiOutlineBolt,
  HiOutlineCheckCircle,
  HiOutlineClock,
  HiOutlineSparkles,
  HiOutlinePhone,
} from 'react-icons/hi2';
import { fetchB2BClientOverview } from '../../utils/b2bApi';
import { subscribeRealtimeEvent } from '../../utils/realtimeClient';
import { SkeletonStatRow, SkeletonCardGrid } from '../../components/ui';
import '../Dashboard.css';
import './B2BPages.css';

const STATUS_COLORS = {
  REQUESTED: { bg: '#fef3c7', text: '#92400e', label: 'Awaiting Admin Dispatch' },
  ASSIGNED: { bg: '#dbeafe', text: '#1e40af', label: 'Crew Assigned' },
  IN_PROGRESS: { bg: '#e0e7ff', text: '#3730a3', label: 'In Progress' },
  COMPLETED: { bg: '#dcfce7', text: '#166534', label: 'Completed' },
  CANCELLED: { bg: '#fee2e2', text: '#991b1b', label: 'Cancelled' },
};

const B2BClientDashboard = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [greeting, setGreeting] = useState('Hello');

  const loadData = useCallback(async () => {
    try {
      const data = await fetchB2BClientOverview();
      setOverview(data);
    } catch {
      // ignore initial error if offline
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const hour = new Date().getHours();
    if (hour < 12) setGreeting(t('b2bClient.dashboard.morning', 'Good Morning'));
    else if (hour < 17) setGreeting(t('b2bClient.dashboard.afternoon', 'Good Afternoon'));
    else setGreeting(t('b2bClient.dashboard.evening', 'Good Evening'));

    loadData();
    const unsub1 = subscribeRealtimeEvent('b2b:work_order_updated', loadData);
    const unsub2 = subscribeRealtimeEvent('b2b:contract_updated', loadData);
    const unsub3 = subscribeRealtimeEvent('b2b:invoice_updated', loadData);
    return () => {
      unsub1();
      unsub2();
      unsub3();
    };
  }, [t, loadData]);

  const org = overview?.organization;
  const kpis = overview?.kpis || {
    activeContractsCount: 0,
    totalLocations: 0,
    openOrdersCount: 0,
    completedOrdersCount: 0,
    totalSpentInr: 0,
  };
  const upcomingServices = (overview?.workOrders || []).filter((w) => w.status !== 'COMPLETED' && w.status !== 'CANCELLED').slice(0, 4);
  const recentActivity = (overview?.workOrders || []).slice(0, 4);

  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <h1 className="page-title" style={{ fontSize: '1.6rem' }}>
            {greeting}, {org?.contactName || 'Manager'}
          </h1>
          <p className="page-subtitle">
            Welcome to <strong>{org?.name || 'Green Valley Society'}</strong> Service Portal
          </p>
        </div>
        <button className="btn btn-primary" onClick={() => navigate('/b2b/services')}>
          <HiOutlineBolt style={{ verticalAlign: 'middle', marginRight: '6px' }} />
          {t('b2bClient.common.bookService', 'Book a Service')}
        </button>
      </div>

      {loading ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <SkeletonStatRow count={4} />
          <SkeletonCardGrid count={4} />
        </div>
      ) : (
        <>
          <div className="b2b-kpi-strip">
            <div className="b2b-kpi sc-smooth-zoom" style={{ cursor: 'pointer' }} onClick={() => navigate('/b2b/contracts')}>
              <span className="b2b-kpi-label">Active AMCs</span>
              <span className="b2b-kpi-value sc-tnum">{kpis.activeContractsCount}</span>
            </div>
            <div className="b2b-kpi sc-smooth-zoom" style={{ cursor: 'pointer' }} onClick={() => navigate('/b2b/locations')}>
              <span className="b2b-kpi-label">Towers / Sites</span>
              <span className="b2b-kpi-value sc-tnum">{kpis.totalLocations}</span>
            </div>
            <div className="b2b-kpi sc-smooth-zoom" style={{ cursor: 'pointer' }} onClick={() => navigate('/b2b/invoices')}>
              <span className="b2b-kpi-label">Total Paid (GST Incl.)</span>
              <span className="b2b-kpi-value sc-tnum">₹{(kpis.totalSpentInr || 0).toLocaleString('en-IN')}</span>
            </div>
            <div className="b2b-kpi sc-smooth-zoom" style={{ cursor: 'pointer' }} onClick={() => navigate('/b2b/history')}>
              <span className="b2b-kpi-label">Active / Completed</span>
              <span className="b2b-kpi-value sc-tnum">{kpis.openOrdersCount} / {kpis.completedOrdersCount}</span>
            </div>
          </div>

          {/* Quick Actions */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(175px, 100%), 1fr))', gap: '12px', marginBottom: '20px' }}>
            {[
              { label: 'Schedule Cleaning', path: '/b2b/services' },
              { label: 'Pest & Sanitation', path: '/b2b/services' },
              { label: 'AMC Contracts', path: '/b2b/contracts' },
              { label: 'Towers & Blocks', path: '/b2b/locations' },
              { label: 'GST Invoices', path: '/b2b/invoices' },
              { label: 'Priority Support', path: '/b2b/support' },
            ].map((action) => (
              <button
                key={action.label}
                type="button"
                className="btn btn-outline sc-smooth-zoom"
                style={{ justifyContent: 'center', fontWeight: 700, padding: '12px' }}
                onClick={() => navigate(action.path)}
              >
                {action.label}
              </button>
            ))}
          </div>

          <div className="b2b-two-col">
            <section className="b2b-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                <h3 style={{ margin: 0 }}>
                  <HiOutlineCalendarDays style={{ verticalAlign: 'middle', marginRight: '8px', color: 'var(--primary-600)' }} />
                  Active Work Orders
                </h3>
                <button className="btn btn-outline btn-sm" onClick={() => navigate('/b2b/history')}>
                  View All
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {upcomingServices.length === 0 ? (
                  <div className="empty-state" style={{ padding: '24px 16px' }}>
                    <p style={{ margin: '0 0 10px', fontSize: '0.88rem', fontWeight: 600 }}>No active work orders right now.</p>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('/b2b/services')}>
                      Book First Service
                    </button>
                  </div>
                ) : upcomingServices.map((wo) => {
                  const st = STATUS_COLORS[wo.status] || STATUS_COLORS.REQUESTED;
                  return (
                    <div
                      key={wo.id}
                      className="sk"
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '12px',
                        padding: '12px 14px',
                        borderRadius: '16px',
                        cursor: 'pointer',
                      }}
                      onClick={() => navigate('/b2b/history')}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700, color: 'var(--ink)', fontSize: '0.92rem' }}>{wo.serviceName}</div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--sub)', marginTop: '3px' }}>
                          <HiOutlineMapPin style={{ verticalAlign: 'middle' }} /> {wo.locationLabel} · {wo.workersRequired} workers
                        </div>
                        {wo.assignments?.length > 0 && (
                          <div style={{ fontSize: '0.75rem', color: 'var(--blue)', marginTop: '3px', fontWeight: 600 }}>
                            Assigned: {wo.assignments.map((a) => a.workerProfile?.user?.fullName).filter(Boolean).join(', ')}
                          </div>
                        )}
                      </div>
                      <div style={{ textAlign: 'right', flexShrink: 0 }}>
                        <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--ink2)' }}>{wo.executionDate}</div>
                        <span style={{ display: 'inline-block', marginTop: '4px', padding: '3px 9px', borderRadius: '999px', fontSize: '0.7rem', fontWeight: 700, background: st.bg, color: st.text }}>
                          {st.label}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              <section className="b2b-card" style={{ background: 'linear-gradient(155deg, rgba(235, 244, 255, 0.85) 0%, rgba(255, 255, 255, 0.72) 100%)', cursor: 'pointer' }} onClick={() => navigate('/b2b/locations')}>
                <h3 style={{ marginBottom: '12px' }}>Organization Profile</h3>
                <div style={{ display: 'grid', gap: '8px', fontSize: '0.88rem', color: 'var(--ink2)' }}>
                  <div><strong>Name:</strong> {org?.name || 'Green Valley Society'}</div>
                  <div><strong>Type:</strong> {org?.orgType || 'Residential Society'} {org?.gstin ? `· GSTIN: ${org.gstin}` : ''}</div>
                  <div><strong>Address:</strong> {org?.address || 'Ahmedabad'} {org?.pincode ? `- ${org.pincode}` : ''}</div>
                  <div><strong>Primary POC:</strong> {org?.contactName || 'Manager'}</div>
                  <div>
                    <strong><HiOutlinePhone style={{ verticalAlign: 'middle' }} /> Phone:</strong> {org?.contactPhone || '9876543210'}
                  </div>
                </div>
                <div style={{ marginTop: '12px', fontSize: '0.8rem', color: 'var(--blue)', fontWeight: 700 }}>Manage Towers &amp; Sites →</div>
              </section>

              <section className="b2b-card">
                <h3 style={{ marginBottom: '12px' }}>
                  <HiOutlineSparkles style={{ verticalAlign: 'middle', marginRight: '8px', color: '#eab308' }} />
                  Recent Dispatch Timeline
                </h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {recentActivity.length === 0 ? (
                    <div className="empty-state" style={{ padding: '20px 14px' }}>
                      <p style={{ margin: 0, fontSize: '0.84rem' }}>Work order updates, worker assignments, and invoices will appear here.</p>
                    </div>
                  ) : recentActivity.map((item) => (
                    <div
                      key={item.id}
                      style={{ display: 'flex', gap: '10px', alignItems: 'flex-start', fontSize: '0.84rem', cursor: 'pointer', padding: '6px', borderRadius: '8px' }}
                      onClick={() => navigate('/b2b/history')}
                    >
                      {item.status === 'COMPLETED' ? (
                        <HiOutlineCheckCircle style={{ color: '#16a34a', flexShrink: 0, marginTop: '2px' }} />
                      ) : (
                        <HiOutlineClock style={{ color: '#3b82f6', flexShrink: 0, marginTop: '2px' }} />
                      )}
                      <div>
                        <div style={{ color: '#0f172a', fontWeight: 600 }}>
                          {item.orderCode}: {item.serviceName} ({item.status})
                        </div>
                        <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                          {item.executionDate} · POC: {item.contactName} ({item.contactPhone})
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default B2BClientDashboard;
