import { useState, useEffect, useCallback, useRef } from 'react';
import { useWorkerAuth } from './useWorkerAuth';
import {
  fetchWorkerJobsBundle,
  respondToJobRequest,
  updateWorkerJobStatus,
  updateWorkerWorkflowState,
  uploadBookingProof,
  verifyWorkerOtp,
} from './workerApi';
import { subscribeRealtimeEvent } from '../../utils/realtimeClient';

function isSpecPaidAndDone(prismaStatus, paymentStatus) {
  const s = String(prismaStatus || '').toUpperCase();
  const p = String(paymentStatus || '').toUpperCase();
  return s === 'CLOSED' || ['PAID', 'CASH_COLLECTED'].includes(p);
}

function toSpecUiStatus(prismaStatus, paymentStatus) {
  const s = String(prismaStatus || '').toUpperCase();
  if (['PENDING', 'MATCHING', 'ASSIGNED', 'BROADCAST', 'REQUESTED'].includes(s)) return 'pending';
  if (isSpecPaidAndDone(s, paymentStatus)) return 'completed';
  if (['CANCELLED', 'REJECTED', 'DECLINED', 'EXPIRED'].includes(s)) return 'rejected';
  if (['IN_PROGRESS', 'OTP_VERIFIED', 'ARRIVED', 'EN_ROUTE', 'COMPLETED'].includes(s)) return 'in-progress';
  return 'accepted';
}

function defaultStageFromBackend(prismaStatus) {
  const s = String(prismaStatus || '').toUpperCase();
  if (s === 'CLOSED' || s === 'COMPLETED' || s === 'PAID') return 3;
  if (s === 'IN_PROGRESS' || s === 'OTP_VERIFIED') return 3;
  if (s === 'EN_ROUTE' || s === 'ARRIVED') return 2;
  return 1;
}

function adaptPrismaBooking(b) {
  const serviceLabel =
    typeof b.service === 'string'
      ? b.service
      : b.service?.name || b.serviceName || 'Specialized Service';
  return {
    ...b,
    service: serviceLabel,
    address: b.address || b.serviceAddress || b.approxLocation || '',
    amount: b.amount ?? b.finalTotal ?? b.estimatedTotal ?? 0,
    scheduledTime:
      b.scheduledTime ||
      (b.scheduledAt ? new Date(b.scheduledAt).toLocaleString('en-IN') : 'Scheduled Slot'),
    customer: {
      name: b.customer?.fullName || b.customer?.name || 'Customer Booking',
      phone: b.customer?.phone || '+91 98765 00000',
    },
    requirements: b.requirements || b.workflowState || {},
  };
}

function loadStoredPreviewMap(storageKey) {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveStoredPreviewMap(storageKey, jobs) {
  try {
    const previewOnly = {};
    for (const j of jobs) {
      if (!j.isLiveBackend && j.id) {
        previewOnly[j.id] = j;
      }
    }
    localStorage.setItem(storageKey, JSON.stringify(previewOnly));
  } catch {
    // ignore quota errors
  }
}

export function useSpecializedJobs({
  category,
  categoryAliases = [],
  defaultJobs = [],
  normalizeIncomingBooking = (b) => b,
}) {
  const { token, user } = useWorkerAuth();
  const storageKey = `sc_spec_preview_v2_${String(category || 'general')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')}_${user?.id || 'guest'}`;

  const aliasesKey = (categoryAliases || []).join('|');
  const defaultJobsRef = useRef(defaultJobs);
  defaultJobsRef.current = defaultJobs;
  const normalizeRef = useRef(normalizeIncomingBooking);
  normalizeRef.current = normalizeIncomingBooking;

  const hydrateDefaults = useCallback(() => {
    const saved = loadStoredPreviewMap(storageKey);
    return (defaultJobsRef.current || []).map((def) => (saved[def.id] ? { ...def, ...saved[def.id] } : def));
  }, [storageKey]);

  const [jobs, setJobs] = useState(hydrateDefaults);
  const [selectedJobId, setSelectedJobId] = useState(() => defaultJobs[0]?.id || null);
  const [toastMsg, setToastMsg] = useState('');
  const [busyJobId, setBusyJobId] = useState(null);

  const showToast = useCallback((msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3500);
  }, []);

  const matchesCategory = useCallback(
    (catName) => {
      const normalized = String(catName || '').trim().toLowerCase();
      if (!normalized) return false;
      const targets = [category, ...(aliasesKey ? aliasesKey.split('|') : [])]
        .filter(Boolean)
        .map((c) => String(c).trim().toLowerCase());
      return targets.some((t) => normalized === t || normalized.includes(t) || t.includes(normalized));
    },
    [category, aliasesKey]
  );

  const persistWorkflowSnapshot = useCallback(
    async (jobObj) => {
      if (!jobObj?.isLiveBackend || !token) return;
      try {
        const snapshot = {
          currentStage: jobObj.currentStage,
          vehicleAudit: jobObj.vehicleAudit,
          students: jobObj.students,
          passengers: jobObj.passengers,
          itinerary: jobObj.itinerary,
          flightMeta: jobObj.flightMeta,
          menuItems: jobObj.menuItems,
          prepChecklist: jobObj.prepChecklist,
          cakeMeta: jobObj.cakeMeta,
          serviceChecklist: jobObj.serviceChecklist,
          dailyLogs: jobObj.dailyLogs,
          vitals: jobObj.vitals,
          sterileChecks: jobObj.sterileChecks,
          gatePass: jobObj.gatePass,
          vehicleRoster: jobObj.vehicleRoster,
          technicalChecks: jobObj.technicalChecks,
          inventoryList: jobObj.inventoryList,
          transitWaypoints: jobObj.transitWaypoints,
          scrapInventory: jobObj.scrapInventory,
          inspectionChecks: jobObj.inspectionChecks,
          timeline: jobObj.timeline,
          avHardwareChecks: jobObj.avHardwareChecks,
        };
        await updateWorkerWorkflowState(token, jobObj.id, { specializedState: snapshot });
      } catch {
        // non-blocking best-effort workflow persistence
      }
    },
    [token]
  );

  const syncJobs = useCallback(async () => {
    const previewJobs = hydrateDefaults();
    if (!token) {
      setJobs(previewJobs);
      return;
    }
    try {
      const bundle = await fetchWorkerJobsBundle(token);
      const liveAssigned = (bundle.jobs || [])
        .filter((b) => matchesCategory(b.category?.name))
        .map((b) => {
          const adapted = adaptPrismaBooking(b);
          const normalized = normalizeRef.current(adapted);
          const wfSpec = b.workflowState?.specializedState || {};
          return {
            ...normalized,
            ...wfSpec,
            id: b.id,
            bookingCode: b.bookingCode,
            backendStatus: b.status,
            paymentStatus: b.paymentStatus,
            status: toSpecUiStatus(b.status, b.paymentStatus),
            currentStage: wfSpec.currentStage || defaultStageFromBackend(b.status),
            isLiveBackend: true,
            isPendingRequest: false,
            rawBooking: b,
          };
        });

      const livePending = (bundle.pendingRequests || [])
        .filter((r) => matchesCategory(r.categoryName))
        .map((r) => {
          const adapted = adaptPrismaBooking({
            id: r.bookingId,
            bookingCode: r.bookingCode,
            serviceName: r.serviceName,
            category: { name: r.categoryName },
            address: r.approxLocation,
            problemDescription: r.workDescription,
            estimatedTotal: r.estimatedEarning,
            status: 'PENDING',
          });
          return {
            ...normalizeRef.current(adapted),
            id: r.bookingId,
            bookingCode: r.bookingCode,
            bookingMode: r.bookingMode,
            backendStatus: 'PENDING',
            status: 'pending',
            currentStage: 1,
            isLiveBackend: true,
            isPendingRequest: true,
            rawRequest: r,
          };
        });

      const combined = [...livePending, ...liveAssigned];
      if (combined.length > 0) {
        setJobs([...combined, ...previewJobs]);
        setSelectedJobId((prev) =>
          prev && [...combined, ...previewJobs].some((j) => j.id === prev) ? prev : combined[0].id
        );
      } else {
        setJobs(previewJobs);
      }
    } catch {
      setJobs(previewJobs);
    }
  }, [token, hydrateDefaults, matchesCategory]);

  useEffect(() => {
    syncJobs();
    if (!token) return undefined;
    const refresh = () => syncJobs();
    window.addEventListener('servecircle:worker-job-updated', refresh);
    const unsubs = [
      'booking:fast_request',
      'booking:advance_request',
      'booking:request_removed',
      'booking:status_updated',
      'booking:payment_updated',
    ].map((evt) => subscribeRealtimeEvent(evt, refresh));
    return () => {
      window.removeEventListener('servecircle:worker-job-updated', refresh);
      unsubs.forEach((u) => u());
    };
  }, [token, syncJobs]);

  const mutateJob = useCallback(
    (jobId, updater, toastMessage = '') => {
      const cleanId = String(jobId || '').trim();
      let updatedTarget = null;
      setJobs((prev) => {
        const next = prev.map((j) => {
          if (j.id !== cleanId && j._id !== cleanId) return j;
          updatedTarget = typeof updater === 'function' ? updater(j) : { ...j, ...updater };
          return updatedTarget;
        });
        saveStoredPreviewMap(storageKey, next);
        return next;
      });
      if (updatedTarget?.isLiveBackend) {
        persistWorkflowSnapshot(updatedTarget);
      }
      if (toastMessage) showToast(toastMessage);
    },
    [storageKey, persistWorkflowSnapshot, showToast]
  );

  const handleJobAction = async (jobId, newStatus) => {
    const cleanId = String(jobId || '').trim();
    const target = jobs.find((j) => j.id === cleanId || j._id === cleanId);

    if (target?.isLiveBackend && token) {
      setBusyJobId(cleanId);
      try {
        if (target.isPendingRequest) {
          if (newStatus === 'accepted') {
            await respondToJobRequest(
              token,
              cleanId,
              target.bookingMode === 'ADVANCE' ? 'advance' : 'accept',
              target.bookingMode === 'ADVANCE' ? { decision: 'ACCEPT' } : {}
            );
            showToast('Live job accepted!');
          } else {
            await respondToJobRequest(
              token,
              cleanId,
              target.bookingMode === 'ADVANCE' ? 'advance' : 'ignore',
              target.bookingMode === 'ADVANCE' ? { decision: 'REJECT' } : {}
            );
            showToast('Request declined.');
          }
        } else if (newStatus === 'completed') {
          const res = await updateWorkerJobStatus(token, cleanId, 'COMPLETED', {});
          showToast(
            res?.booking?.status === 'CLOSED'
              ? 'Payment Done! Service completed.'
              : 'Work finished! Waiting for customer payment.'
          );
        } else if (newStatus === 'accepted') {
          mutateJob(cleanId, { status: 'accepted', currentStage: 1 }, 'Job resumed.');
        }
        await syncJobs();
      } catch (err) {
        showToast(err.message || 'Could not update live job');
      } finally {
        setBusyJobId(null);
      }
      return;
    }

    mutateJob(
      cleanId,
      (j) => ({
        ...j,
        status: newStatus,
        currentStage: newStatus === 'accepted' ? 1 : j.currentStage,
      }),
      newStatus === 'accepted'
        ? 'Job accepted & ready at Stage 1!'
        : newStatus === 'rejected'
          ? 'Job declined.'
          : 'Job status updated.'
    );
  };

  const advanceStage = async (jobId) => {
    const cleanId = String(jobId || '').trim();
    const target = jobs.find((j) => j.id === cleanId || j._id === cleanId);
    if (!target) return;

    const curStage = target.currentStage || 1;

    if (target.isLiveBackend && token) {
      setBusyJobId(cleanId);
      try {
        const bStatus = String(target.backendStatus || '').toUpperCase();
        if (curStage === 1) {
          if (bStatus === 'ACCEPTED' || bStatus === 'CONFIRMED') {
            await updateWorkerJobStatus(token, cleanId, 'EN_ROUTE', {});
          }
          mutateJob(cleanId, { currentStage: 2, status: 'in-progress' }, 'En Route · Stage 2 started');
        } else if (curStage === 2) {
          if (bStatus === 'ACCEPTED' || bStatus === 'CONFIRMED') {
            await updateWorkerJobStatus(token, cleanId, 'EN_ROUTE', {});
            await updateWorkerJobStatus(token, cleanId, 'ARRIVED', {});
          } else if (bStatus === 'EN_ROUTE') {
            await updateWorkerJobStatus(token, cleanId, 'ARRIVED', {});
          }
          mutateJob(
            cleanId,
            { currentStage: 3, status: 'in-progress' },
            'Arrived at site — Verify Customer OTP to finish Stage 3'
          );
        } else {
          if (bStatus === 'ARRIVED') {
            showToast('Enter 4-digit Customer Start OTP in toolbar first.');
            setBusyJobId(null);
            return;
          }
          if (bStatus === 'COMPLETED') {
            showToast('Work finished — waiting for customer to complete payment.');
            setBusyJobId(null);
            return;
          }
          const res = await updateWorkerJobStatus(token, cleanId, 'COMPLETED', {
            completionNotes: `Completed via ${category} Operations Cockpit`,
          });
          const isClosed = res?.booking?.status === 'CLOSED';
          mutateJob(
            cleanId,
            { currentStage: 3, status: isClosed ? 'completed' : 'in-progress' },
            isClosed ? 'Payment Done! Service completed.' : 'Work finished! Waiting for customer payment.'
          );
        }
        await syncJobs();
      } catch (err) {
        showToast(err.message || 'Could not update live booking stage');
      } finally {
        setBusyJobId(null);
      }
      return;
    }

    if (curStage < 3) {
      const nextStage = curStage + 1;
      mutateJob(
        cleanId,
        { currentStage: nextStage, status: 'in-progress' },
        `Moved to Stage ${nextStage}/3: ${target.stages?.[nextStage - 1]?.label || ''}`
      );
    } else {
      mutateJob(cleanId, { currentStage: 3, status: 'completed' }, 'Order completed successfully!');
    }
  };

  const jumpToStage = (jobId, stageNum) => {
    const cleanId = String(jobId || '').trim();
    const target = jobs.find((j) => j.id === cleanId || j._id === cleanId);
    if (!target || target.status === 'rejected' || target.status === 'pending') return;
    if (target.isLiveBackend) {
      showToast('Use Next Stage / OTP bar to advance live bookings.');
      return;
    }
    const clamped = Math.max(1, Math.min(3, Number(stageNum) || 1));
    mutateJob(
      cleanId,
      { currentStage: clamped, status: clamped === 1 ? 'accepted' : 'in-progress' },
      `Switched to Stage ${clamped}/3`
    );
  };

  const verifyOtpAndStart = async (jobId, otp) => {
    if (!token) return;
    setBusyJobId(jobId);
    try {
      await verifyWorkerOtp(token, jobId, String(otp || '').trim(), true);
      mutateJob(jobId, { currentStage: 3, status: 'in-progress' }, 'OTP Verified · Execution Started!');
      await syncJobs();
    } catch (err) {
      showToast(err.message || 'Invalid Start OTP');
    } finally {
      setBusyJobId(null);
    }
  };

  const uploadQuickProof = async (jobId, stage = 'AFTER_SERVICE', imageUrl) => {
    if (!token || !imageUrl) return;
    setBusyJobId(jobId);
    try {
      await uploadBookingProof(token, jobId, { stage, imageUrl, caption: `${category} ${stage}` });
      showToast(`${stage.replace('_', ' ')} photo uploaded!`);
      await syncJobs();
    } catch (err) {
      showToast(err.message || 'Proof upload failed');
    } finally {
      setBusyJobId(null);
    }
  };

  const toggleChecklist = (jobId, section, keyOrIdx) => {
    let feedback = 'Checklist protocol verified.';
    mutateJob(jobId, (j) => {
      if (Array.isArray(j[section])) {
        const list = [...j[section]];
        if (typeof list[keyOrIdx] === 'object' && list[keyOrIdx] !== null) {
          const item = { ...list[keyOrIdx] };

          if (item.sent !== undefined) {
            item.sent = !item.sent;
            item.status = item.sent ? 'Sent to Parent ✓' : 'Pending Upload';
            feedback = item.sent ? 'Video update sent to Pet Parent!' : 'Video update marked pending.';
          } else if (item.done !== undefined) {
            item.done = !item.done;
            feedback = item.done ? `${item.name} marked Ready!` : `${item.name} marked Pending.`;
          } else if (item.packed !== undefined) {
            item.packed = !item.packed;
            feedback = item.packed ? `${item.item} packed & loaded!` : `${item.item} unpacked.`;
          } else if (item.washed !== undefined) {
            item.washed = !item.washed;
            feedback = item.washed ? `${item.bay} marked Cleaned!` : `${item.bay} marked Pending.`;
          } else if (typeof item.status === 'string') {
            if (section === 'students') {
              item.status =
                item.status === 'Pending'
                  ? 'Boarded'
                  : item.status === 'Boarded'
                    ? 'Dropped / Safe'
                    : 'Pending';
              feedback = `${item.name}: ${item.status}`;
            } else if (section === 'passengers') {
              item.status =
                item.status === 'Confirmed'
                  ? 'Boarded'
                  : item.status === 'Boarded'
                    ? 'Dropped / Safe'
                    : 'Confirmed';
              feedback = `${item.name}: ${item.status}`;
            } else if (section === 'transitWaypoints') {
              item.status =
                item.status === 'Pending'
                  ? 'Active'
                  : item.status === 'Active'
                    ? 'Passed'
                    : 'Pending';
              feedback = `${item.point}: ${item.status}`;
            } else if (section === 'timeline') {
              item.status =
                item.status === 'Pending'
                  ? 'In Progress'
                  : item.status === 'In Progress'
                    ? 'Completed'
                    : 'Pending';
              feedback = `${item.slot} marked ${item.status}`;
            } else {
              item.status = item.status === 'Completed' ? 'Pending' : 'Completed';
            }
          }
          list[keyOrIdx] = item;
        }
        return { ...j, [section]: list };
      }
      if (j[section] && typeof j[section] === 'object') {
        const nextVal = !j[section][keyOrIdx];
        feedback = nextVal ? 'Protocol check verified ✓' : 'Protocol check unchecked';
        return {
          ...j,
          [section]: {
            ...j[section],
            [keyOrIdx]: nextVal,
          },
        };
      }
      return j;
    });
    showToast(feedback);
  };

  const resetDemoJobs = () => {
    try {
      localStorage.removeItem(storageKey);
    } catch {
      // ignore
    }
    syncJobs();
    showToast('Preview jobs & checklists reset to defaults.');
  };

  const currentJob = jobs.find((j) => j.id === selectedJobId) || jobs[0] || null;

  return {
    jobs,
    setJobs,
    selectedJobId,
    setSelectedJobId,
    currentJob,
    busyJobId,
    mutateJob,
    handleJobAction,
    advanceStage,
    jumpToStage,
    verifyOtpAndStart,
    uploadQuickProof,
    toggleChecklist,
    resetDemoJobs,
    toastMsg,
    showToast,
  };
}
