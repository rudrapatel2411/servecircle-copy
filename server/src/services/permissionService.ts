import { SkillApprovalStatus, TrainingEnrollmentStatus, TrainingStatus, WorkerLevel } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { TtlCache } from '../lib/ttlCache.js';
import { getCatalogMaps } from '../lib/catalogLookup.js';

const workerAccessCache = new TtlCache<WorkerAccessSummary>(500);
const WORKER_ACCESS_TTL_MS = 20_000;

export function invalidateWorkerAccessCache(userId?: string) {
  if (userId) {
    workerAccessCache.del(userId);
  } else {
    workerAccessCache.clear();
  }
}

export interface WorkerAccessSummary {
  workerStatus: string;
  highestLevel: WorkerLevel | null;
  approvedSkillsCount: number;
  approvedCategories: string[];
  canAccessOnboarding: boolean;
  canAccessTraining: boolean;
  canAccessSupervisedJobs: boolean;
  canAccessIndependentJobs: boolean;
  canAccessJobRequests: boolean;
  canAccessSchedule: boolean;
  canAccessEarnings: boolean;
  allowedMenus: string[];
  lockReason: string | null;
}

export async function computeWorkerAccess(
  userId: string,
  options?: { bypassCache?: boolean }
): Promise<WorkerAccessSummary> {
  if (options?.bypassCache) {
    workerAccessCache.del(userId);
  }

  return workerAccessCache.getOrSet(userId, WORKER_ACCESS_TTL_MS, async () => {
    const [profile, catalogMaps] = await Promise.all([
      prisma.workerProfile.findUnique({
        where: { userId },
        select: {
          id: true,
          approvedSkills: {
            where: { approvalStatus: SkillApprovalStatus.ACTIVE },
            select: { id: true, skillId: true, currentLevel: true },
          },
          trainingProgress: {
            select: { status: true },
          },
          rookieEnrollments: {
            where: {
              status: {
                in: [
                  TrainingEnrollmentStatus.REQUESTED,
                  TrainingEnrollmentStatus.APPROVED_SCHEDULED,
                  TrainingEnrollmentStatus.IN_TRAINING,
                ],
              },
            },
            select: { id: true, status: true },
          },
          skillApplications: {
            select: { status: true },
          },
        },
      }),
      getCatalogMaps(),
    ]);

  if (!profile) {
    return {
      workerStatus: 'incomplete_profile',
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
      allowedMenus: ['dashboard', 'profile', 'notifications'],
      lockReason: 'Complete your worker profile and apply for a skill to begin onboarding.',
    };
  }

  const activeApproved = profile.approvedSkills;
  const hasSenior = activeApproved.some((s) => s.currentLevel === WorkerLevel.SENIOR);
  const hasJunior = activeApproved.some((s) => s.currentLevel === WorkerLevel.JUNIOR);
  const hasRookie = activeApproved.some((s) => s.currentLevel === WorkerLevel.ROOKIE);
  const hasAssignedTraining =
    profile.trainingProgress.some(
      (t) => t.status === TrainingStatus.ASSIGNED || t.status === TrainingStatus.IN_PROGRESS || t.status === TrainingStatus.COMPLETED
    ) || profile.rookieEnrollments.length > 0;

  let highestLevel: WorkerLevel | null = null;
  if (hasSenior) highestLevel = WorkerLevel.SENIOR;
  else if (hasJunior) highestLevel = WorkerLevel.JUNIOR;
  else if (hasRookie) highestLevel = WorkerLevel.ROOKIE;

  let workerStatus = 'pending_application';
  if (hasSenior) workerStatus = 'approved_senior';
  else if (hasJunior) workerStatus = 'approved_junior';
  else if (hasRookie) workerStatus = 'approved_rookie';
  else if (profile.skillApplications.some((a) => a.status === 'ASSESSMENT_SCHEDULED')) {
    workerStatus = 'assessment_scheduled';
  } else if (profile.skillApplications.some((a) => a.status === 'APPROVED_FOR_ASSESSMENT')) {
    workerStatus = 'awaiting_scheduling';
  } else if (profile.skillApplications.some((a) => a.status === 'INFO_REQUESTED')) {
    workerStatus = 'info_requested';
  } else if (profile.skillApplications.some((a) => a.status === 'RETEST_REQUIRED')) {
    workerStatus = 'retest_required';
  } else if (profile.skillApplications.some((a) => a.status === 'SUBMITTED' || a.status === 'UNDER_REVIEW')) {
    workerStatus = 'under_review';
  } else if (profile.skillApplications.length > 0 && profile.skillApplications.every((a) => a.status === 'REJECTED')) {
    workerStatus = 'rejected';
  }

  // Rookies & pre-Junior onboarding workers always get Training access until promoted to Junior/Senior
  const canAccessTraining = (!hasJunior && !hasSenior) || profile.rookieEnrollments.length > 0 || (hasRookie && hasAssignedTraining);
  const canAccessSupervisedJobs = hasJunior;
  const canAccessIndependentJobs = hasSenior;
  const canAccessJobRequests = canAccessIndependentJobs || canAccessSupervisedJobs;
  const canAccessSchedule = canAccessJobRequests;
  const canAccessEarnings = canAccessJobRequests;

  const allowedMenus = ['dashboard', 'profile', 'applications', 'appointments', 'notifications'];
  if (canAccessTraining) allowedMenus.push('training');
  if (canAccessJobRequests) allowedMenus.push('jobs');
  if (canAccessSchedule) allowedMenus.push('schedule');
  if (canAccessEarnings) allowedMenus.push('earnings');

  const approvedCategories = Array.from(
    new Set(
      activeApproved
        .map((s) => catalogMaps.skillsById.get(s.skillId)?.category?.name)
        .filter((name): name is string => Boolean(name))
    )
  );

  let lockReason: string | null = null;
  if (!canAccessJobRequests) {
    if (hasRookie) {
      lockReason = 'You are currently at Rookie level. Complete your assigned training before unlocking customer job operations.';
    } else {
      lockReason = 'Operational job menus unlock only after your skill passes practical assessment and is approved at Junior or Senior level.';
    }
  }

  return {
    workerStatus,
    highestLevel,
    approvedSkillsCount: activeApproved.length,
    approvedCategories,
    canAccessOnboarding: true,
    canAccessTraining,
    canAccessSupervisedJobs,
    canAccessIndependentJobs,
    canAccessJobRequests,
    canAccessSchedule,
    canAccessEarnings,
    allowedMenus,
    lockReason,
  };
  });
}
