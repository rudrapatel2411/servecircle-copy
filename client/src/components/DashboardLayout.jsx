import { useEffect, useRef, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';
import DashboardNavbar, { CustomerBottomNav, PanelBottomNav, isGeneralServicesPath } from './DashboardNavbar';
import WorkerFastPopupOverlay from './WorkerFastPopupOverlay';
import GlobalServiceSearch from './GlobalServiceSearch';
import AiChatbotModal from './AiChatbotModal';
import ErrorBoundary from './ErrorBoundary';
import { getSession, roleHome } from '../utils/authSession.js';
import './DashboardLayout.css';

const DashboardLayout = ({ panel }) => {
  const location = useLocation();
  const session = getSession();
  const contentRef = useRef(null);
  const hamburgerBtnRef = useRef(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isAiChatOpen, setIsAiChatOpen] = useState(false);
  const [aiLaunchMeta, setAiLaunchMeta] = useState(null);

  // Customer-only global trigger so customer pages (e.g. BrowseServices) can open the AI assistant
  useEffect(() => {
    if (panel !== 'customer') return undefined;
    const handleOpenAi = (e) => {
      setAiLaunchMeta({
        nonce: Date.now(),
        openPhoto: Boolean(e?.detail?.openPhoto),
        prompt: typeof e?.detail?.prompt === 'string' ? e.detail.prompt : '',
      });
      setIsAiChatOpen(true);
    };
    window.addEventListener('servecircle:open-ai-chat', handleOpenAi);
    return () => window.removeEventListener('servecircle:open-ai-chat', handleOpenAi);
  }, [panel]);

  // Reset scroll to top and close drawer on every route change
  useEffect(() => {
    setIsDrawerOpen(false);
    if (contentRef.current) {
      contentRef.current.scrollTop = 0;
    }
    try {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    } catch {
      window.scrollTo(0, 0);
    }
  }, [location.pathname]);

  // Lock body scroll while drawer is open
  useEffect(() => {
    if (!isDrawerOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isDrawerOpen]);

  if (!session) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (session.user.role !== panel) {
    return <Navigate to={roleHome[session.user.role] || '/login'} replace />;
  }

  // Show the category sidebar ONLY on General Services / hub routes (desktop inline + phone/tablet drawer)
  const isGeneralServicesRoute =
    panel === 'customer' && isGeneralServicesPath(location.pathname);

  // Non-customer panels always show the persistent sidebar (rail on tablet, drawer on phone)
  const showStandardSidebar = panel !== 'customer';
  // Show hamburger drawer button ONLY on routes that actually have a sidebar
  const hasSidebar = showStandardSidebar || isGeneralServicesRoute;

  return (
    <div
      className={`dashboard-layout${showStandardSidebar ? ' dashboard-layout--with-sidebar' : ''}${
        panel === 'customer' ? ' dashboard-layout--customer' : ''
      }`}
    >
      {/* Standard sidebar (persistent on >=1024px, Navigation Rail on 640-1023px, drawer on <640px or when expanded) */}
      {showStandardSidebar && (
        <Sidebar
          panel={panel}
          isDrawerOpen={isDrawerOpen}
          onCloseDrawer={() => setIsDrawerOpen(false)}
          returnFocusRef={hamburgerBtnRef}
        />
      )}

      {/* Off-canvas navigation drawer ONLY when Customer is inside a General Services sidebar route on <1024px */}
      {isGeneralServicesRoute && (
        <Sidebar
          panel="customer"
          drawerOnly={true}
          isDrawerOpen={isDrawerOpen}
          onCloseDrawer={() => setIsDrawerOpen(false)}
          returnFocusRef={hamburgerBtnRef}
        />
      )}

      {/* Main area: navbar + content */}
      <div className={`dashboard-main${showStandardSidebar ? ' dashboard-main--offset' : ''}`}>
        <DashboardNavbar
          panel={panel}
          hasSidebar={hasSidebar}
          isDrawerOpen={isDrawerOpen}
          onToggleDrawer={() => setIsDrawerOpen((prev) => !prev)}
          hamburgerBtnRef={hamburgerBtnRef}
          onOpenAiChat={panel === 'customer' ? () => setIsAiChatOpen(true) : undefined}
        />

        {/* Content row: optional desktop category sidebar + page outlet */}
        <div className={`dashboard-content-row${isGeneralServicesRoute ? ' dashboard-content-row--with-category' : ''}`}>
          {isGeneralServicesRoute && <Sidebar panel="customer" inlineDesktop={true} />}

          <main ref={contentRef} className={`dashboard-content${isGeneralServicesRoute ? ' dashboard-content--with-category' : ''}`}>
            {/* Global Search overlays if on General Services pages */}
            {isGeneralServicesRoute && <GlobalServiceSearch />}
            <ErrorBoundary inline>
              <div key={location.pathname} className="page-transition-wrapper">
                <Outlet />
              </div>
            </ErrorBoundary>
          </main>
        </div>
      </div>

      {panel === 'customer' ? (
        <CustomerBottomNav />
      ) : (
        <PanelBottomNav panel={panel} onOpenMenu={() => setIsDrawerOpen((prev) => !prev)} />
      )}
      {panel === 'worker' && <WorkerFastPopupOverlay />}
      {panel === 'customer' && (
        <AiChatbotModal
          isOpen={isAiChatOpen}
          onClose={() => {
            setIsAiChatOpen(false);
            setAiLaunchMeta(null);
          }}
          panel="customer"
          launchMeta={aiLaunchMeta}
        />
      )}
    </div>
  );
};

export default DashboardLayout;
