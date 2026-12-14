import { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, useNavigate, useLocation } from 'react-router-dom';
import {
 HiOutlineBell,
 HiOutlineMagnifyingGlass,
 HiXMark,
 HiOutlineShieldCheck,
 HiOutlineWallet,
 HiOutlineCalendarDays,
 HiOutlineStar,
 HiOutlineUser,
 HiOutlineArrowRightOnRectangle,
 HiOutlineBolt,
 HiOutlineSparkles,
 HiOutlineSquares2X2,
 HiOutlineViewColumns,
 HiOutlineHome,
 HiOutlineMagnifyingGlass as HiSearch,
 HiBars3,
 HiXMark as HiClose,
 HiOutlineQrCode,
 HiOutlineChatBubbleLeftRight,
 HiOutlinePhone,
 HiCheckCircle,
 HiOutlineBriefcase,
 HiOutlineChartBar,
 HiOutlineDocumentText,
 HiOutlineUsers,
 HiOutlineBuildingOffice2,
} from 'react-icons/hi2';
import LanguageToggle from './LanguageToggle';
import WorkerVerifyModal from './WorkerVerifyModal';
import { getSession, logoutSession } from '../utils/authSession';
import { getWorkerCategory } from '../utils/workerCategoryHelper';
import {
  fetchWorkerNotifications,
  getWorkerSession,
  markAllWorkerNotificationsRead,
  markWorkerNotificationRead,
  setWorkerSession,
  updateDutyStatus,
} from '../pages/worker/workerApi';
import {
  connectRealtime,
  playAlertSound,
  subscribeRealtimeEvent,
  triggerAlertVibration,
} from '../utils/realtimeClient';
import { getSmartBrowserLocation } from '../utils/geolocationHelper';
import { fetchAdminBookings, fetchCustomerBookings, fetchMySubscription } from '../utils/bookingApi';
import './DashboardNavbar.css';

export const customerTopNavLinks = [
  {
    path: '/customer',
    label: 'Dashboard',
    shortLabel: 'Home',
    icon: <HiOutlineHome />,
    end: true,
  },
  {
    path: '/customer/services',
    label: 'Browse Services',
    shortLabel: 'Services',
    icon: <HiSearch />,
    end: false,
  },
  {
    path: '/customer/general-services',
    label: 'General Services',
    shortLabel: 'General',
    icon: <HiOutlineSquares2X2 />,
    end: false,
  },
  {
    path: '/customer/events',
    label: 'Events Hub',
    shortLabel: 'Events',
    icon: <HiOutlineSparkles />,
    end: false,
  },
  {
    path: '/customer/emergency',
    label: 'Emergency 24/7',
    shortLabel: 'Emergency',
    icon: <HiOutlineBolt />,
    end: false,
    isEmergency: true,
  },
];

export const CustomerBottomNav = () => (
  <nav className="sc-bottom-nav" aria-label="Mobile bottom navigation">
    {customerTopNavLinks.map((link) => (
      <NavLink
        key={link.path}
        to={link.path}
        end={link.end}
        title={link.label}
        aria-label={link.label}
        className={({ isActive }) =>
          `sc-bottom-nav-link${isActive ? ' sc-bottom-nav-link--active' : ''}${link.isEmergency ? ' sc-bottom-nav-link--emergency' : ''}`
        }
      >
        <span className="sc-bottom-nav-icon">{link.icon}</span>
        <span className="sc-bottom-nav-label">{link.shortLabel}</span>
      </NavLink>
    ))}
  </nav>
);

const panelBottomNavMap = {
  worker: [
    { path: '/worker', label: 'Home', icon: <HiOutlineHome />, end: true },
    { path: '/worker/jobs', label: 'Jobs', icon: <HiOutlineBriefcase />, end: false },
    { path: '/worker/schedule', label: 'Schedule', icon: <HiOutlineCalendarDays />, end: false },
    { path: '/worker/earnings', label: 'Earnings', icon: <HiOutlineWallet />, end: false },
  ],
  manager: [
    { path: '/manager', label: 'Home', icon: <HiOutlineHome />, end: true },
    { path: '/manager/bookings', label: 'Bookings', icon: <HiOutlineCalendarDays />, end: false },
    { path: '/manager/workers', label: 'Workers', icon: <HiOutlineUsers />, end: false },
    { path: '/manager/centre', label: 'Centre', icon: <HiOutlineBuildingOffice2 />, end: false },
  ],
  admin: [
    { path: '/admin', label: 'Home', icon: <HiOutlineHome />, end: true },
    { path: '/admin/bookings', label: 'Bookings', icon: <HiOutlineCalendarDays />, end: false },
    { path: '/admin/workers', label: 'Workers', icon: <HiOutlineUsers />, end: false },
    { path: '/admin/analytics', label: 'Analytics', icon: <HiOutlineChartBar />, end: false },
  ],
  b2b: [
    { path: '/b2b', label: 'Home', icon: <HiOutlineHome />, end: true },
    { path: '/b2b/services', label: 'Services', icon: <HiSearch />, end: false },
    { path: '/b2b/contracts', label: 'Contracts', icon: <HiOutlineDocumentText />, end: false },
    { path: '/b2b/invoices', label: 'Invoices', icon: <HiOutlineWallet />, end: false },
  ],
};

export const PanelBottomNav = ({ panel, onOpenMenu }) => {
  const items = panelBottomNavMap[panel];
  if (!items) return null;
  return (
    <nav className="sc-bottom-nav" aria-label="Panel mobile navigation">
      {items.map((item) => (
        <NavLink
          key={item.path}
          to={item.path}
          end={item.end}
          title={item.label}
          aria-label={item.label}
          className={({ isActive }) =>
            `sc-bottom-nav-link${isActive ? ' sc-bottom-nav-link--active' : ''}`
          }
        >
          <span className="sc-bottom-nav-icon">{item.icon}</span>
          <span className="sc-bottom-nav-label">{item.label}</span>
        </NavLink>
      ))}
      <button
        type="button"
        onClick={onOpenMenu}
        aria-label="Open full panel menu"
        title="More menu"
        className="sc-bottom-nav-link sc-bottom-nav-btn"
      >
        <span className="sc-bottom-nav-icon"><HiBars3 /></span>
        <span className="sc-bottom-nav-label">Menu</span>
      </button>
    </nav>
  );
};

const DashboardNavbar = ({ panel, hasSidebar = true, isDrawerOpen = false, onToggleDrawer, hamburgerBtnRef, onOpenSearch }) => {
 const { t } = useTranslation();
 const session = getSession();
 const workerSession = getWorkerSession();
 const sessionUser = panel === 'worker' ? (workerSession?.user || session?.user) : session?.user;
 const workerCategory = panel === 'worker' ? getWorkerCategory(sessionUser) : null;

 const [canToggleDuty, setCanToggleDuty] = useState(() =>
   panel === 'worker' && Boolean(sessionUser?.workerAccess?.canAccessJobRequests)
 );
 const [dutyStatus, setDutyStatus] = useState(() => {
   return workerSession?.user?.dutyStatus || sessionUser?.dutyStatus || 'offline';
 });
 const [dutyLoading, setDutyLoading] = useState(false);
 const [showDutyMenu, setShowDutyMenu] = useState(false);
 const dutyMenuRef = useRef(null);

 const [notifications, setNotifications] = useState([]);
 const [showNotifDropdown, setShowNotifDropdown] = useState(false);
 const [showToast, setShowToast] = useState(false);
 const [latestToast, setLatestToast] = useState(null);
 const [isProfileOpen, setIsProfileOpen] = useState(false);
 const [isVerifyModalOpen, setIsVerifyModalOpen] = useState(false);
 const [customerPlan, setCustomerPlan] = useState(null);
 const [activeCallRequests, setActiveCallRequests] = useState([]); // For worker panel
 const dropdownRef = useRef(null);
 const notifRef = useRef(null);
 const toastTimerRef = useRef(null);
 const lastDutyNotifRef = useRef({ status: null, ts: 0 });
 const navigate = useNavigate();
  const location = useLocation();
  const navRef = useRef(null);
  const [indicatorStyle, setIndicatorStyle] = useState({ left: 0, width: 0, opacity: 0 });
  const [isNavigating, setIsNavigating] = useState(false);

  useEffect(() => {
    setIsNavigating(true);
    const navTimer = setTimeout(() => setIsNavigating(false), 320);

    const updateIndicator = () => {
      if (!navRef.current) return;
      const activeLink = navRef.current.querySelector('.customer-top-nav-link--active');
      if (activeLink) {
        const navRect = navRef.current.getBoundingClientRect();
        const linkRect = activeLink.getBoundingClientRect();
        setIndicatorStyle({
          left: linkRect.left - navRect.left,
          width: linkRect.width,
          opacity: 1,
        });
      } else {
        setIndicatorStyle((prev) => ({ ...prev, opacity: 0 }));
      }
    };

    updateIndicator();
    const animId = requestAnimationFrame(updateIndicator);
    const timeoutId = setTimeout(updateIndicator, 40);

    window.addEventListener('resize', updateIndicator);
    return () => {
      clearTimeout(navTimer);
      cancelAnimationFrame(animId);
      clearTimeout(timeoutId);
      window.removeEventListener('resize', updateIndicator);
    };
  }, [location.pathname]);

 const unreadCount = notifications.filter((n) => !n.read).length;

 const buildDutyNotification = (statusValue) => {
  const s = String(statusValue || '').toLowerCase();
  if (s === 'online') {
    return {
      id: `duty_online_${Date.now()}`,
      title: 'You are online',
      message: 'Worker is now online and ready to receive job requests.',
      type: 'duty_online',
      targetRole: 'worker',
      skipInbox: true,
      date: new Date().toLocaleString('en-IN'),
    };
  }
  if (s === 'paused') {
    return {
      id: `duty_paused_${Date.now()}`,
      title: 'Pause',
      message: 'Pause',
      type: 'duty_paused',
      targetRole: 'worker',
      skipInbox: true,
      date: new Date().toLocaleString('en-IN'),
    };
  }
  return {
    id: `duty_offline_${Date.now()}`,
    title: 'You are offline',
    message: 'Worker is now offline. New job dispatches are turned off.',
    type: 'duty_offline',
    targetRole: 'worker',
    skipInbox: true,
    date: new Date().toLocaleString('en-IN'),
  };
 };

  const pushLiveNotification = (notif) => {
    const id = notif.id || `${notif.type || 'notif'}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const normalized = {
      id,
      title: notif.title || 'Update',
      message: notif.message || '',
      type: notif.type || 'info',
      read: Boolean(notif.isRead ?? notif.read),
      date: notif.createdAt ? new Date(notif.createdAt).toLocaleString('en-IN') : notif.date || new Date().toLocaleString('en-IN'),
    };
    setNotifications((prev) => {
      if (prev.some((x) => x.id === normalized.id)) return prev;
      return [normalized, ...prev].slice(0, 40);
    });
    if (!normalized.read) {
      setLatestToast(normalized);
      setShowToast(true);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => setShowToast(false), 5500);
    }
  };

  // Load persisted notifications + subscribe to live Socket.IO notifications
  useEffect(() => {
    const token = workerSession?.token || session?.token;
    if (!token) return undefined;

    if (panel === 'worker') {
      fetchWorkerNotifications(token)
        .then((list) => {
          setNotifications(
            (list || []).map((n) => ({
              id: n.id,
              title: n.title,
              message: n.message,
              type: n.type || 'info',
              read: Boolean(n.isRead),
              date: new Date(n.createdAt).toLocaleString('en-IN'),
            }))
          );
        })
        .catch(() => {});
    } else if (panel === 'customer' || panel === 'b2b') {
      fetchMySubscription()
        .then((d) => setCustomerPlan(d?.activePlan || null))
        .catch(() => {});
      fetchCustomerBookings({ limit: 6, summary: true })
        .then((list) => {
          const recent = (list || []).slice(0, 6).map((b) => ({
            id: `bk-${b.id}`,
            title: `${b.service?.name || 'Booking'} (${b.status})`,
            message: `${b.bookingCode} · ${b.assignedWorker?.user?.fullName || b.city}`,
            type: 'booking',
            read: true,
            date: new Date(b.updatedAt || b.createdAt).toLocaleString('en-IN'),
          }));
          setNotifications(recent);
        })
        .catch(() => {});
    } else if (panel === 'admin') {
      fetchAdminBookings({ limit: 8, summary: true })
        .then((list) => {
          const recent = (list || []).slice(0, 6).map((b) => ({
            id: `admbk-${b.id}`,
            title: `${b.bookingCode} · ${b.status}`,
            message: `${b.service?.name || 'Service'} — ${b.customer?.fullName || ''}`,
            type: 'booking',
            read: true,
            date: new Date(b.updatedAt || b.createdAt).toLocaleString('en-IN'),
          }));
          setNotifications(recent);
        })
        .catch(() => {});
    } else if (panel === 'manager') {
      Promise.all([
        fetch('/api/manager/notifications', {
          headers: { Authorization: `Bearer ${token}` },
        }).then((r) => (r.ok ? r.json() : null)),
        fetch('/api/manager/bookings', {
          headers: { Authorization: `Bearer ${token}` },
        }).then((r) => (r.ok ? r.json() : null)),
      ])
        .then(([notifData, bkData]) => {
          const notifItems = (notifData?.notifications || []).slice(0, 10).map((n) => ({
            id: n.id,
            title: n.title,
            message: n.message,
            type: n.type === 'ROOKIE_TRAINING_REQUEST' ? 'important' : 'info',
            read: Boolean(n.isRead),
            date: new Date(n.createdAt).toLocaleString('en-IN'),
          }));
          const bkItems = (bkData?.bookings || []).slice(0, 4).map((b) => ({
            id: `mgrbk-${b.id}`,
            title: `${b.bookingCode} · ${b.status}`,
            message: `${b.service?.name || 'Service'} (${b.city})`,
            type: 'booking',
            read: true,
            date: new Date(b.createdAt).toLocaleString('en-IN'),
          }));
          setNotifications([...notifItems, ...bkItems].slice(0, 15));
        })
        .catch(() => {});
    }

    connectRealtime();
    const unsubs = [
      subscribeRealtimeEvent('notification:new', (p) => {
        pushLiveNotification({
          id: p?.notificationId || p?.id,
          title: p?.title || 'Notification',
          message: p?.message || '',
          type: p?.priority || 'info',
          read: false,
        });
        playAlertSound(p?.priority === 'URGENT' ? 'URGENT' : 'NORMAL');
        triggerAlertVibration(p?.priority || 'NORMAL');
      }),
      subscribeRealtimeEvent('booking:status_updated', (p) => {
        pushLiveNotification({
          title: p?.title || `Booking Status: ${p?.status || 'Updated'}`,
          message: p?.message || `Booking ${p?.bookingCode || ''} moved to ${p?.status || 'new stage'}`,
          type: 'booking',
          read: false,
        });
        playAlertSound('NORMAL');
      }),
      subscribeRealtimeEvent('booking:otp_ready', (p) => {
        pushLiveNotification({
          title: 'Service OTP Ready',
          message: p?.otp ? `Share OTP ${p.otp} when technician starts.` : 'Technician arrived — OTP ready in My Bookings.',
          type: 'important',
          read: false,
        });
        playAlertSound('URGENT');
      }),
      subscribeRealtimeEvent('booking:quote_received', (p) => {
        pushLiveNotification({
          title: `Extra-Work Quote v${p?.version || 1}`,
          message: p?.reason ? `${p.reason} (+₹${p.extraAmount || 0})` : 'Review pending quotation in My Bookings.',
          type: 'warning',
          read: false,
        });
        playAlertSound('URGENT');
      }),
    ];

    return () => unsubs.forEach((u) => u());
  }, [panel, session?.token, workerSession?.token]);

  // Keep customer subscription badge synced when plan is switched
  useEffect(() => {
    if (panel !== 'customer' && panel !== 'b2b') return undefined;
    const onSubUpdated = (e) => {
      if (e.detail?.activePlan) {
        setCustomerPlan(e.detail.activePlan);
      } else {
        fetchMySubscription()
          .then((d) => setCustomerPlan(d?.activePlan || null))
          .catch(() => {});
      }
    };
    window.addEventListener('servecircle:subscription-updated', onSubUpdated);
    return () => window.removeEventListener('servecircle:subscription-updated', onSubUpdated);
  }, [panel]);

  // Listen to external duty changes (e.g. from WorkerDutySwitch on dashboard or jobs page)
  useEffect(() => {
    const handleExternalDutyChange = (e) => {
      if (e.detail?.dutyStatus) {
        const nextStatus = e.detail.dutyStatus.toLowerCase();
        if (nextStatus !== dutyStatus.toLowerCase()) {
          setDutyStatus(nextStatus);
        }
        if (panel === 'worker') {
          const now = Date.now();
          const alreadyNotified =
            lastDutyNotifRef.current.status === nextStatus &&
            now - lastDutyNotifRef.current.ts < 1500;
          if (!alreadyNotified) {
            lastDutyNotifRef.current = { status: nextStatus, ts: now };
            pushLiveNotification(buildDutyNotification(nextStatus));
          }
        }
      }
    };
    window.addEventListener('servecircle:duty-changed', handleExternalDutyChange);
    const handleProfileRefreshed = (e) => {
      if (panel === 'worker') {
        const refreshedUser = e.detail?.user || getWorkerSession()?.user;
        setCanToggleDuty(Boolean(refreshedUser?.workerAccess?.canAccessJobRequests));
        if (refreshedUser?.dutyStatus) {
          setDutyStatus(String(refreshedUser.dutyStatus).toLowerCase());
        }
      }
    };
    window.addEventListener('servecircle:worker-profile-refreshed', handleProfileRefreshed);
    return () => {
      window.removeEventListener('servecircle:duty-changed', handleExternalDutyChange);
      window.removeEventListener('servecircle:worker-profile-refreshed', handleProfileRefreshed);
    };
  }, [dutyStatus, panel]);

  const handleDutyToggle = async (targetStatus) => {
    if (!canToggleDuty || dutyLoading || dutyStatus === targetStatus) {
      setShowDutyMenu(false);
      return;
    }
    const token = workerSession?.token || session?.token;
    setDutyLoading(true);
    setShowDutyMenu(false);
    try {
      let coords = {};
      let isCoarseLocation = false;
      if (targetStatus === 'online' && panel === 'worker') {
        try {
          const loc = await getSmartBrowserLocation();
          isCoarseLocation = typeof loc.accuracyMeters === 'number' && loc.accuracyMeters > 1000;
          coords = {
            latitude: loc.latitude,
            longitude: loc.longitude,
            accuracyMeters: loc.accuracyMeters,
            locationPermissionState: 'granted',
            ...(isCoarseLocation ? { isReadyToGo: false } : {}),
          };
        } catch (geoErr) {
          const perm = geoErr?.permState || 'unavailable';
          if (token) {
            updateDutyStatus(token, { dutyStatus: 'offline', locationPermissionState: perm }).catch(() => {});
          }
          throw geoErr;
        }
      }
      if (token && panel === 'worker') {
        await updateDutyStatus(token, { dutyStatus: targetStatus, ...coords });
      }
      setDutyStatus(targetStatus);
      if (targetStatus === 'online' && isCoarseLocation) {
        pushLiveNotification({
          title: 'Duty ON (ADVANCE & B2B Ready)',
          message: 'Desktop/Wi-Fi location is coarse for instant FAST radar, so ADVANCE & B2B jobs are active.',
          type: 'info',
          read: false,
        });
      }
      const nextUser = {
        ...(workerSession?.user || session?.user || {}),
        dutyStatus: targetStatus,
      };
      if (workerSession) {
        setWorkerSession({ ...workerSession, user: nextUser });
      }
      window.dispatchEvent(
        new CustomEvent('servecircle:duty-changed', {
          detail: { dutyStatus: targetStatus, user: nextUser },
        })
      );
    } catch (err) {
      pushLiveNotification({
        title: 'Duty Status Blocked',
        message: err.message || 'Could not update duty status',
        type: 'warning',
        read: false,
      });
    } finally {
      setDutyLoading(false);
    }
  };

  const markAllRead = (e) => {
    if (e) e.stopPropagation();
    const token = workerSession?.token || session?.token;
    if (panel === 'worker' && token) {
      markAllWorkerNotificationsRead(token).catch(() => {});
    } else if (panel === 'manager' && token) {
      fetch('/api/manager/notifications/read-all', {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  const markOneRead = (id, e) => {
    if (e) e.stopPropagation();
    if (!id) return;
    const token = workerSession?.token || session?.token;
    if (panel === 'worker' && token && !String(id).startsWith('duty_') && !String(id).startsWith('bk-')) {
      markWorkerNotificationRead(token, id).catch(() => {});
    }
    setNotifications((prev) =>
      prev.map((n) => (n.id === id || n._id === id ? { ...n, read: true } : n))
    );
  };

  const dismissNotif = (id, e) => {
    if (e) e.stopPropagation();
    if (!id) return;
    setNotifications((prev) => prev.filter((n) => n.id !== id && n._id !== id));
    if (latestToast && (latestToast.id === id || latestToast._id === id)) {
      setShowToast(false);
    }
  };

  const directCallCustomer = () => {};
  const acceptCallRequest = async () => {};

 // Click outside to close dropdowns
 useEffect(() => {
 const handleClickOutside = (event) => {
 if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
 setIsProfileOpen(false);
 }
 if (notifRef.current && !notifRef.current.contains(event.target)) {
 setShowNotifDropdown(false);
 }
 if (dutyMenuRef.current && !dutyMenuRef.current.contains(event.target)) {
 setShowDutyMenu(false);
 }
 };
 document.addEventListener('mousedown', handleClickOutside);
 return () => {
 document.removeEventListener('mousedown', handleClickOutside);
 };
 }, []);

 const getProfileInitials = () => {
 if (sessionUser?.name) {
 return sessionUser.name
 .split(' ')
 .map((n) => n[0])
 .join('')
 .toUpperCase()
 .slice(0, 2);
 }
 if (panel === 'admin') return 'A';
 if (panel === 'manager') return 'MG';
 if (panel === 'worker') return 'R'; // Ramesh
 if (panel === 'b2b') return 'G'; // Green Valley
 return 'R'; // Rudra
 };

 const getUserDetails = () => {
 if (sessionUser?.name && sessionUser?.email) {
 return { name: sessionUser.name, email: sessionUser.email };
 }
 switch (panel) {
 case 'admin':
 return { name: 'System Admin', email: 'admin@servecircle.in' };
 case 'manager':
 return { name: 'City / Hub Manager', email: 'manager@gmail.com' };
 case 'worker':
 return { name: 'Ramesh Kumar', email: 'ramesh@test.com' };
 case 'b2b':
 return { name: 'Green Valley Manager', email: 'gv@test.com' };
 default:
 return { name: 'Rudra Shah', email: 'rudra@test.com' };
 }
 };

 const user = getUserDetails();

 // Notification type → color mapping
 const notifTypeColor = {
 alert: '#ef4444',
 broadcast: '#3b82f6',
 system: '#8b5cf6',
 booking_update: '#f59e0b',
 booking_confirmed: '#2563eb',
 booking_request: '#10b981',
 booking_accepted: '#10b981',
 worker_enroute: '#0ea5e9',
 worker_arrived: '#f59e0b',
 otp_verified: '#10b981',
 photo_uploaded: '#6366f1',
 service_started: '#2563eb',
 quote_received: '#f59e0b',
 quote_decided: '#8b5cf6',
 booking_completed: '#059669',
 duty_online: '#16a34a',
 duty_offline: '#64748b',
 duty_paused: '#d97706',
 call_request: '#10b981',
 call_accepted: '#10b981',
 promotion: '#ec4899',
 default: '#6b7280',
 };

 // Notification type → icon mapping
 const notifTypeIcon = {
 alert: '⚠️',
 broadcast: '📢',
 system: '⚙️',
 booking_update: '📅',
 booking_confirmed: '✅',
 booking_request: '⚡',
 booking_accepted: '🤝',
 worker_enroute: '🚗',
 worker_arrived: '📍',
 otp_verified: '🔐',
 photo_uploaded: '📸',
 service_started: '🔧',
 quote_received: '📋',
 quote_decided: '💬',
 booking_completed: '🎉',
 duty_online: '🟢',
 duty_offline: '⚫',
 duty_paused: '⏸️',
 call_request: '📞',
 call_accepted: '✅',
 promotion: '✨',
 default: '🔔',
 };

  const getNotifIcon = (type) => {
    switch (type) {
      case 'call_request': return <HiOutlinePhone size={18} />;
      case 'call_accepted': return <HiCheckCircle size={18} />;
      case 'booking_update': return <HiOutlineCalendarDays size={18} />;
      case 'promotion': return <HiOutlineSparkles size={18} />;
      case 'system': return <HiOutlineBolt size={18} />;
      default: return <HiOutlineBell size={18} />;
    }
  };

  return (
    <header className="dash-navbar">
      {/* Top route progress loading bar */}
      {isNavigating && <div className="top-route-loader-bar" />}
      {/* ===== HAMBURGER (Only on panels/routes with a sidebar) + BRAND LOGO ===== */}
      <div className="dash-navbar-left">
        {hasSidebar && (
          <button
            ref={hamburgerBtnRef}
            type="button"
            className="dash-icon-btn dash-hamburger-btn"
            onClick={onToggleDrawer}
            aria-label={isDrawerOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={isDrawerOpen}
            aria-controls="sc-sidebar-drawer"
          >
            {isDrawerOpen ? <HiClose /> : <HiBars3 />}
          </button>
        )}
        <NavLink to={panel === 'customer' ? '/customer' : `/${panel}`} className="dash-brand">
          <div className="dash-brand-icon">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v10" />
              <path d="M8 12h8" />
            </svg>
          </div>
          <span className="dash-brand-text">ServeCircle</span>
        </NavLink>
      </div>

      {/* ===== CUSTOMER TOP NAV (top on tablet/laptop/desktop, bottom bar on phone) ===== */}
      {panel === 'customer' && (
        <nav className="customer-top-nav" ref={navRef} aria-label="Primary customer navigation">
          {/* Sliding Squircle Background Pill */}
          <span
            className="customer-top-nav-indicator"
            style={{
              transform: `translateX(${indicatorStyle.left}px)`,
              width: `${indicatorStyle.width}px`,
              opacity: indicatorStyle.opacity,
            }}
            aria-hidden="true"
          />
          {customerTopNavLinks.map((link) => (
            <NavLink
              key={link.path}
              to={link.path}
              end={link.end}
              title={link.label}
              aria-label={link.label}
              className={({ isActive }) =>
                `customer-top-nav-link${isActive ? ' customer-top-nav-link--active' : ''}${link.isEmergency ? ' customer-top-nav-link--emergency' : ''}`
              }
            >
              <span className="customer-top-nav-icon">{link.icon}</span>
              <span className="customer-top-nav-label">{link.label}</span>
              <span className="customer-top-nav-label-short">{link.shortLabel}</span>
            </NavLink>
          ))}
        </nav>
      )}

      {/* ===== NON-CUSTOMER PANEL TITLE ===== */}
      {panel !== 'customer' && (
        <div className="dash-panel-title">
          <span className="dash-panel-badge">{panel}</span>
          <span className="dash-panel-label">
            {panel === 'worker' ? 'Worker Panel' : panel === 'admin' ? 'Admin Dashboard' : 'B2B Client Portal'}
          </span>
        </div>
      )}

      {/* ===== RIGHT ACTIONS ===== */}
      <div className="dash-navbar-actions">

        {/* Worker Instant Duty Switch in Header (Unlocked only for Junior / Senior pros) */}
        {panel === 'worker' && canToggleDuty && (
          <div className="dash-duty-wrap" style={{ display: 'flex', alignItems: 'center', gap: '10px', marginRight: '8px' }}>
            <span className="dash-duty-label" style={{
              fontSize: '0.78rem',
              fontWeight: 700,
              color: dutyStatus === 'online' ? '#1d4ed8' : dutyStatus === 'paused' ? '#b45309' : '#475569',
              letterSpacing: '0.01em',
              whiteSpace: 'nowrap',
            }}>
              {dutyLoading ? 'Updating...' : dutyStatus === 'online' ? 'Duty ON' : dutyStatus === 'paused' ? 'Paused' : 'Duty OFF'}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={dutyStatus === 'online'}
              aria-label={dutyStatus === 'online' ? 'Turn duty off' : 'Turn duty on'}
              className={`toggle ${dutyStatus === 'online' ? 'on' : ''}`}
              onClick={() => handleDutyToggle(dutyStatus === 'online' ? 'offline' : 'online')}
              disabled={dutyLoading}
              title="Click to toggle Online/Offline duty"
              style={{
                position: 'relative',
                width: '62px',
                height: '32px',
                borderRadius: '9999px',
                border: dutyStatus === 'online' ? '1.5px solid #2563eb' : '1.5px solid #93c5fd',
                opacity: dutyLoading ? 0.65 : 1,
                background: dutyStatus === 'online'
                  ? 'linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)'
                  : '#eff6ff',
                boxShadow: dutyStatus === 'online'
                  ? '0 4px 14px rgba(37, 99, 235, 0.36), inset 0 1px 1px rgba(255,255,255,0.28)'
                  : 'inset 0 2px 4px rgba(37, 99, 235, 0.12)',
              }}
            >
              <span
                className="knob"
                style={{
                  position: 'absolute',
                  display: 'block',
                  width: '24px',
                  height: '24px',
                  top: '2.5px',
                  left: '3px',
                  borderRadius: '50%',
                  transform: dutyStatus === 'online' ? 'translateX(29px)' : 'translateX(0)',
                  background: dutyStatus === 'online'
                    ? '#ffffff'
                    : 'linear-gradient(135deg, #60a5fa 0%, #2563eb 100%)',
                  boxShadow: dutyStatus === 'online'
                    ? '0 3px 10px rgba(15, 23, 42, 0.25)'
                    : '0 3px 10px rgba(37, 99, 235, 0.35)',
                }}
              />
            </button>
          </div>
        )}

        {panel === 'admin' && (
          <div className="admin-filter-pill">
            <span>Last 30 Days</span>
            <span style={{ fontSize: '0.7rem' }}>⌵</span>
          </div>
        )}

        {panel === 'customer' && onOpenSearch && (
          <button
            type="button"
            className="dash-icon-btn dash-search-trigger"
            onClick={onOpenSearch}
            aria-label="Search services"
            title="Search services"
          >
            <HiOutlineMagnifyingGlass />
          </button>
        )}

        {/* ── Notification Bell with Dropdown / Mobile Bottom Sheet ── */}
 <div className="dash-notif-container" ref={notifRef} style={{ position: 'relative' }}>
 <button
 className="dash-icon-btn"
 aria-label={t('common.notifications')}
 aria-expanded={showNotifDropdown}
 onClick={() => {
   setIsProfileOpen(false);
   setShowNotifDropdown((prev) => !prev);
 }}
 style={{ position: 'relative' }}
 >
 <HiOutlineBell />
 {unreadCount > 0 && (
 <span
 className="notif-badge"
 style={{
 position: 'absolute',
 top: '-4px',
 right: '-4px',
 background: '#ef4444',
 color: 'white',
 borderRadius: '50%',
 width: unreadCount > 9 ? '20px' : '18px',
 height: '18px',
 fontSize: '0.65rem',
 fontWeight: 800,
 display: 'flex',
 alignItems: 'center',
 justifyContent: 'center',
 border: '2px solid white',
 lineHeight: 1,
 }}
 >
 {unreadCount > 99 ? '99+' : unreadCount}
 </span>
 )}
 </button>

 {/* Notification Dropdown / Phone Bottom Sheet */}
 {showNotifDropdown && (
 <>
 <div className="sc-sheet-backdrop" aria-hidden="true" onClick={() => setShowNotifDropdown(false)} />
 <div
 className="notif-dropdown animate-fade-in"
 role="dialog"
 aria-label="Notifications"
 style={{
 position: 'absolute',
 top: 'calc(100% + 8px)',
 right: 0,
 width: '360px',
 maxHeight: '480px',
 overflowY: 'auto',
 background: 'white',
 borderRadius: '16px',
 boxShadow: '0 20px 60px rgba(0,0,0,0.15)',
 border: '1px solid #e5e7eb',
 zIndex: 9998,
 }}
 >
 {/* Header */}
 <div
 style={{
 padding: '16px 16px 12px',
 borderBottom: '1px solid #f3f4f6',
 display: 'flex',
 justifyContent: 'space-between',
 alignItems: 'center',
 position: 'sticky',
 top: 0,
 background: 'white',
 borderRadius: '16px 16px 0 0',
 zIndex: 1,
 }}
 >
 <div>
 <h4 style={{ fontSize: '0.95rem', fontWeight: 700, color: '#111827', margin: 0 }}>
 Notifications
 </h4>
 {unreadCount > 0 && (
 <span style={{ fontSize: '0.75rem', color: '#6b7280' }}>
 {unreadCount} new
 </span>
 )}
 </div>
 <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
 {notifications.length > 0 && (
 <button
 onClick={markAllRead}
 style={{
 fontSize: '0.75rem',
 color: '#3b7dc1',
 background: 'none',
 border: 'none',
 cursor: 'pointer',
 fontWeight: 600,
 }}
 >
 Mark all read
 </button>
 )}
 <button
 onClick={() => setShowNotifDropdown(false)}
 style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af', fontSize: '1.1rem', padding: '2px' }}
 >
 <HiXMark />
 </button>
 </div>
 </div>

 {/* Notification List */}
 {notifications.length === 0 ? (
 <div
 style={{
 padding: '40px 20px',
 textAlign: 'center',
 color: '#9ca3af',
 }}
 >
 <HiOutlineBell style={{ fontSize: '2.5rem', marginBottom: '8px', display: 'block', margin: '0 auto 12px' }} />
 <p style={{ fontSize: '0.875rem', fontWeight: 600, color: '#6b7280', margin: 0 }}>
 No notifications yet
 </p>
 <p style={{ fontSize: '0.78rem', color: '#9ca3af', marginTop: '4px' }}>
 You'll see updates here in real-time
 </p>
 </div>
 ) : (
 <div>
 {notifications.map((notif) => {
 const color = notifTypeColor[notif.type] || notifTypeColor.default;
 
 return (
 <div
 key={notif.id}
 style={{
 padding: '12px 16px',
 borderBottom: '1px solid #f9fafb',
 background: notif.read ? 'white' : '#f0f9ff',
 display: 'flex',
 gap: '12px',
 alignItems: 'flex-start',
 transition: 'background 0.2s',
 }}
 >
 <div
 style={{
 width: '36px',
 height: '36px',
 borderRadius: '50%',
 background: `${color}18`,
 display: 'flex',
 alignItems: 'center',
 justifyContent: 'center',
 fontSize: '1rem',
 flexShrink: 0,
 marginTop: '2px',
 }}
 >
 {getNotifIcon(notif.type)}
 </div>
 <div style={{ flex: 1, minWidth: 0 }}>
 <p
 style={{
 fontSize: '0.82rem',
 fontWeight: notif.read ? 600 : 700,
 color: '#111827',
 margin: '0 0 2px',
 lineHeight: 1.3,
 }}
 >
 {notif.title}
 </p>
 <p
 style={{
 fontSize: '0.78rem',
 color: '#6b7280',
 margin: '0 0 6px',
 lineHeight: 1.4,
 wordBreak: 'break-word',
 }}
 >
 {notif.message}
 </p>

                    {/* Call buttons removed in UI-only mode */}
                    {/* Direct Call & Accept buttons for call notifications (worker panel) */}
 {panel === 'worker' && (notif.type === 'call_request' || notif.type === 'call_accepted' || notif.phone) && (
 <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '4px', marginBottom: '6px' }}>
 {notif.phone && (
 <a
 href={`tel:${notif.phone}`}
 onClick={(e) => {
 e.preventDefault();
 directCallCustomer(notif.phone, notif.customerName, notif);
 }}
 style={{
 display: 'inline-flex',
 alignItems: 'center',
 gap: '5px',
 background: '#2563eb',
 color: 'white',
 borderRadius: '8px',
 padding: '5px 10px',
 fontSize: '0.74rem',
 fontWeight: 800,
 textDecoration: 'none',
 cursor: 'pointer',
 }}
 >
 <HiOutlinePhone style={{ fontSize: '0.85rem' }} />
 Call +91 {notif.phone}
 </a>
 )}
 {notif.canAccept && notif.type === 'call_request' && !notif.accepted && (
 <button
 type="button"
 onClick={() => acceptCallRequest(notif.requestId, notif.phone, notif)}
 style={{
 display: 'inline-flex',
 alignItems: 'center',
 gap: '5px',
 background: 'linear-gradient(135deg, #10b981, #059669)',
 color: 'white',
 border: 'none',
 borderRadius: '8px',
 padding: '5px 10px',
 fontSize: '0.74rem',
 fontWeight: 700,
 cursor: 'pointer',
 }}
 >
 <HiCheckCircle style={{ fontSize: '0.9rem' }} />
 Accept
 </button>
 )}
 </div>
 )}

 <span style={{ fontSize: '0.72rem', color: '#9ca3af' }}>
 {notif.date}
 </span>
 </div>

 {/* Dismiss & Read Actions */}
 <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flexShrink: 0 }}>
 <button
 type="button"
 onClick={(e) => dismissNotif(notif.id || notif._id, e)}
 title="Dismiss notification"
 style={{
 background: 'transparent',
 border: 'none',
 color: '#9ca3af',
 cursor: 'pointer',
 padding: '2px',
 fontSize: '0.95rem',
 lineHeight: 1,
 }}
 >
 <HiXMark />
 </button>
 {!notif.read && (
 <button
 type="button"
 onClick={(e) => markOneRead(notif.id || notif._id, e)}
 title="Mark as read"
 style={{
 background: 'transparent',
 border: 'none',
 color: '#3b7dc1',
 cursor: 'pointer',
 padding: '2px',
 fontSize: '0.95rem',
 lineHeight: 1,
 }}
 >
 <HiCheckCircle />
 </button>
 )}
 </div>
 </div>
 );
 })}
 </div>
 )}
 </div>
 </>
 )}
 </div>

 {/* Profile Dropdown / Phone Bottom Sheet */}
 <div className="dash-profile-container" ref={dropdownRef}>
 <button
 className={`dash-avatar-btn${panel === 'customer' ? ' dash-customer-profile-chip' : ''}`}
 onClick={() => {
   setShowNotifDropdown(false);
   setIsProfileOpen((prev) => !prev);
 }}
 aria-label="Toggle profile menu"
 aria-expanded={isProfileOpen}
 >
 <div className={`dash-avatar${panel === 'customer' ? ' dash-avatar-square' : ''}`} style={{ overflow: 'hidden' }}>
 {sessionUser?.avatarUrl ? (
   <img src={sessionUser.avatarUrl} alt={user.name} style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'inherit' }} />
 ) : (
   <span>{getProfileInitials()}</span>
 )}
 </div>
 {panel === 'customer' && (
   <div className="dash-chip-meta">
     <span className="dash-chip-name">{user.name}</span>
     <span className="dash-chip-plan">
       {customerPlan?.name || (customerPlan?.code ? customerPlan.code : 'Free')} Plan
     </span>
   </div>
 )}
 </button>

 {isProfileOpen && (
 <>
 <div className="dash-profile-dropdown animate-fade-in" role="dialog" aria-label="Profile menu">
 <div className="dropdown-user-info">
 <div className="dropdown-avatar" style={{ overflow: 'hidden' }}>
 {sessionUser?.avatarUrl ? (
   <img src={sessionUser.avatarUrl} alt={user.name} style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'inherit' }} />
 ) : (
   <span>{getProfileInitials()}</span>
 )}
 </div>
 <div className="user-details">
 <h4 className="user-name">{user.name}</h4>
 <span className="user-email">{user.email}</span>
 <span className="user-badge">
   {panel === 'customer' ? `${customerPlan?.name || 'Free'} Plan` : panel}
 </span>
 </div>
 </div>

 <div className="dropdown-divider" />

 <div className="dropdown-links" style={{ paddingBottom: '8px' }}>
 {/* Language Toggle in Profile Menu */}
 <div style={{ padding: '4px 12px', display: 'flex', justifyContent: 'center' }}>
 <LanguageToggle />
 </div>
 <div className="dropdown-divider" style={{ margin: '8px 0' }} />

 {/* Trust & Safety: Verify -> Verify Worker for ALL ROLES */}
 <button
 className="dropdown-link"
 onClick={() => {
 setIsProfileOpen(false);
 setIsVerifyModalOpen(true);
 }}
 style={{
 background: '#eff6ff',
 color: '#1d4ed8',
 fontWeight: 700,
 borderRadius: '8px',
 margin: '4px 0',
 }}
 >
 <HiOutlineQrCode className="dropdown-link-icon" style={{ color: '#2563eb' }} />
 <span>Verify Worker</span>
 </button>

 <Link
 to="/policies"
 className="dropdown-link"
 onClick={() => setIsProfileOpen(false)}
 >
 <HiOutlineShieldCheck className="dropdown-link-icon" style={{ color: '#059669' }} />
 <span>Rules, Hygiene &amp; Privacy</span>
 </Link>

 {panel === 'customer' && (
 <>
 <Link
 to="/customer/my-home"
 className="dropdown-link"
 onClick={() => setIsProfileOpen(false)}
 >
 <HiOutlineShieldCheck className="dropdown-link-icon" style={{ color: '#3b7dc1' }} />
 <span>{t('customer.myHome')}</span>
 </Link>

                        <Link
                          to="/customer/bookings"
                          className="dropdown-link"
                          onClick={() => setIsProfileOpen(false)}
                        >
 <HiOutlineCalendarDays className="dropdown-link-icon" />
 <span>{t('customer.myBookings', 'Booking History')}</span>
 </Link>

 <Link
 to="/customer/wallet"
 className="dropdown-link"
 onClick={() => setIsProfileOpen(false)}
 >
 <HiOutlineWallet className="dropdown-link-icon" />
 <span>{t('customer.wallet')}</span>
 </Link>

 <Link
 to="/customer/subscriptions"
 className="dropdown-link"
 onClick={() => setIsProfileOpen(false)}
 >
 <HiOutlineStar className="dropdown-link-icon" />
 <span>{t('customer.subscriptions')}</span>
 </Link>
 </>
 )}

 {panel === 'worker' && (
 <Link
 to="/worker/profile"
 className="dropdown-link"
 onClick={() => setIsProfileOpen(false)}
 >
 <HiOutlineUser className="dropdown-link-icon" />
 <span>{t('worker.profile')}</span>
 </Link>
 )}

                      <button
                        className="dropdown-link logout-btn"
                        onClick={async () => {
                          setIsProfileOpen(false);
                          await logoutSession();
                          navigate('/login');
                        }}
                      >
 <HiOutlineArrowRightOnRectangle className="dropdown-link-icon text-danger" />
 <span className="text-danger">Log Out</span>
 </button>
 </div>
 </div>
 </>
 )}
 </div>
 </div>

 <WorkerVerifyModal
 isOpen={isVerifyModalOpen}
 onClose={() => setIsVerifyModalOpen(false)}
 />

 {/* Floating Important Popup Notification (Top-Right) */}
 {showToast && latestToast && (
 <div
 className="toast-notification toast-top-right"
 role="alert"
 aria-live="assertive"
 style={{
 position: 'fixed',
 top: '84px',
 bottom: 'auto',
 right: '24px',
 left: 'auto',
 background: 'rgba(255, 255, 255, 0.96)',
 backdropFilter: 'blur(16px)',
 WebkitBackdropFilter: 'blur(16px)',
 border: '1px solid rgba(226, 232, 240, 0.95)',
 borderLeft: `5px solid ${notifTypeColor[latestToast.type] || 'var(--primary-500)'}`,
 boxShadow: '0 20px 48px rgba(15, 23, 42, 0.18), 0 4px 14px rgba(15, 23, 42, 0.08)',
 padding: '16px 20px',
 borderRadius: '16px',
 zIndex: 9999,
 display: 'flex',
 alignItems: 'flex-start',
 gap: '14px',
 maxWidth: '400px',
 minWidth: 'min(300px, calc(100vw - 24px))',
 }}
 >
 <span style={{ fontSize: '1.5rem', marginTop: '2px', flexShrink: 0 }}>
 {notifTypeIcon[latestToast.type] || notifTypeIcon.default || '🔔'}
 </span>
 <div style={{ flex: 1, minWidth: 0 }}>
 <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
 <span
 style={{
 fontSize: '0.65rem',
 fontWeight: 800,
 textTransform: 'uppercase',
 letterSpacing: '0.06em',
 padding: '2px 7px',
 borderRadius: '999px',
 background: `${notifTypeColor[latestToast.type] || '#2563eb'}18`,
 color: notifTypeColor[latestToast.type] || '#2563eb',
 }}
 >
 Important Update
 </span>
 </div>
 <h4 style={{ fontSize: '0.98rem', margin: '0 0 4px', color: 'var(--navy-800)', fontWeight: 800 }}>
 {latestToast.title}
 </h4>
 <p style={{ fontSize: '0.84rem', color: 'var(--gray-600)', margin: 0, lineHeight: 1.4 }}>
 {latestToast.message}
 </p>

                 {/* Toast actions (UI-only) */}

	{/* Direct Call & Accept buttons inside toast for worker panel */}
 {panel === 'worker' && (latestToast.type === 'call_request' || latestToast.phone) && (
 <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '10px' }}>
 {latestToast.phone && (
 <a
 href={`tel:${latestToast.phone}`}
 onClick={(e) => {
 e.preventDefault();
 directCallCustomer(latestToast.phone, latestToast.customerName, latestToast);
 setShowToast(false);
 }}
 style={{
 display: 'inline-flex',
 alignItems: 'center',
 gap: '6px',
 background: '#2563eb',
 color: 'white',
 borderRadius: '8px',
 padding: '6px 12px',
 fontSize: '0.78rem',
 fontWeight: 800,
 textDecoration: 'none',
 cursor: 'pointer',
 }}
 >
 <HiOutlinePhone />
 Call +91 {latestToast.phone}
 </a>
 )}
 {latestToast.canAccept && latestToast.type === 'call_request' && !latestToast.accepted && (
 <button
 type="button"
 onClick={() => {
 acceptCallRequest(latestToast.requestId, latestToast.phone, latestToast);
 setShowToast(false);
 }}
 style={{
 display: 'inline-flex',
 alignItems: 'center',
 gap: '6px',
 background: 'linear-gradient(135deg, #10b981, #059669)',
 color: 'white',
 border: 'none',
 borderRadius: '8px',
 padding: '6px 12px',
 fontSize: '0.78rem',
 fontWeight: 700,
 cursor: 'pointer',
 }}
 >
 <HiCheckCircle />
 Accept Call
 </button>
 )}
 </div>
 )}
 </div>
 <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
 <button
 type="button"
 onClick={(e) => {
 dismissNotif(latestToast.id || latestToast._id, e);
 setShowToast(false);
 }}
 title="Dismiss notification"
 style={{
 background: '#f1f5f9',
 border: 'none',
 borderRadius: '6px',
 color: '#475569',
 cursor: 'pointer',
 fontSize: '1.1rem',
 width: '26px',
 height: '26px',
 display: 'flex',
 alignItems: 'center',
 justifyContent: 'center',
 }}
 >
 <HiXMark />
 </button>
 {!latestToast.read && (
 <button
 type="button"
 onClick={(e) => {
 markOneRead(latestToast.id || latestToast._id, e);
 setShowToast(false);
 }}
 title="Mark as read"
 style={{
 background: '#eff6ff',
 border: '1px solid #bfdbfe',
 borderRadius: '6px',
 color: '#2563eb',
 cursor: 'pointer',
 fontSize: '1rem',
 width: '26px',
 height: '26px',
 display: 'flex',
 alignItems: 'center',
 justifyContent: 'center',
 }}
 >
 <HiCheckCircle />
 </button>
 )}
 </div>
 </div>
 )}
 </header>
 );
};

export default DashboardNavbar;
