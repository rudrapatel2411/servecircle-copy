import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  HiOutlineBuildingOffice2,
  HiOutlineClipboardDocumentList,
  HiOutlineUsers,
  HiOutlineExclamationTriangle,
  HiOutlineMapPin,
  HiOutlineAcademicCap,
  HiOutlineCheckCircle,
  HiOutlineArrowPath,
} from 'react-icons/hi2';
import {
  fetchManagerBookings,
  fetchManagerCentre,
  fetchManagerComplaints,
  fetchManagerOverview,
  fetchManagerWorkers,
} from './managerApi';
import { SkeletonTable } from '../../components/ui';
import '../Dashboard.css';

const SECTION_META = {
  overview: {
    title: 'City & Hub Manager Command Center',
    subtitle: 'Unified oversight scoped to your assigned City and Hub Centre.',
  },
  bookings: {
    title: 'City Bookings & Live Operations',
    subtitle: 'Track active, scheduled, and completed service requests across your city.',
  },
  workers: {
    title: 'City Workforce Roster',
    subtitle: 'Monitor Senior, Junior, and Rookie professionals operating in your territory.',
  },
  centre: {
    title: 'Assessment Centre & Training Hub',
    subtitle: 'Inspect hub capacity, trainee enrollments, and scheduled practical assessments.',
  },
  complaints: {
    title: 'City Escalations & Support Tickets',
    subtitle: 'Track customer complaints and service issues reported in your jurisdiction.',
  },
};

const ManagerDashboard = ({ section = 'overview' }) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [overview, setOverview] = useState(null);
  const [bookings, setBookings] = useState([]);
  const [workers, setWorkers] = useState([]);
  const [centreData, setCentreData] = useState(null);
  const [complaints, setComplaints] = useState([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const loadSection = async () => {
    setLoading(true);
    setError('');
    try {
      if (section === 'overview') {
        const data = await fetchManagerOverview();
        setOverview(data);
      } else if (section === 'bookings') {
        const [ov, bks] = await Promise.all([
          overview ? Promise.resolve(overview) : fetchManagerOverview(),
          fetchManagerBookings({ status: statusFilter, search: searchQuery }),
        ]);
        if (ov) setOverview(ov);
        setBookings(bks.bookings || []);
      } else if (section === 'workers') {
        const [ov, wks] = await Promise.all([
          overview ? Promise.resolve(overview) : fetchManagerOverview(),
          fetchManagerWorkers(),
        ]);
        if (ov) setOverview(ov);
        setWorkers(wks.workers || []);
      } else if (section === 'centre') {
        const [ov, ctr] = await Promise.all([
          overview ? Promise.resolve(overview) : fetchManagerOverview(),
          fetchManagerCentre(),
        ]);
        if (ov) setOverview(ov);
        setCentreData(ctr);
      } else if (section === 'complaints') {
        const [ov, cmp] = await Promise.all([
          overview ? Promise.resolve(overview) : fetchManagerOverview(),
          fetchManagerComplaints(),
        ]);
        if (ov) setOverview(ov);
        setComplaints(cmp.complaints || []);
      }
    } catch (err) {
      setError(err?.message || 'Unable to load manager panel data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSection();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section, statusFilter]);

  const scope = overview?.scope;
  const stats = overview?.stats || {};
  const meta = SECTION_META[section] || SECTION_META.overview;

  return (
    <div className="dashboard-page">
      <header className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginBottom: '6px', padding: '4px 10px', borderRadius: '999px', background: '#dbeafe', color: '#1e40af', fontSize: '0.76rem', fontWeight: 700 }}>
            <HiOutlineMapPin />
            <span>
              {scope?.city ? `${scope.city} Operations` : 'City & Hub Operations'}
              {scope?.managedCentre?.name ? ` · ${scope.managedCentre.name}` : ''}
            </span>
          </div>
          <h1>{meta.title}</h1>
          <p>{meta.subtitle}</p>
        </div>

        <button type="button" className="btn btn-outline btn-sm" onClick={loadSection} disabled={loading}>
          <HiOutlineArrowPath /> Refresh
        </button>
      </header>

      {error && (
        <div style={{ padding: '12px 16px', borderRadius: '10px', background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', marginBottom: '16px', fontSize: '0.86rem' }}>
          {error}
        </div>
      )}

      {/* Territory Banner */}
      {scope && (
        <section className="section-card" style={{ marginBottom: '20px', background: 'linear-gradient(135deg, #eff6ff 0%, #f8fafc 100%)', border: '1px solid #bfdbfe' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#1e40af', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Assigned Manager Territory
              </div>
              <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#0f172a', marginTop: '2px' }}>
                {scope.managerName} ({scope.managerEmail})
              </div>
              <div style={{ fontSize: '0.84rem', color: '#475569', marginTop: '2px' }}>
                City: <strong>{scope.city}</strong>
                {scope.managedCentre ? ` · Hub: ${scope.managedCentre.name} (${scope.managedCentre.address})` : ' · Scope: Full City'}
              </div>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <Link to="/manager/training" className="btn btn-primary btn-sm">Rookie Training Academy</Link>
              <Link to="/manager/bookings" className="btn btn-outline btn-sm">Bookings</Link>
              <Link to="/manager/workers" className="btn btn-outline btn-sm">Workers</Link>
              <Link to="/manager/centre" className="btn btn-outline btn-sm">Centre &amp; Hubs</Link>
              <Link to="/manager/complaints" className="btn btn-outline btn-sm">Complaints</Link>
            </div>
          </div>
        </section>
      )}

      {/* Overview Stats */}
      {section === 'overview' && (
        <>
          <div className="stats-grid" style={{ marginBottom: '22px' }}>
            <div className="stat-card">
              <div className="stat-icon stat-icon--blue"><HiOutlineClipboardDocumentList /></div>
              <div className="stat-content">
                <span className="stat-label">City Active / Total Jobs</span>
                <strong className="stat-value">{stats.activeBookings ?? 0} / {stats.totalBookings ?? 0}</strong>
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-icon stat-icon--green"><HiOutlineUsers /></div>
              <div className="stat-content">
                <span className="stat-label">Online / Approved Workers</span>
                <strong className="stat-value">{stats.onlineWorkers ?? 0} / {stats.totalWorkers ?? 0}</strong>
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-icon stat-icon--amber"><HiOutlineAcademicCap /></div>
              <div className="stat-content">
                <span className="stat-label">Centre Trainees (Rookies)</span>
                <strong className="stat-value">{stats.rookiesInCentre ?? 0}</strong>
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-icon stat-icon--purple"><HiOutlineExclamationTriangle /></div>
              <div className="stat-content">
                <span className="stat-label">Open City Complaints</span>
                <strong className="stat-value">{stats.openComplaints ?? 0}</strong>
              </div>
            </div>
          </div>

          {loading ? (
            <SkeletonTable rows={5} cols={4} />
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '18px' }}>
              <section className="section-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                  <h2 style={{ fontSize: '1rem', fontWeight: 800, margin: 0 }}>Recent Bookings ({scope?.city})</h2>
                  <Link to="/manager/bookings" style={{ fontSize: '0.8rem', fontWeight: 700, color: '#2563eb' }}>View All →</Link>
                </div>
                {(overview?.recentBookings || []).length === 0 ? (
                  <p style={{ color: '#64748b', fontSize: '0.85rem' }}>No bookings found in {scope?.city || 'this city'} yet.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {(overview?.recentBookings || []).slice(0, 6).map((b) => (
                      <div key={b.id} style={{ padding: '10px 12px', borderRadius: '10px', border: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                        <div>
                          <div style={{ fontWeight: 700, fontSize: '0.84rem' }}>{b.bookingCode} · {b.service?.name}</div>
                          <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                            {b.customer?.fullName} {b.assignedWorker ? `→ ${b.assignedWorker.user?.fullName}` : '(Unassigned)'}
                          </div>
                        </div>
                        <span className="badge badge-info">{b.status}</span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="section-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                  <h2 style={{ fontSize: '1rem', fontWeight: 800, margin: 0 }}>City Workers ({(overview?.workers || []).length})</h2>
                  <Link to="/manager/workers" style={{ fontSize: '0.8rem', fontWeight: 700, color: '#2563eb' }}>View All →</Link>
                </div>
                {(overview?.workers || []).length === 0 ? (
                  <p style={{ color: '#64748b', fontSize: '0.85rem' }}>No workers registered in {scope?.city || 'this city'} yet.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {(overview?.workers || []).slice(0, 6).map((w) => (
                      <div key={w.id} style={{ padding: '10px 12px', borderRadius: '10px', border: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                        <div>
                          <div style={{ fontWeight: 700, fontSize: '0.84rem' }}>{w.user?.fullName} ({w.workerCode})</div>
                          <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                            {(w.approvedSkills || []).map((s) => `${s.skill?.name} (${s.currentLevel})`).slice(0, 2).join(', ') || 'Onboarding'}
                          </div>
                        </div>
                        <span className={`badge ${w.dutyStatus === 'online' ? 'badge-success' : 'badge-secondary'}`}>
                          {w.dutyStatus || 'offline'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </>
      )}

      {/* Bookings Section */}
      {section === 'bookings' && (
        <section className="section-card">
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '14px' }}>
            <input
              type="text"
              className="input-field"
              placeholder="Search booking code, service, customer or worker..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ maxWidth: '320px' }}
            />
            <select
              className="input-field"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={{ maxWidth: '200px' }}
            >
              <option value="ALL">All Statuses</option>
              <option value="SEARCHING">Searching</option>
              <option value="ASSIGNED">Assigned</option>
              <option value="EN_ROUTE">En Route</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="COMPLETED">Completed</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
            <button type="button" className="btn btn-primary btn-sm" onClick={loadSection}>Apply Filter</button>
          </div>
          {loading ? (
            <SkeletonTable rows={6} cols={5} />
          ) : bookings.length === 0 ? (
            <p style={{ color: '#64748b', fontSize: '0.88rem' }}>No bookings match your current city filters.</p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Service</th>
                    <th>Customer</th>
                    <th>Worker</th>
                    <th>Status</th>
                    <th>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {bookings.map((b) => (
                    <tr key={b.id}>
                      <td><strong>{b.bookingCode}</strong></td>
                      <td>{b.service?.name}</td>
                      <td>{b.customer?.fullName}</td>
                      <td>{b.assignedWorker ? `${b.assignedWorker.user?.fullName} (${b.assignedWorker.workerCode})` : '—'}</td>
                      <td><span className="badge badge-info">{b.status}</span></td>
                      <td>₹{b.totalAmount || 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Workers Section */}
      {section === 'workers' && (
        <section className="section-card">
          {loading ? (
            <SkeletonTable rows={6} cols={5} />
          ) : workers.length === 0 ? (
            <p style={{ color: '#64748b', fontSize: '0.88rem' }}>No workers found in this city.</p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Worker Code</th>
                    <th>Name</th>
                    <th>Skills &amp; Level</th>
                    <th>Duty</th>
                    <th>Completed</th>
                  </tr>
                </thead>
                <tbody>
                  {workers.map((w) => (
                    <tr key={w.id}>
                      <td><strong>{w.workerCode}</strong></td>
                      <td>
                        <div>{w.user?.fullName}</div>
                        <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{w.user?.email}</div>
                      </td>
                      <td>
                        {(w.approvedSkills || []).map((s) => `${s.skill?.name} (${s.currentLevel})`).join(', ') || 'Pending / Onboarding'}
                      </td>
                      <td>
                        <span className={`badge ${w.dutyStatus === 'online' ? 'badge-success' : 'badge-secondary'}`}>
                          {w.dutyStatus || 'offline'}
                        </span>
                      </td>
                      <td>{w.completedBookingsCount ?? 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Centre & Training Section */}
      {section === 'centre' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          <section className="section-card">
            <h2 style={{ fontSize: '1rem', fontWeight: 800, marginBottom: '12px' }}>
              <HiOutlineBuildingOffice2 /> Hubs in {scope?.city || 'Territory'}
            </h2>
            {loading ? (
              <SkeletonTable rows={3} cols={3} />
            ) : (centreData?.centres || []).length === 0 ? (
              <p style={{ color: '#64748b', fontSize: '0.86rem' }}>No centres listed for this city.</p>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '12px' }}>
                {(centreData?.centres || []).map((c) => (
                  <div key={c.id} style={{ padding: '14px', borderRadius: '12px', border: '1px solid #cbd5e1', background: '#f8fafc' }}>
                    <div style={{ fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <HiOutlineCheckCircle style={{ color: '#16a34a' }} />
                      {c.name}
                    </div>
                    <div style={{ fontSize: '0.8rem', color: '#475569', marginTop: '4px' }}>{c.address}</div>
                    <div style={{ fontSize: '0.76rem', color: '#1e40af', fontWeight: 700, marginTop: '6px' }}>
                      Daily Capacity: {c.dailyCapacity} trainees
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="section-card">
            <h2 style={{ fontSize: '1rem', fontWeight: 800, marginBottom: '12px' }}>
              Centre Rookie Enrollments ({(centreData?.enrollments || []).length})
            </h2>
            {(centreData?.enrollments || []).length === 0 ? (
              <p style={{ color: '#64748b', fontSize: '0.86rem' }}>No rookie training enrollments in this centre yet.</p>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Trainee</th>
                      <th>Skill</th>
                      <th>Centre</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(centreData?.enrollments || []).map((e) => (
                      <tr key={e.id}>
                        <td>{e.workerProfile?.user?.fullName} ({e.workerProfile?.workerCode})</td>
                        <td>{e.skill?.name}</td>
                        <td>{e.centre?.name || 'City Pool'}</td>
                        <td><span className="badge badge-info">{e.status}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Complaints Section */}
      {section === 'complaints' && (
        <section className="section-card">
          {loading ? (
            <SkeletonTable rows={5} cols={4} />
          ) : complaints.length === 0 ? (
            <p style={{ color: '#64748b', fontSize: '0.88rem' }}>No support complaints recorded in {scope?.city || 'this city'}.</p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Ticket</th>
                    <th>Subject</th>
                    <th>Booking</th>
                    <th>Priority</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {complaints.map((c) => (
                    <tr key={c.id}>
                      <td><strong>{c.complaintCode}</strong></td>
                      <td>{c.subject}</td>
                      <td>{c.booking?.bookingCode || 'General'}</td>
                      <td>{c.priority}</td>
                      <td><span className="badge badge-warning">{c.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
};

export default ManagerDashboard;
