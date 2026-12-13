import { useEffect, useMemo, useState } from 'react';
import {
  clearWorkerSession,
  fetchCurrentAuth,
  getWorkerSession,
  loginWorker,
  setWorkerSession,
} from './workerApi';
import { subscribeRealtimeEvent } from '../../utils/realtimeClient';

let inFlightProfilePromise = null;
let lastProfileToken = null;
let lastProfileAt = 0;

export const useWorkerAuth = () => {
  const [session, setSession] = useState(() => getWorkerSession());
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  const token = session?.token || null;
  const user = session?.user || null;

  const isAuthenticated = useMemo(() => {
    return Boolean(token && user && user.role === 'worker');
  }, [token, user]);

  const workerAccess = user?.workerAccess || {
    workerStatus: user?.workerStatus || 'pending_application',
    highestLevel: null,
    approvedSkillsCount: 0,
    approvedCategories: [],
    canAccessOnboarding: true,
    canAccessTraining: false,
    canAccessSupervisedJobs: false,
    canAccessIndependentJobs: false,
    canAccessJobRequests: false,
    canAccessSchedule: false,
    canAccessEarnings: false,
    allowedMenus: ['dashboard', 'profile', 'applications', 'appointments', 'notifications'],
    lockReason: 'Operational menus unlock after practical assessment and skill approval.',
  };

  const workerStatus = workerAccess.workerStatus || user?.workerStatus || 'pending_application';
  const dutyStatus = user?.dutyStatus || 'offline';
  const dutyStatusUpdatedAt = user?.dutyStatusUpdatedAt || null;

  const updateDuty = (updatedUserOrStatus) => {
    if (!session) return;
    const nextUser = typeof updatedUserOrStatus === 'string'
      ? { ...session.user, dutyStatus: updatedUserOrStatus, dutyStatusUpdatedAt: new Date().toISOString() }
      : { ...session.user, ...updatedUserOrStatus };
    const nextSession = { ...session, user: nextUser };
    setSession(nextSession);
    setWorkerSession(nextSession);
  };

  const workerTier = useMemo(() => {
    if (!user) return null;
    switch (workerStatus) {
      case 'approved_rookie':
        return { label: 'Rookie (Training)', color: '#d97706', bg: '#fef3c7', canSoloJob: false };
      case 'approved_junior':
        return { label: 'Junior Pro (Supervised)', color: '#2563eb', bg: '#dbeafe', canSoloJob: false };
      case 'approved_senior':
        return { label: 'Senior Pro', color: '#16a34a', bg: '#dcfce7', canSoloJob: true };
      default:
        return { label: 'Applicant (Onboarding)', color: '#475569', bg: '#f1f5f9', canSoloJob: false };
    }
  }, [user, workerStatus]);

  const signIn = async (email, password) => {
    setAuthLoading(true);
    setAuthError('');
    try {
      const nextSession = await loginWorker(email, password);
      setSession(nextSession);
      return nextSession;
    } catch (err) {
      setAuthError(err.message || 'Login failed');
      throw err;
    } finally {
      setAuthLoading(false);
    }
  };

  const signOut = () => {
    clearWorkerSession();
    setSession(null);
  };

  const refreshProfile = async (force = false) => {
    if (!token) return null;
    const now = Date.now();
    if (!force && lastProfileToken === token && now - lastProfileAt < 8000 && !inFlightProfilePromise) {
      return getWorkerSession()?.user || session?.user || null;
    }
    try {
      if (!inFlightProfilePromise || force) {
        lastProfileToken = token;
        inFlightProfilePromise = fetchCurrentAuth(token)
          .then((freshUser) => {
            lastProfileAt = Date.now();
            return freshUser;
          })
          .finally(() => {
            inFlightProfilePromise = null;
          });
      }
      const freshUser = await inFlightProfilePromise;
      const latestSession = getWorkerSession() || session;
      const nextSession = { ...latestSession, token, user: freshUser };
      setSession(nextSession);
      setWorkerSession(nextSession);
      window.dispatchEvent(new CustomEvent('servecircle:worker-profile-refreshed', { detail: { user: freshUser } }));
      return freshUser;
    } catch (err) {
      lastProfileAt = 0;
      clearWorkerSession();
      setSession(null);
      throw err;
    }
  };

  useEffect(() => {
    if (!token) return;
    refreshProfile().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const handleDutyChange = (e) => {
      if (e.detail?.dutyStatus) {
        updateDuty(e.detail.user || e.detail.dutyStatus);
      }
    };
    const handleProfileRefresh = (e) => {
      if (e.detail?.user && session) {
        const nextSession = { ...session, user: e.detail.user };
        setSession(nextSession);
        setWorkerSession(nextSession);
      } else if (token) {
        refreshProfile().catch(() => {});
      }
    };
    window.addEventListener('servecircle:duty-changed', handleDutyChange);
    window.addEventListener('servecircle:worker-profile-refreshed', handleProfileRefresh);
    const unsubPromoted = token
      ? subscribeRealtimeEvent('worker:promoted_senior', () => {
          refreshProfile().catch(() => {});
        })
      : () => {};
    return () => {
      window.removeEventListener('servecircle:duty-changed', handleDutyChange);
      window.removeEventListener('servecircle:worker-profile-refreshed', handleProfileRefresh);
      unsubPromoted();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, token]);

  return {
    token,
    user,
    isAuthenticated,
    workerAccess,
    workerStatus,
    dutyStatus,
    dutyStatusUpdatedAt,
    workerTier,
    authLoading,
    authError,
    signIn,
    signOut,
    refreshProfile,
    updateDuty,
    isDemoMode: false,
  };
};
