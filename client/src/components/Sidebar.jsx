import { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import {
  HiOutlineHome,
  HiOutlineBriefcase,
  HiOutlineClipboardDocumentList,
  HiOutlineBanknotes,
  HiOutlineAcademicCap,
  HiOutlineUserCircle,
  HiOutlineChartBar,
  HiOutlineUsers,
  HiOutlineCog6Tooth,
  HiOutlineTicket,
  HiOutlineExclamationTriangle,
  HiOutlineBell,
  HiOutlineBuildingOffice2,
  HiOutlineDocumentText,
  HiOutlineMapPin,
  HiOutlineUserGroup,
  HiOutlineReceiptPercent,
  HiOutlineSquares2X2,
  HiOutlineMagnifyingGlass,
  HiOutlineCalendarDays,
  HiOutlineChatBubbleLeftRight,
  HiOutlineSparkles,
  HiOutlineArrowLeft,
  HiOutlineTruck,
  HiOutlineClock,
  HiOutlineWallet,
  HiOutlineStar,
  HiOutlineShieldCheck,
  HiOutlineXMark,
  HiOutlineVideoCamera,
} from 'react-icons/hi2';
import { generalServicesData } from '../data/generalServicesData';
import { getWorkerCategory } from '../utils/workerCategoryHelper';
import { getSession } from '../utils/authSession';
import { getWorkerSession } from '../pages/worker/workerApi';
import './Sidebar.css';

const SPECIALIZED_NAV_MAP = {
  'Travel & Commute': { path: '/worker/travel-commute', icon: <HiOutlineTruck style={{ color: '#0d9488' }} />, label: 'Travel Operations' },
  'Food Kitchen': { path: '/worker/food-kitchen', icon: <HiOutlineSparkles style={{ color: '#ea580c' }} />, label: 'Culinary Operations' },
  'Pet Services': { path: '/worker/pet-services', icon: <HiOutlineSparkles style={{ color: '#db2777' }} />, label: 'Pet Operations' },
  'Health & Wellness': { path: '/worker/health-wellness', icon: <HiOutlineSparkles style={{ color: '#0284c7' }} />, label: 'Health Operations' },
  'Society Management': { path: '/worker/society-management', icon: <HiOutlineBuildingOffice2 style={{ color: '#16a34a' }} />, label: 'Society Operations' },
  'Property & Society': { path: '/worker/society-management', icon: <HiOutlineBuildingOffice2 style={{ color: '#16a34a' }} />, label: 'Society Operations' },
  'Packers & Movers': { path: '/worker/relocation', icon: <HiOutlineTruck style={{ color: '#2563eb' }} />, label: 'Relocation Operations' },
  'Events Hub': { path: '/worker/events', icon: <HiOutlineSparkles style={{ color: '#6366f1' }} />, label: 'Event Operations' }
};

/* =====================================================
   GENERAL SERVICES CATEGORY MENU (customer panel)
   ===================================================== */
const generalServicesCategories = generalServicesData.map(c => ({
  path: c.path,
  icon: c.icon,
  label: c.label,
  color: c.color,
  comingSoon: c.comingSoon
}));

/* =====================================================
   NON-CUSTOMER PANEL SIDEBARS
   ===================================================== */
const sidebarConfig = {
  worker: [
    { path: '/worker', menuKey: 'dashboard', icon: <HiOutlineHome />, labelKey: 'worker.dashboard', fallbackLabel: 'Onboarding & Home', end: true },
    { path: '/worker/jobs', menuKey: 'jobs', icon: <HiOutlineBriefcase />, labelKey: 'worker.jobRequests', fallbackLabel: 'Job Requests' },
    { path: '/worker/schedule', menuKey: 'schedule', icon: <HiOutlineClipboardDocumentList />, labelKey: 'worker.mySchedule', fallbackLabel: 'My Schedule' },
    { path: '/worker/earnings', menuKey: 'earnings', icon: <HiOutlineBanknotes />, labelKey: 'worker.earnings', fallbackLabel: 'Earnings' },
    { path: '/worker/training', menuKey: 'training', icon: <HiOutlineAcademicCap />, labelKey: 'worker.training', fallbackLabel: 'Training' },
    { path: '/worker/profile', menuKey: 'profile', icon: <HiOutlineUserCircle />, labelKey: 'worker.profile', fallbackLabel: 'Profile & Skills' },
  ],
  manager: [
    { path: '/manager', icon: <HiOutlineHome />, labelKey: 'manager.overview', fallbackLabel: 'City & Hub Overview', end: true },
    { path: '/manager/bookings', icon: <HiOutlineClipboardDocumentList />, labelKey: 'manager.bookings', fallbackLabel: 'City Bookings' },
    { path: '/manager/workers', icon: <HiOutlineUsers />, labelKey: 'manager.workers', fallbackLabel: 'City Workers' },
    { path: '/manager/training', icon: <HiOutlineAcademicCap />, labelKey: 'manager.training', fallbackLabel: 'Rookie Training' },
    { path: '/manager/centre', icon: <HiOutlineBuildingOffice2 />, labelKey: 'manager.centre', fallbackLabel: 'Centre & Hubs' },
    { path: '/manager/complaints', icon: <HiOutlineExclamationTriangle />, labelKey: 'manager.complaints', fallbackLabel: 'Complaints' },
  ],
  admin: [
    { path: '/admin', icon: <HiOutlineHome />, labelKey: 'admin.dashboard', end: true },
    { path: '/admin/bookings', icon: <HiOutlineClipboardDocumentList />, labelKey: 'admin.bookings' },
    { path: '/admin/workers', icon: <HiOutlineUsers />, labelKey: 'admin.workers' },
    { path: '/admin/managers', icon: <HiOutlineMapPin />, labelKey: 'admin.managers', fallbackLabel: 'City Managers' },
    { path: '/admin/analytics', icon: <HiOutlineChartBar />, labelKey: 'admin.analytics' },
    { path: '/admin/coupons', icon: <HiOutlineTicket />, labelKey: 'admin.coupons' },
    { path: '/admin/complaints', icon: <HiOutlineExclamationTriangle />, labelKey: 'admin.complaints' },
    { path: '/admin/partners', icon: <HiOutlineBuildingOffice2 />, labelKey: 'admin.partners' },
    { path: '/admin/notifications', icon: <HiOutlineBell />, labelKey: 'admin.notifications' },
    { path: '/admin/b2b', icon: <HiOutlineDocumentText style={{ color: '#2563eb' }} />, labelKey: 'admin.b2bPortal' },
    { path: '/admin/b2b/contracts', icon: <HiOutlineDocumentText />, labelKey: 'b2b.contracts' },
    { path: '/admin/b2b/locations', icon: <HiOutlineMapPin />, labelKey: 'b2b.locations' },
    { path: '/admin/b2b/invoices', icon: <HiOutlineReceiptPercent />, labelKey: 'b2b.invoices' },
  ],
  b2b: [
    { path: '/b2b', icon: <HiOutlineHome />, labelKey: 'b2b.dashboard', end: true },
    { path: '/b2b/services', icon: <HiOutlineMagnifyingGlass />, labelKey: 'b2b.bookServices' },
    { path: '/b2b/rate-card', icon: <HiOutlineBanknotes />, labelKey: 'b2b.rateCard', fallbackLabel: 'Rate Card & Pricing' },
    { path: '/b2b/booking', icon: <HiOutlineClipboardDocumentList />, labelKey: 'b2b.bulkBooking', fallbackLabel: 'Bulk Work Order' },
    { path: '/b2b/contracts', icon: <HiOutlineDocumentText />, labelKey: 'b2b.myContracts' },
    { path: '/b2b/locations', icon: <HiOutlineMapPin />, labelKey: 'b2b.myBlocks' },
    { path: '/b2b/team', icon: <HiOutlineUserGroup />, labelKey: 'b2b.teamAccounts' },
    { path: '/b2b/invoices', icon: <HiOutlineReceiptPercent />, labelKey: 'b2b.invoices' },
    { path: '/b2b/history', icon: <HiOutlineCalendarDays />, labelKey: 'b2b.serviceHistory' },
    { path: '/b2b/support', icon: <HiOutlineChatBubbleLeftRight />, labelKey: 'b2b.support' },
  ],
};

const panelLabels = {
  worker: { icon: 'WK', label: 'Worker Panel' },
  manager: { icon: 'MG', label: 'Manager Panel' },
  admin: { icon: 'AD', label: 'Admin Panel' },
  b2b: { icon: 'B2', label: 'B2B Client Portal' },
};

/* =====================================================
   DRAWER ACCESSIBILITY HOOK (Esc, focus trap, swipe-left)
   ===================================================== */
function useDrawerAccessibility({ isOpen, onClose, drawerRef, closeBtnRef, returnFocusRef }) {
  const touchStartXRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    const focusTimer = setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 30);

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose?.();
        return;
      }
      if (e.key === 'Tab' && drawerRef.current) {
        const focusables = drawerRef.current.querySelectorAll(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      returnFocusRef?.current?.focus?.();
    };
  }, [isOpen, onClose, drawerRef, closeBtnRef, returnFocusRef]);

  const onTouchStart = (e) => {
    touchStartXRef.current = e.touches?.[0]?.clientX ?? null;
  };
  const onTouchEnd = (e) => {
    if (touchStartXRef.current === null) return;
    const endX = e.changedTouches?.[0]?.clientX ?? touchStartXRef.current;
    if (endX - touchStartXRef.current < -55) {
      onClose?.();
    }
    touchStartXRef.current = null;
  };

  return { onTouchStart, onTouchEnd };
}

/* =====================================================
   CUSTOMER QUICK MENU LINKS (Shown in Phone/Tablet Drawer)
   ===================================================== */
const customerDrawerAccountLinks = [
  { path: '/customer', label: 'Dashboard', icon: <HiOutlineHome size={18} />, end: true },
  { path: '/customer/services', label: 'Browse Services', icon: <HiOutlineMagnifyingGlass size={18} /> },
  { path: '/customer/history', label: 'My Bookings', icon: <HiOutlineClipboardDocumentList size={18} /> },
  { path: '/customer/wallet', label: 'Wallet & ServePoints', icon: <HiOutlineWallet size={18} /> },
  { path: '/customer/subscriptions', label: 'Subscriptions', icon: <HiOutlineSparkles size={18} /> },
  { path: '/customer/warranty', label: 'HomeFixr Warranty', icon: <HiOutlineShieldCheck size={18} /> },
  { path: '/customer/video-consult', label: 'Video Consultation', icon: <HiOutlineVideoCamera size={18} /> },
  { path: '/customer/group-booking', label: 'Group Booking', icon: <HiOutlineUserGroup size={18} /> },
  { path: '/customer/reviews', label: 'My Reviews', icon: <HiOutlineStar size={18} /> },
  { path: '/customer/trust-safety', label: 'Trust & Safety', icon: <HiOutlineShieldCheck size={18} /> },
];

const customerDrawerSpecialtyHubs = [
  { path: '/customer/emergency', label: 'Emergency 24/7 SOS', icon: <HiOutlineExclamationTriangle size={18} /> },
  { path: '/customer/events', label: 'Events Hub', icon: <HiOutlineSparkles size={18} /> },
  { path: '/customer/relocation', label: 'Relocation & Moving', icon: <HiOutlineTruck size={18} /> },
  { path: '/customer/food-kitchen', label: 'Food & Kitchen', icon: <HiOutlineSparkles size={18} /> },
  { path: '/customer/travel', label: 'Travel & Commute', icon: <HiOutlineTruck size={18} /> },
  { path: '/customer/pets', label: 'Pet Services', icon: <HiOutlineSparkles size={18} /> },
  { path: '/customer/society', label: 'Society Management', icon: <HiOutlineBuildingOffice2 size={18} /> },
  { path: '/customer/health', label: 'Health & Wellness', icon: <HiOutlineShieldCheck size={18} /> },
];

/* =====================================================
   GENERAL SERVICES CATEGORY SIDEBAR + CUSTOMER DRAWER
   ===================================================== */
const GeneralServicesSidebar = ({ drawerOnly = false, inlineDesktop = false, isDrawerOpen = false, onCloseDrawer, returnFocusRef }) => {
  const location = useLocation();
  const drawerRef = useRef(null);
  const closeBtnRef = useRef(null);
  const swipeHandlers = useDrawerAccessibility({
    isOpen: drawerOnly && isDrawerOpen,
    onClose: onCloseDrawer,
    drawerRef,
    closeBtnRef,
    returnFocusRef,
  });

  // On desktop/laptop (>=1024px), drawerOnly sidebar is hidden so desktop stays 100% identical
  const asideClass = [
    'sidebar',
    inlineDesktop ? 'sidebar--category sidebar--inline-desktop' : '',
    drawerOnly ? 'sidebar--drawer' : '',
    drawerOnly && isDrawerOpen ? 'sidebar--open' : '',
  ]
    .filter(Boolean)
    .join(' ');

  if (drawerOnly && !isDrawerOpen) {
    return null;
  }

  return (
    <>
      {drawerOnly && isDrawerOpen && (
        <div
          className="sc-drawer-backdrop"
          aria-hidden="true"
          onClick={onCloseDrawer}
        />
      )}
      <aside
        id={drawerOnly ? 'sc-sidebar-drawer' : undefined}
        ref={drawerRef}
        className={asideClass}
        aria-label={drawerOnly ? 'Customer navigation drawer' : 'General services categories'}
        role={drawerOnly ? 'dialog' : undefined}
        aria-modal={drawerOnly ? 'true' : undefined}
        {...(drawerOnly ? swipeHandlers : {})}
      >
        <div className="sidebar-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
          <div className="category-sidebar-title">
            <span className="category-sidebar-icon">
              <HiOutlineSquares2X2 size={20} />
            </span>
            <div>
              <div className="category-sidebar-heading">{drawerOnly ? 'ServeCircle Menu' : 'General Services'}</div>
              <div className="category-sidebar-sub">{drawerOnly ? 'All hubs & account pages' : 'Choose a category'}</div>
            </div>
          </div>
          {drawerOnly && (
            <button
              ref={closeBtnRef}
              type="button"
              className="sc-drawer-close-btn"
              onClick={onCloseDrawer}
              aria-label="Close navigation menu"
            >
              <HiOutlineXMark />
            </button>
          )}
        </div>

        <nav className="sidebar-nav">
          {drawerOnly && (
            <>
              <div className="category-nav-label">Customer Account</div>
              {customerDrawerAccountLinks.map((item) => (
                <NavLink
                  key={item.path}
                  to={item.path}
                  end={Boolean(item.end)}
                  onClick={onCloseDrawer}
                  className={({ isActive: navActive }) =>
                    `category-sidebar-link${navActive ? ' category-sidebar-link--active' : ''}`
                  }
                >
                  <span className="category-sidebar-link-icon" style={{ color: 'var(--blue)' }}>
                    {item.icon}
                  </span>
                  <span className="category-sidebar-link-text">{item.label}</span>
                </NavLink>
              ))}

              <div className="category-nav-label">Service Hubs</div>
              {customerDrawerSpecialtyHubs.map((item) => (
                <NavLink
                  key={item.path}
                  to={item.path}
                  end
                  onClick={onCloseDrawer}
                  className={({ isActive: navActive }) =>
                    `category-sidebar-link${navActive ? ' category-sidebar-link--active' : ''}`
                  }
                >
                  <span className="category-sidebar-link-icon" style={{ color: 'var(--indigo, #4f46e5)' }}>
                    {item.icon}
                  </span>
                  <span className="category-sidebar-link-text">{item.label}</span>
                </NavLink>
              ))}
            </>
          )}

          <div className="category-nav-label">Smart Essentials</div>
          <NavLink
            to="/customer/my-home"
            end
            onClick={drawerOnly ? onCloseDrawer : undefined}
            className={({ isActive: navActive }) =>
              `category-sidebar-link${navActive ? ' category-sidebar-link--active' : ''}`
            }
          >
            {({ isActive: navActive }) => (
              <>
                {navActive && !drawerOnly && (
                  <motion.span
                    layoutId="category-sidebar-active-pill"
                    className="category-sidebar-active-pill"
                    transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                  />
                )}
                <span className="category-sidebar-link-icon" style={{ color: 'var(--blue)' }}>
                  <HiOutlineHome size={18} />
                </span>
                <span className="category-sidebar-link-text">My Home Cockpit</span>
                <span className="pill s-info" style={{ marginLeft: 'auto', fontSize: '0.65rem' }}>Hub</span>
              </>
            )}
          </NavLink>

          <div className="category-nav-label">Categories</div>
          {generalServicesCategories.map((cat) => {
            if (cat.comingSoon) {
              return (
                <div
                  key={cat.path}
                  className="category-sidebar-link category-sidebar-link--disabled"
                  title="Coming Soon"
                >
                  <span className="category-sidebar-link-icon" style={{ color: 'var(--ink3)' }}>
                    {cat.icon}
                  </span>
                  <span className="category-sidebar-link-text">{cat.label}</span>
                  <span className="category-coming-soon-badge">Soon</span>
                </div>
              );
            }

            return (
              <NavLink
                key={cat.path}
                to={cat.path}
                end
                onClick={drawerOnly ? onCloseDrawer : undefined}
                className={({ isActive: navActive }) =>
                  `category-sidebar-link${navActive ? ' category-sidebar-link--active' : ''}`
                }
              >
                {({ isActive: navActive }) => (
                  <>
                    {navActive && !drawerOnly && (
                      <motion.span
                        layoutId="category-sidebar-active-pill"
                        className="category-sidebar-active-pill"
                        transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                      />
                    )}
                    <span className="category-sidebar-link-icon" style={{ color: 'var(--blue)' }}>
                      {cat.icon}
                    </span>
                    <span className="category-sidebar-link-text">{cat.label}</span>
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="sidebar-footer" style={{ borderTop: '1px solid rgba(22, 70, 214, 0.08)', padding: '14px 12px' }}>
          <NavLink
            to="/customer/general-services"
            onClick={drawerOnly ? onCloseDrawer : undefined}
            className="category-back-link"
          >
            <HiOutlineArrowLeft size={16} />
            <span>Back to All Categories</span>
          </NavLink>
        </div>
      </aside>
    </>
  );
};

/* =====================================================
   STANDARD SIDEBAR (worker / admin / b2b)
   ===================================================== */
const Sidebar = ({ panel, drawerOnly = false, inlineDesktop = false, isDrawerOpen = false, onCloseDrawer, returnFocusRef }) => {
  const { t } = useTranslation();
  const location = useLocation();
  const drawerRef = useRef(null);
  const closeBtnRef = useRef(null);
  const [, setWorkerSyncTick] = useState(0);
  const rawLinks = sidebarConfig[panel] || [];
  const panelInfo = panelLabels[panel];

  useEffect(() => {
    if (panel !== 'worker') return undefined;
    const bump = () => setWorkerSyncTick((v) => v + 1);
    window.addEventListener('servecircle:worker-profile-refreshed', bump);
    window.addEventListener('servecircle:duty-changed', bump);
    return () => {
      window.removeEventListener('servecircle:worker-profile-refreshed', bump);
      window.removeEventListener('servecircle:duty-changed', bump);
    };
  }, [panel]);

  const swipeHandlers = useDrawerAccessibility({
    isOpen: panel !== 'customer' && isDrawerOpen,
    onClose: onCloseDrawer,
    drawerRef,
    closeBtnRef,
    returnFocusRef,
  });

  if (panel === 'customer') {
    return (
      <GeneralServicesSidebar
        drawerOnly={drawerOnly}
        inlineDesktop={inlineDesktop}
        isDrawerOpen={isDrawerOpen}
        onCloseDrawer={onCloseDrawer}
        returnFocusRef={returnFocusRef}
      />
    );
  }

  let links = [...rawLinks];
  let workerUser = null;
  let workerCat = 'Home Repairs';

  if (panel === 'worker') {
    try {
      const wSession = getWorkerSession();
      const gSession = getSession();
      workerUser = wSession?.user || gSession?.user || null;
      const allowedMenus = workerUser?.workerAccess?.allowedMenus || ['dashboard', 'profile'];
      const approvedCategories = workerUser?.workerAccess?.approvedCategories || [];

      links = links.filter((l) => !l.menuKey || allowedMenus.includes(l.menuKey));

      const isSenior = Boolean(workerUser?.workerAccess?.canAccessIndependentJobs);
      const isJuniorOnly = Boolean(workerUser?.workerAccess?.canAccessSupervisedJobs && !isSenior);

      if (isJuniorOnly) {
        links = links.map((l) =>
          l.path === '/worker/jobs'
            ? { ...l, path: '/worker/jobs?tab=supervised', fallbackLabel: 'Supervised Jobs' }
            : l
        );
      } else if (isSenior && allowedMenus.includes('jobs')) {
        const jobsIdx = links.findIndex((l) => l.path === '/worker/jobs');
        if (jobsIdx !== -1) {
          links.splice(jobsIdx + 1, 0, {
            path: '/worker/jobs?tab=myJuniors',
            menuKey: 'jobs',
            icon: <HiOutlineUserGroup />,
            labelKey: 'worker.myJuniorsTeam',
            fallbackLabel: 'My Juniors Team',
          });
        }
      }

      workerCat = approvedCategories[0] || getWorkerCategory(workerUser);
      const assignedSpecialized = approvedCategories.length > 0 ? SPECIALIZED_NAV_MAP[workerCat] || null : null;
      if (assignedSpecialized && allowedMenus.includes('jobs')) {
        const jobsIdx = links.findIndex((l) => String(l.path).startsWith('/worker/jobs'));
        const specItem = {
          path: assignedSpecialized.path,
          menuKey: 'jobs',
          icon: assignedSpecialized.icon,
          labelKey: `worker.${(assignedSpecialized.label || '').toLowerCase().replace(/[^a-z]/g, '')}`,
          fallbackLabel: assignedSpecialized.label,
        };
        if (jobsIdx !== -1) {
          links.splice(jobsIdx + 1, 0, specItem);
        } else {
          links.push(specItem);
        }
      }
    } catch (_) {}
  }

  return (
    <>
      {isDrawerOpen && (
        <div
          className="sc-drawer-backdrop"
          aria-hidden="true"
          onClick={onCloseDrawer}
        />
      )}
      <aside
        id="sc-sidebar-drawer"
        ref={drawerRef}
        className={`sidebar${isDrawerOpen ? ' sidebar--open' : ''}`}
        aria-label={`${panelInfo?.label || 'Navigation'} sidebar`}
        {...swipeHandlers}
      >
        <div className="sidebar-header">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '12px' }}>
            <NavLink to="/" className="sidebar-logo" style={{ marginBottom: 0 }}>
              <div className="logo-icon">SC</div>
              <span className="logo-text">ServeCircle</span>
            </NavLink>
            <button
              ref={closeBtnRef}
              type="button"
              className="sc-drawer-close-btn"
              onClick={onCloseDrawer}
              aria-label="Close navigation menu"
            >
              <HiOutlineXMark />
            </button>
          </div>
          <div className="sidebar-panel-badge">
            <span className="panel-badge-abbr">{panelInfo?.icon}</span>
            <span className="panel-badge-name">{panelInfo?.label}</span>
          </div>
        </div>

        <nav className="sidebar-nav">
          {links.map((link) => (
            <NavLink
              key={link.path}
              to={link.path}
              end={link.end}
              onClick={onCloseDrawer}
              className={({ isActive }) => {
                let effectiveActive = isActive;
                if (link.path.includes('?')) {
                  effectiveActive = `${location.pathname}${location.search}` === link.path;
                } else if (link.path === '/worker/jobs' && location.search === '?tab=myJuniors') {
                  effectiveActive = false;
                }
                return `sidebar-link ${effectiveActive ? 'sidebar-link-active' : ''}`;
              }}
            >
              <span className="sidebar-link-icon">{link.icon}</span>
              <span className="sidebar-link-text">{t(link.labelKey, link.fallbackLabel || link.labelKey)}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          <NavLink to="/login" onClick={onCloseDrawer} className="sidebar-link">
            <span className="sidebar-link-icon"><HiOutlineCog6Tooth /></span>
            <span className="sidebar-link-text">{t('common.settings')}</span>
          </NavLink>
        </div>
      </aside>
    </>
  );
};

export default Sidebar;
