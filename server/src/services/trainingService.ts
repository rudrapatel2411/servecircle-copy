import {
  AccountStatus,
  ApplicationStatus,
  DailyAttendanceStatus,
  Prisma,
  SkillApprovalStatus,
  TrainingEnrollmentStatus,
  TrainingTestResult,
  TrainingTestType,
  UserRole,
  WorkerLevel,
} from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { AppError } from '../lib/errors.js';
import { createNotification } from './notificationService.js';
import { recordAdminAudit } from './auditService.js';
import { emitToRoom } from './realtime.js';
import { invalidateWorkerAccessCache } from './permissionService.js';

export async function notifyCityManagersForRookie(params: {
  city?: string | null;
  centreId?: string | null;
  title: string;
  message: string;
  metadata?: Prisma.InputJsonValue;
}) {
  try {
    const cityFilter = params.city?.trim() || undefined;
    const managers = await prisma.user.findMany({
      where: {
        role: UserRole.MANAGER,
        accountStatus: AccountStatus.ACTIVE,
        ...(params.centreId
          ? {
              OR: [
                { managedCentreId: params.centreId },
                ...(cityFilter ? [{ city: { equals: cityFilter, mode: 'insensitive' as const }, managedCentreId: null }] : []),
              ],
            }
          : cityFilter
            ? { city: { equals: cityFilter, mode: 'insensitive' as const } }
            : {}),
      },
      select: { id: true },
    });

    for (const mgr of managers) {
      await createNotification({
        userId: mgr.id,
        type: 'ROOKIE_TRAINING_REQUEST',
        title: params.title,
        message: params.message,
        metadata: {
          actionUrl: '/manager/training',
          ...((params.metadata as Record<string, unknown>) || {}),
        },
      });
      emitToRoom(`manager:${mgr.id}`, 'notification:new', {
        title: params.title,
        message: params.message,
        priority: 'HIGH',
        actionUrl: '/manager/training',
      });
    }
  } catch {
    // Non-blocking notification helper
  }
}

const ACTIVE_ENROLLMENT_STATUSES: TrainingEnrollmentStatus[] = [
  TrainingEnrollmentStatus.REQUESTED,
  TrainingEnrollmentStatus.APPROVED_SCHEDULED,
  TrainingEnrollmentStatus.IN_TRAINING,
];

const DROPOUT_COOLDOWN_DAYS = 7;
const MAX_EXTRA_DAYS_TOTAL = 21;

export function startOfUtcDay(dateInput: Date | string): Date {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

export function addDaysUtc(d: Date, days: number): Date {
  const next = new Date(d.getTime());
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

export function formatDateIso(d: Date | null | undefined): string | null {
  if (!d) return null;
  return d.toISOString().slice(0, 10);
}

export function enrichTestsWithLockState<
  T extends {
    id: string;
    testType: TrainingTestType;
    weekNumber: number | null;
    scheduledDate: Date;
    result: TrainingTestResult;
  }
>(tests: T[]) {
  const todayUtc = startOfUtcDay(new Date());
  const hasPendingWeekly = tests.some(
    (t) => t.testType === TrainingTestType.WEEKLY_TEST && t.result === TrainingTestResult.PENDING
  );

  return tests.map((t) => {
    const schedUtc = startOfUtcDay(t.scheduledDate);
    const schedIso = formatDateIso(schedUtc) || '';
    const diffDays = Math.ceil((schedUtc.getTime() - todayUtc.getTime()) / 86400000);

    let isUnlocked = true;
    let unlocksInDays = 0;
    let lockReason: string | null = null;

    if (diffDays > 0) {
      isUnlocked = false;
      unlocksInDays = diffDays;
      lockReason =
        t.testType === TrainingTestType.FINAL_TEST
          ? `Final Test unlocks on ${schedIso} (in ${diffDays} day${diffDays === 1 ? '' : 's'}).`
          : `Week ${t.weekNumber} Test unlocks on ${schedIso} (in ${diffDays} day${diffDays === 1 ? '' : 's'}).`;
    } else if (t.testType === TrainingTestType.FINAL_TEST && hasPendingWeekly) {
      isUnlocked = false;
      lockReason = 'Pending Weekly Test(s) must be graded before Final Test unlocks.';
    }

    return {
      ...t,
      scheduledDateIso: schedIso,
      isUnlocked,
      unlocksInDays,
      lockReason,
    };
  });
}

export function parseYoutubeVideoId(raw: string): { videoId: string; youtubeUrl: string; thumbnailUrl: string } {
  const trimmed = raw.trim();
  let videoId = '';

  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([A-Za-z0-9_-]{11})/,
    /^([A-Za-z0-9_-]{11})$/,
  ];

  for (const rx of patterns) {
    const m = trimmed.match(rx);
    if (m?.[1]) {
      videoId = m[1];
      break;
    }
  }

  if (!videoId) {
    throw new AppError(400, 'Invalid YouTube video URL or 11-character video ID', 'INVALID_YOUTUBE_URL');
  }

  return {
    videoId,
    youtubeUrl: `https://www.youtube.com/watch?v=${videoId}`,
    thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
  };
}

export function computeEnrollmentMetrics(
  enrollment: {
    status: TrainingEnrollmentStatus;
    startDate: Date | null;
    expectedEndDate: Date | null;
    baseDays: number;
    extraDaysAdded: number;
    minAttendancePct: number;
    consecutiveAbsences: number;
  },
  attendances: Array<{ status: DailyAttendanceStatus; attendanceDate: Date }>,
  videos: Array<{ isRequired: boolean; isCompleted: boolean }>,
  tests: Array<{ testType: TrainingTestType; result: TrainingTestResult }>
) {
  let present = 0;
  let late = 0;
  let absent = 0;
  let excused = 0;
  let holiday = 0;

  for (const a of attendances) {
    if (a.status === DailyAttendanceStatus.PRESENT) present += 1;
    else if (a.status === DailyAttendanceStatus.LATE) late += 1;
    else if (a.status === DailyAttendanceStatus.ABSENT) absent += 1;
    else if (a.status === DailyAttendanceStatus.EXCUSED_LEAVE) excused += 1;
    else if (a.status === DailyAttendanceStatus.CENTRE_HOLIDAY) holiday += 1;
  }

  const workingDaysMarked = present + late + absent;
  const attendedDays = present + late;
  const attendancePct = workingDaysMarked > 0 ? Math.round((attendedDays / workingDaysMarked) * 100) : 100;

  const totalPlannedDays = enrollment.baseDays + enrollment.extraDaysAdded;
  let currentDayNumber = 0;
  if (enrollment.startDate) {
    const today = startOfUtcDay(new Date());
    const start = startOfUtcDay(enrollment.startDate);
    if (today >= start) {
      const diff = Math.floor((today.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;
      currentDayNumber = Math.min(diff, totalPlannedDays);
    }
  }

  const requiredVideos = videos.filter((v) => v.isRequired);
  const completedRequiredVideos = requiredVideos.filter((v) => v.isCompleted).length;
  const allVideosCompleted = requiredVideos.length === 0 || completedRequiredVideos >= requiredVideos.length;

  const finalTest = tests.find((t) => t.testType === TrainingTestType.FINAL_TEST);
  const finalTestPassed = finalTest?.result === TrainingTestResult.PASS;

  const attendanceMet = workingDaysMarked > 0 && attendancePct >= enrollment.minAttendancePct;
  const eligibleForFinalTest = allVideosCompleted && attendanceMet;
  const readyForJuniorPromotion = eligibleForFinalTest && finalTestPassed;
  const isAtRisk =
    enrollment.status === TrainingEnrollmentStatus.IN_TRAINING &&
    (enrollment.consecutiveAbsences >= 3 || (workingDaysMarked >= 5 && attendancePct < enrollment.minAttendancePct));

  return {
    presentDays: present,
    lateDays: late,
    absentDays: absent,
    excusedDays: excused,
    holidayDays: holiday,
    workingDaysMarked,
    attendedDays,
    attendancePct,
    minAttendancePct: enrollment.minAttendancePct,
    totalPlannedDays,
    currentDayNumber,
    requiredVideosCount: requiredVideos.length,
    completedVideosCount: completedRequiredVideos,
    allVideosCompleted,
    finalTestPassed,
    attendanceMet,
    eligibleForFinalTest,
    readyForJuniorPromotion,
    isAtRisk,
    remainingExtensionDays: Math.max(0, MAX_EXTRA_DAYS_TOTAL - enrollment.extraDaysAdded),
  };
}

async function recalculateEnrollmentCounters(tx: Prisma.TransactionClient, enrollmentId: string) {
  const rows = await tx.trainingAttendance.findMany({
    where: { enrollmentId },
    orderBy: { attendanceDate: 'asc' },
  });

  let present = 0;
  let absent = 0;
  let late = 0;
  let trailingAbsences = 0;

  for (const r of rows) {
    if (r.status === DailyAttendanceStatus.PRESENT) {
      present += 1;
      trailingAbsences = 0;
    } else if (r.status === DailyAttendanceStatus.LATE) {
      late += 1;
      trailingAbsences = 0;
    } else if (r.status === DailyAttendanceStatus.ABSENT) {
      absent += 1;
      trailingAbsences += 1;
    }
    // CENTRE_HOLIDAY & EXCUSED_LEAVE preserve trailingAbsences without resetting or adding
  }

  return tx.rookieTrainingEnrollment.update({
    where: { id: enrollmentId },
    data: {
      presentDaysCount: present,
      absentDaysCount: absent,
      lateDaysCount: late,
      consecutiveAbsences: trailingAbsences,
    },
  });
}

async function getMergedVideosForEnrollment(enrollmentId: string, skillId: string) {
  const [videos, views] = await Promise.all([
    prisma.trainingVideo.findMany({
      where: {
        isActive: true,
        OR: [{ skillId: null }, { skillId }],
      },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    }),
    prisma.rookieVideoView.findMany({
      where: { enrollmentId },
    }),
  ]);

  const viewMap = new Map(views.map((v) => [v.videoId, v]));
  return videos.map((vid) => {
    const view = viewMap.get(vid.id);
    return {
      ...vid,
      isCore: vid.skillId === null,
      openedCount: view?.openedCount ?? 0,
      firstOpenedAt: view?.firstOpenedAt ?? null,
      lastOpenedAt: view?.lastOpenedAt ?? null,
      isCompleted: view?.isCompleted ?? false,
      completedAt: view?.completedAt ?? null,
    };
  });
}

async function hydrateEnrollment(enrollmentId: string) {
  const enrollment = await prisma.rookieTrainingEnrollment.findUnique({
    where: { id: enrollmentId },
    include: {
      workerProfile: {
        include: {
          user: { select: { id: true, fullName: true, email: true, phone: true, city: true, avatarUrl: true } },
        },
      },
      skill: { include: { category: true } },
      centre: true,
      attendances: { orderBy: { attendanceDate: 'asc' } },
      tests: {
        include: { gradedBy: { select: { id: true, fullName: true } } },
        orderBy: [{ scheduledDate: 'asc' }, { weekNumber: 'asc' }],
      },
    },
  });

  if (!enrollment) return null;

  const videos = await getMergedVideosForEnrollment(enrollment.id, enrollment.skillId);
  const enrichedTests = enrichTestsWithLockState(enrollment.tests);
  const metrics = computeEnrollmentMetrics(enrollment, enrollment.attendances, videos, enrichedTests);

  return {
    ...enrollment,
    startDateIso: formatDateIso(enrollment.startDate),
    expectedEndDateIso: formatDateIso(enrollment.expectedEndDate),
    tests: enrichedTests,
    videos,
    metrics,
  };
}

async function getWorkerProfileByUserId(userId: string) {
  const profile = await prisma.workerProfile.findUnique({
    where: { userId },
    include: {
      user: { select: { id: true, fullName: true, city: true } },
      approvedSkills: {
        where: { approvalStatus: SkillApprovalStatus.ACTIVE },
      },
    },
  });
  if (!profile) {
    throw new AppError(404, 'Worker profile not found', 'PROFILE_NOT_FOUND');
  }
  return profile;
}

// ── Worker / Rookie Endpoints Logic ─────────────────────────────────────────

export async function getWorkerTrainingCatalog(userId: string) {
  const profile = await getWorkerProfileByUserId(userId);
  const approvedMap = new Map(profile.approvedSkills.map((s) => [s.skillId, s.currentLevel]));

  const categories = await prisma.serviceCategory.findMany({
    where: { isActive: true },
    orderBy: { sortOrder: 'asc' },
    include: {
      skills: {
        where: { isActive: true },
        orderBy: { name: 'asc' },
        include: {
          _count: {
            select: { trainingVideos: { where: { isActive: true } } },
          },
        },
      },
    },
  });

  const coreVideoCount = await prisma.trainingVideo.count({
    where: { isActive: true, skillId: null },
  });

  return categories.map((cat) => ({
    id: cat.id,
    slug: cat.slug,
    name: cat.name,
    description: cat.description,
    skills: cat.skills.map((s) => ({
      id: s.id,
      slug: s.slug,
      name: s.name,
      description: s.description,
      isTrainingAvailable: s.isTrainingAvailable,
      trainingDays: s.trainingDays,
      minAttendancePct: s.minAttendancePct,
      trainingUnavailableReason: s.trainingUnavailableReason,
      videoCount: coreVideoCount + s._count.trainingVideos,
      workerSkillLevel: approvedMap.get(s.id) ?? null,
    })),
  }));
}

export async function getWorkerTrainingState(userId: string) {
  const profile = await getWorkerProfileByUserId(userId);

  const [enrollments, centres] = await Promise.all([
    prisma.rookieTrainingEnrollment.findMany({
      where: { workerProfileId: profile.id },
      orderBy: { createdAt: 'desc' },
      select: { id: true, status: true, disabledAt: true, disabledReason: true, skillId: true, createdAt: true },
    }),
    prisma.assessmentCentre.findMany({
      where: { isActive: true },
      orderBy: { city: 'asc' },
    }),
  ]);

  const activeRow = enrollments.find((e) => ACTIVE_ENROLLMENT_STATUSES.includes(e.status));
  const activeEnrollment = activeRow ? await hydrateEnrollment(activeRow.id) : null;

  const pastRows = enrollments.filter((e) => !ACTIVE_ENROLLMENT_STATUSES.includes(e.status));
  const latestPast = pastRows[0] ? await hydrateEnrollment(pastRows[0].id) : null;

  const dropouts = enrollments.filter((e) => e.status === TrainingEnrollmentStatus.DROPPED_OUT);
  const lastDropout = dropouts[0];
  let inCooldown = false;
  let cooldownEndsAt: Date | null = null;
  if (lastDropout?.disabledAt) {
    const end = addDaysUtc(lastDropout.disabledAt, DROPOUT_COOLDOWN_DAYS);
    if (end > new Date()) {
      inCooldown = true;
      cooldownEndsAt = end;
    }
  }

  return {
    activeEnrollment,
    latestPastEnrollment: latestPast,
    previousDropoutsCount: dropouts.length,
    cooldown: {
      inCooldown,
      cooldownEndsAt,
      cooldownDays: DROPOUT_COOLDOWN_DAYS,
    },
    centres,
  };
}

export async function requestRookieTraining(
  userId: string,
  input: { skillId: string; preferredCentreId?: string; requestNotes?: string }
) {
  const profile = await getWorkerProfileByUserId(userId);

  const skill = await prisma.serviceSkill.findUnique({
    where: { id: input.skillId },
    include: { category: true },
  });
  if (!skill || !skill.isActive) {
    throw new AppError(404, 'Service skill not found', 'SKILL_NOT_FOUND');
  }

  if (!skill.isTrainingAvailable || skill.trainingDays <= 0) {
    throw new AppError(
      400,
      skill.trainingUnavailableReason || `No training available for ${skill.name}. Please choose a centre-trainable skill.`,
      'NO_TRAINING_AVAILABLE'
    );
  }

  const alreadyCertified = profile.approvedSkills.find(
    (s) => s.skillId === skill.id && (s.currentLevel === WorkerLevel.JUNIOR || s.currentLevel === WorkerLevel.SENIOR)
  );
  if (alreadyCertified) {
    throw new AppError(
      409,
      `You are already certified at ${alreadyCertified.currentLevel} level for ${skill.name}.`,
      'ALREADY_CERTIFIED'
    );
  }

  const existingActive = await prisma.rookieTrainingEnrollment.findFirst({
    where: {
      workerProfileId: profile.id,
      status: { in: ACTIVE_ENROLLMENT_STATUSES },
    },
  });
  if (existingActive) {
    throw new AppError(
      409,
      'You already have an active or pending training request. Complete or close it before starting another.',
      'ACTIVE_TRAINING_EXISTS'
    );
  }

  const lastDropout = await prisma.rookieTrainingEnrollment.findFirst({
    where: {
      workerProfileId: profile.id,
      status: TrainingEnrollmentStatus.DROPPED_OUT,
    },
    orderBy: { disabledAt: 'desc' },
  });
  if (lastDropout?.disabledAt) {
    const cooldownEnds = addDaysUtc(lastDropout.disabledAt, DROPOUT_COOLDOWN_DAYS);
    if (cooldownEnds > new Date()) {
      throw new AppError(
        400,
        `Re-apply cooldown active after previous training dropout. You can submit a new request after ${cooldownEnds.toISOString().slice(0, 10)}.`,
        'DROPOUT_COOLDOWN_ACTIVE'
      );
    }
  }

  let centreId: string | null = null;
  if (input.preferredCentreId) {
    const centre = await prisma.assessmentCentre.findUnique({ where: { id: input.preferredCentreId } });
    if (centre?.isActive) centreId = centre.id;
  }

  const count = await prisma.rookieTrainingEnrollment.count();
  const enrollmentCode = `TRN-${3001 + count + Math.floor(Math.random() * 90)}`;

  const created = await prisma.rookieTrainingEnrollment.create({
    data: {
      enrollmentCode,
      workerProfileId: profile.id,
      skillId: skill.id,
      centreId,
      status: TrainingEnrollmentStatus.REQUESTED,
      requestNotes: input.requestNotes?.trim() || null,
      baseDays: skill.trainingDays,
      minAttendancePct: skill.minAttendancePct,
    },
  });

  await notifyCityManagersForRookie({
    city: profile.city || profile.user.city,
    centreId,
    title: `New Rookie Training Request: ${skill.name}`,
    message: `${profile.user.fullName} (${profile.workerCode}) requested ${skill.name} training (${enrollmentCode}). Review & assign a centre slot.`,
    metadata: { enrollmentId: created.id, enrollmentCode, skillId: skill.id, workerProfileId: profile.id },
  });

  return hydrateEnrollment(created.id);
}

export async function recordRookieVideoOpen(userId: string, videoId: string) {
  const profile = await getWorkerProfileByUserId(userId);
  const enrollment = await prisma.rookieTrainingEnrollment.findFirst({
    where: {
      workerProfileId: profile.id,
      status: { in: ACTIVE_ENROLLMENT_STATUSES },
    },
  });
  if (!enrollment) {
    throw new AppError(404, 'No active training enrollment found', 'ENROLLMENT_NOT_FOUND');
  }

  const video = await prisma.trainingVideo.findUnique({ where: { id: videoId } });
  if (!video || !video.isActive || (video.skillId !== null && video.skillId !== enrollment.skillId)) {
    throw new AppError(404, 'Training video not found for your course', 'VIDEO_NOT_FOUND');
  }

  const now = new Date();
  const existing = await prisma.rookieVideoView.findUnique({
    where: { enrollmentId_videoId: { enrollmentId: enrollment.id, videoId: video.id } },
  });

  const view = existing
    ? await prisma.rookieVideoView.update({
        where: { id: existing.id },
        data: {
          openedCount: { increment: 1 },
          lastOpenedAt: now,
          isCompleted: true,
          completedAt: existing.completedAt ?? now,
        },
      })
    : await prisma.rookieVideoView.create({
        data: {
          enrollmentId: enrollment.id,
          videoId: video.id,
          openedCount: 1,
          firstOpenedAt: now,
          lastOpenedAt: now,
          isCompleted: true,
          completedAt: now,
        },
      });

  return { view, youtubeUrl: video.youtubeUrl };
}

// ── Manager / Academy Operations ─────────────────────────────────────────────

export interface TrainingOverviewScope {
  city?: string;
  centreId?: string | null;
}

export async function getAdminTrainingOverview(scope?: TrainingOverviewScope) {
  const scopedCity = scope?.city?.trim() || undefined;
  const scopedCentreId = scope?.centreId || undefined;
  const cityFilter = scopedCity ? { equals: scopedCity, mode: 'insensitive' as const } : undefined;

  const enrollmentWhere: Prisma.RookieTrainingEnrollmentWhereInput = scopedCity
    ? scopedCentreId
      ? {
          OR: [
            { centreId: scopedCentreId },
            { centreId: null, workerProfile: { city: cityFilter } },
          ],
        }
      : {
          OR: [
            { centre: { city: cityFilter } },
            { centreId: null, workerProfile: { city: cityFilter } },
          ],
        }
    : {};

  const [enrollmentsRaw, centres, skills, videos, candidateRookies] = await Promise.all([
    prisma.rookieTrainingEnrollment.findMany({
      where: enrollmentWhere,
      include: {
        workerProfile: {
          include: {
            user: { select: { id: true, fullName: true, email: true, phone: true, city: true, avatarUrl: true } },
          },
        },
        skill: { include: { category: true } },
        centre: true,
        attendances: { orderBy: { attendanceDate: 'asc' } },
        tests: {
          include: { gradedBy: { select: { id: true, fullName: true } } },
          orderBy: [{ scheduledDate: 'asc' }, { weekNumber: 'asc' }],
        },
        videoViews: true,
      },
      orderBy: [{ createdAt: 'desc' }],
    }),
    prisma.assessmentCentre.findMany({
      where: {
        isActive: true,
        ...(cityFilter ? { city: cityFilter } : {}),
      },
      orderBy: { city: 'asc' },
    }),
    prisma.serviceSkill.findMany({
      where: { isActive: true },
      include: { category: true },
      orderBy: [{ category: { sortOrder: 'asc' } }, { name: 'asc' }],
    }),
    prisma.trainingVideo.findMany({
      where: { isActive: true },
      include: { skill: { include: { category: true } } },
      orderBy: [{ skillId: 'asc' }, { sortOrder: 'asc' }, { createdAt: 'desc' }],
    }),
    prisma.workerProfile.findMany({
      where: {
        ...(cityFilter ? { city: cityFilter } : {}),
        approvedSkills: {
          none: {
            approvalStatus: SkillApprovalStatus.ACTIVE,
            currentLevel: { in: [WorkerLevel.JUNIOR, WorkerLevel.SENIOR] },
          },
        },
        rookieEnrollments: {
          none: {},
        },
      },
      include: {
        user: { select: { id: true, fullName: true, email: true, phone: true, city: true, avatarUrl: true } },
        skillApplications: {
          include: { skill: { include: { category: true } } },
          orderBy: { submittedAt: 'desc' },
          take: 3,
        },
        approvedSkills: {
          include: { skill: { include: { category: true } } },
        },
      },
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  // Count prior dropouts per worker
  const dropoutCountByWorker = new Map<string, number>();
  for (const e of enrollmentsRaw) {
    if (e.status === TrainingEnrollmentStatus.DROPPED_OUT) {
      dropoutCountByWorker.set(e.workerProfileId, (dropoutCountByWorker.get(e.workerProfileId) ?? 0) + 1);
    }
  }

  const enrollments = enrollmentsRaw.map((e) => {
    const skillVideos = videos.filter((v) => v.skillId === null || v.skillId === e.skillId);
    const viewMap = new Map(e.videoViews.map((vw) => [vw.videoId, vw]));
    const videoProgressList = skillVideos.map((v) => {
      const view = viewMap.get(v.id);
      return {
        id: v.id,
        title: v.title,
        channelName: v.channelName,
        thumbnailUrl: v.thumbnailUrl,
        youtubeUrl: v.youtubeUrl,
        durationLabel: v.durationLabel,
        isCore: v.skillId === null,
        isRequired: v.isRequired,
        isCompleted: view?.isCompleted ?? false,
        openedCount: view?.openedCount ?? 0,
      };
    });
    const enrichedTests = enrichTestsWithLockState(e.tests);
    const metrics = computeEnrollmentMetrics(e, e.attendances, videoProgressList, enrichedTests);
    return {
      ...e,
      startDateIso: formatDateIso(e.startDate),
      expectedEndDateIso: formatDateIso(e.expectedEndDate),
      previousDropoutsCount: dropoutCountByWorker.get(e.workerProfileId) ?? 0,
      tests: enrichedTests,
      videoProgressList,
      metrics,
    };
  });

  return { enrollments, unassignedRookies: candidateRookies, centres, skills, videos };
}

export const getManagerTrainingOverview = getAdminTrainingOverview;

export async function updateEnrollmentSchedule(
  adminId: string,
  enrollmentId: string,
  input: {
    centreId: string;
    startDate: string;
    dailyStartTime: string;
    dailyEndTime: string;
    weeklyOffDay?: number;
  }
) {
  if (input.dailyStartTime >= input.dailyEndTime) {
    throw new AppError(400, 'Daily end time must be after daily start time', 'INVALID_TIME_SLOT');
  }

  const enrollment = await prisma.rookieTrainingEnrollment.findUnique({
    where: { id: enrollmentId },
    include: { workerProfile: true, skill: true },
  });
  if (!enrollment) throw new AppError(404, 'Enrollment not found', 'NOT_FOUND');
  if (
    enrollment.status !== TrainingEnrollmentStatus.IN_TRAINING &&
    enrollment.status !== TrainingEnrollmentStatus.APPROVED_SCHEDULED
  ) {
    throw new AppError(400, 'Only scheduled or active enrollments can update schedule', 'INVALID_STATE');
  }

  const centre = await prisma.assessmentCentre.findUnique({ where: { id: input.centreId } });
  if (!centre || !centre.isActive) throw new AppError(404, 'Centre not found', 'CENTRE_NOT_FOUND');

  const startDate = startOfUtcDay(input.startDate);
  const totalDays = enrollment.baseDays + enrollment.extraDaysAdded;
  const expectedEndDate = addDaysUtc(startDate, Math.max(0, totalDays - 1));
  const today = startOfUtcDay(new Date());
  const nextStatus =
    startDate <= today ? TrainingEnrollmentStatus.IN_TRAINING : TrainingEnrollmentStatus.APPROVED_SCHEDULED;

  await prisma.$transaction(async (tx) => {
    await tx.rookieTrainingEnrollment.update({
      where: { id: enrollment.id },
      data: {
        centreId: centre.id,
        status: nextStatus,
        dailyStartTime: input.dailyStartTime,
        dailyEndTime: input.dailyEndTime,
        weeklyOffDay: input.weeklyOffDay ?? enrollment.weeklyOffDay,
        startDate,
        expectedEndDate,
      },
    });
    await tx.trainingTestRecord.updateMany({
      where: { enrollmentId: enrollment.id, testType: TrainingTestType.FINAL_TEST, result: TrainingTestResult.PENDING },
      data: { scheduledDate: expectedEndDate },
    });
    const pendingWeeklies = await tx.trainingTestRecord.findMany({
      where: { enrollmentId: enrollment.id, testType: TrainingTestType.WEEKLY_TEST, result: TrainingTestResult.PENDING },
    });
    for (const wt of pendingWeeklies) {
      if (wt.weekNumber) {
        await tx.trainingTestRecord.update({
          where: { id: wt.id },
          data: { scheduledDate: addDaysUtc(startDate, wt.weekNumber * 7 - 1) },
        });
      }
    }
    await createNotification(
      {
        userId: enrollment.workerProfile.userId,
        type: 'TRAINING_SCHEDULE_UPDATED',
        title: `Training Schedule Updated: ${enrollment.skill.name}`,
        message: `Updated batch: ${centre.name} (${input.dailyStartTime} - ${input.dailyEndTime}), starting ${formatDateIso(startDate)}.`,
        metadata: { enrollmentId: enrollment.id },
      },
      tx
    );
    await recordAdminAudit(
      {
        adminId,
        action: 'ROOKIE_TRAINING_SCHEDULE_UPDATED',
        targetType: 'RookieTrainingEnrollment',
        targetId: enrollment.id,
        newState: { centreId: centre.id, startDate: formatDateIso(startDate), dailyStartTime: input.dailyStartTime, dailyEndTime: input.dailyEndTime },
      },
      tx
    );
  });

  invalidateWorkerAccessCache(enrollment.workerProfile.userId);
  emitToRoom(`user:${enrollment.workerProfile.userId}`, 'notification:new', {
    title: `Training Schedule Updated: ${enrollment.skill.name}`,
    message: `Updated batch schedule (${input.dailyStartTime} - ${input.dailyEndTime}), starting ${input.startDate}.`,
    priority: 'NORMAL',
  });

  return hydrateEnrollment(enrollment.id);
}

export async function directScheduleRookie(
  adminId: string,
  input: {
    workerProfileId: string;
    skillId: string;
    centreId: string;
    startDate: string;
    dailyStartTime: string;
    dailyEndTime: string;
    weeklyOffDay?: number;
  }
) {
  const profile = await prisma.workerProfile.findUnique({
    where: { id: input.workerProfileId },
    include: { user: true },
  });
  if (!profile) throw new AppError(404, 'Worker profile not found', 'PROFILE_NOT_FOUND');

  const skill = await prisma.serviceSkill.findUnique({ where: { id: input.skillId } });
  if (!skill || !skill.isActive) throw new AppError(404, 'Skill not found', 'SKILL_NOT_FOUND');
  if (!skill.isTrainingAvailable || skill.trainingDays <= 0) {
    throw new AppError(400, skill.trainingUnavailableReason || 'No training available for this skill.', 'NO_TRAINING_AVAILABLE');
  }

  const existingActive = await prisma.rookieTrainingEnrollment.findFirst({
    where: { workerProfileId: profile.id, status: { in: ACTIVE_ENROLLMENT_STATUSES } },
  });
  if (existingActive) {
    throw new AppError(409, 'Rookie already has an active training enrollment', 'ACTIVE_TRAINING_EXISTS');
  }

  const count = await prisma.rookieTrainingEnrollment.count();
  const enrollmentCode = `TRN-${3001 + count + Math.floor(Math.random() * 90)}`;
  const created = await prisma.rookieTrainingEnrollment.create({
    data: {
      enrollmentCode,
      workerProfileId: profile.id,
      skillId: skill.id,
      centreId: input.centreId,
      status: TrainingEnrollmentStatus.REQUESTED,
      requestNotes: 'Enrolled & scheduled directly by Centre Manager',
      baseDays: skill.trainingDays,
      minAttendancePct: skill.minAttendancePct,
    },
  });

  return approveTrainingEnrollment(adminId, created.id, {
    centreId: input.centreId,
    startDate: input.startDate,
    dailyStartTime: input.dailyStartTime,
    dailyEndTime: input.dailyEndTime,
    weeklyOffDay: input.weeklyOffDay,
  });
}

export async function approveTrainingEnrollment(
  adminId: string,
  enrollmentId: string,
  input: {
    centreId: string;
    startDate: string;
    dailyStartTime: string;
    dailyEndTime: string;
    weeklyOffDay?: number;
  }
) {
  if (input.dailyStartTime >= input.dailyEndTime) {
    throw new AppError(400, 'Daily end time must be after daily start time', 'INVALID_TIME_SLOT');
  }

  const enrollment = await prisma.rookieTrainingEnrollment.findUnique({
    where: { id: enrollmentId },
    include: { workerProfile: true, skill: true },
  });
  if (!enrollment) {
    throw new AppError(404, 'Training enrollment not found', 'NOT_FOUND');
  }
  if (enrollment.status !== TrainingEnrollmentStatus.REQUESTED) {
    throw new AppError(400, 'Only pending REQUESTED enrollments can be approved', 'INVALID_STATE');
  }

  const centre = await prisma.assessmentCentre.findUnique({ where: { id: input.centreId } });
  if (!centre || !centre.isActive) {
    throw new AppError(404, 'Selected training centre not found', 'CENTRE_NOT_FOUND');
  }

  const startDate = startOfUtcDay(input.startDate);
  const totalDays = enrollment.baseDays + enrollment.extraDaysAdded;
  const expectedEndDate = addDaysUtc(startDate, Math.max(0, totalDays - 1));
  const today = startOfUtcDay(new Date());
  const nextStatus =
    startDate <= today ? TrainingEnrollmentStatus.IN_TRAINING : TrainingEnrollmentStatus.APPROVED_SCHEDULED;

  await prisma.$transaction(async (tx) => {
    await tx.rookieTrainingEnrollment.update({
      where: { id: enrollment.id },
      data: {
        centreId: centre.id,
        status: nextStatus,
        dailyStartTime: input.dailyStartTime,
        dailyEndTime: input.dailyEndTime,
        weeklyOffDay: input.weeklyOffDay ?? 0,
        startDate,
        expectedEndDate,
        approvedById: adminId,
        approvedAt: new Date(),
      },
    });

    // Ensure worker has a ROOKIE WorkerApprovedSkill if not already granted
    const existingSkill = await tx.workerApprovedSkill.findUnique({
      where: {
        workerProfileId_skillId: {
          workerProfileId: enrollment.workerProfileId,
          skillId: enrollment.skillId,
        },
      },
    });
    if (!existingSkill) {
      const app = await tx.workerSkillApplication.upsert({
        where: {
          workerProfileId_skillId: {
            workerProfileId: enrollment.workerProfileId,
            skillId: enrollment.skillId,
          },
        },
        update: { status: ApplicationStatus.APPROVED, reviewedById: adminId, reviewedAt: new Date() },
        create: {
          applicationCode: `APP-${enrollment.enrollmentCode}`,
          workerProfileId: enrollment.workerProfileId,
          skillId: enrollment.skillId,
          experienceYears: 0,
          experienceNotes: enrollment.requestNotes || 'Approved for Rookie Centre Training',
          status: ApplicationStatus.APPROVED,
          reviewedById: adminId,
          reviewedAt: new Date(),
        },
      });
      await tx.workerApprovedSkill.create({
        data: {
          workerProfileId: enrollment.workerProfileId,
          skillId: enrollment.skillId,
          applicationId: app.id,
          currentLevel: WorkerLevel.ROOKIE,
          approvalStatus: SkillApprovalStatus.ACTIVE,
          supervisedJobsRequired: 0,
          trainingCompleted: false,
          approvedById: adminId,
        },
      });
    }

    // Generate weekly tests every 7 days + Final Test
    const weekCount = Math.floor((totalDays - 1) / 7);
    const testRows: Prisma.TrainingTestRecordCreateManyInput[] = [];
    for (let w = 1; w <= weekCount; w++) {
      testRows.push({
        enrollmentId: enrollment.id,
        testType: TrainingTestType.WEEKLY_TEST,
        weekNumber: w,
        scheduledDate: addDaysUtc(startDate, w * 7 - 1),
        result: TrainingTestResult.PENDING,
      });
    }
    testRows.push({
      enrollmentId: enrollment.id,
      testType: TrainingTestType.FINAL_TEST,
      weekNumber: null,
      scheduledDate: expectedEndDate,
      result: TrainingTestResult.PENDING,
    });

    await tx.trainingTestRecord.createMany({ data: testRows });

    await createNotification(
      {
        userId: enrollment.workerProfile.userId,
        type: 'TRAINING_SCHEDULED',
        title: `Training Approved: ${enrollment.skill.name}`,
        message: `Report daily to ${centre.name} (${input.dailyStartTime} - ${input.dailyEndTime}) starting ${formatDateIso(startDate)}.`,
        metadata: { enrollmentId: enrollment.id },
      },
      tx
    );

    await recordAdminAudit(
      {
        adminId,
        action: 'ROOKIE_TRAINING_APPROVED',
        targetType: 'RookieTrainingEnrollment',
        targetId: enrollment.id,
        newState: { centreId: centre.id, startDate: formatDateIso(startDate), dailyStartTime: input.dailyStartTime, dailyEndTime: input.dailyEndTime },
      },
      tx
    );
  });

  invalidateWorkerAccessCache(enrollment.workerProfile.userId);
  emitToRoom(`user:${enrollment.workerProfile.userId}`, 'notification:new', {
    title: `Training Approved: ${enrollment.skill.name}`,
    message: `Report daily to ${centre.name} (${input.dailyStartTime} - ${input.dailyEndTime}) starting ${formatDateIso(startDate)}.`,
    priority: 'HIGH',
  });

  return hydrateEnrollment(enrollment.id);
}

export async function rejectTrainingEnrollment(adminId: string, enrollmentId: string, reason: string) {
  const enrollment = await prisma.rookieTrainingEnrollment.findUnique({
    where: { id: enrollmentId },
    include: { workerProfile: true, skill: true },
  });
  if (!enrollment) throw new AppError(404, 'Enrollment not found', 'NOT_FOUND');
  if (enrollment.status !== TrainingEnrollmentStatus.REQUESTED) {
    throw new AppError(400, 'Only pending REQUESTED enrollments can be rejected', 'INVALID_STATE');
  }

  await prisma.$transaction(async (tx) => {
    await tx.rookieTrainingEnrollment.update({
      where: { id: enrollment.id },
      data: {
        status: TrainingEnrollmentStatus.REJECTED,
        disabledAt: new Date(),
        disabledReason: reason,
        disabledById: adminId,
      },
    });
    await createNotification(
      {
        userId: enrollment.workerProfile.userId,
        type: 'TRAINING_REJECTED',
        title: `Training Request Declined: ${enrollment.skill.name}`,
        message: reason || 'Your training request was declined by your Centre Manager.',
        metadata: { enrollmentId: enrollment.id },
      },
      tx
    );
  });

  invalidateWorkerAccessCache(enrollment.workerProfile.userId);
  emitToRoom(`user:${enrollment.workerProfile.userId}`, 'notification:new', {
    title: `Training Request Declined: ${enrollment.skill.name}`,
    message: reason || 'Your training request was declined by your Centre Manager.',
    priority: 'HIGH',
  });

  return hydrateEnrollment(enrollment.id);
}

export async function markTrainingAttendance(
  adminId: string,
  enrollmentId: string,
  input: { attendanceDate: string; status: DailyAttendanceStatus; remarks?: string }
) {
  const date = startOfUtcDay(input.attendanceDate);
  const today = startOfUtcDay(new Date());
  if (date > today) {
    throw new AppError(400, 'Cannot mark attendance for a future date', 'FUTURE_DATE_NOT_ALLOWED');
  }

  const enrollment = await prisma.rookieTrainingEnrollment.findUnique({
    where: { id: enrollmentId },
    include: { workerProfile: true, skill: true },
  });
  if (!enrollment) throw new AppError(404, 'Enrollment not found', 'NOT_FOUND');
  if (
    enrollment.status !== TrainingEnrollmentStatus.IN_TRAINING &&
    enrollment.status !== TrainingEnrollmentStatus.APPROVED_SCHEDULED
  ) {
    throw new AppError(400, 'Attendance can only be marked for active scheduled trainings', 'INVALID_STATE');
  }
  if (enrollment.startDate && date < startOfUtcDay(enrollment.startDate)) {
    throw new AppError(400, 'Attendance date cannot be before training start date', 'BEFORE_START_DATE');
  }

  await prisma.$transaction(async (tx) => {
    if (enrollment.status === TrainingEnrollmentStatus.APPROVED_SCHEDULED) {
      await tx.rookieTrainingEnrollment.update({
        where: { id: enrollment.id },
        data: { status: TrainingEnrollmentStatus.IN_TRAINING },
      });
    }

    await tx.trainingAttendance.upsert({
      where: {
        enrollmentId_attendanceDate: { enrollmentId: enrollment.id, attendanceDate: date },
      },
      update: {
        status: input.status,
        markedById: adminId,
        remarks: input.remarks?.trim() || null,
      },
      create: {
        enrollmentId: enrollment.id,
        attendanceDate: date,
        status: input.status,
        markedById: adminId,
        remarks: input.remarks?.trim() || null,
      },
    });

    const updated = await recalculateEnrollmentCounters(tx, enrollment.id);
    if (input.status === DailyAttendanceStatus.ABSENT && updated.consecutiveAbsences >= 3) {
      await createNotification(
        {
          userId: enrollment.workerProfile.userId,
          type: 'TRAINING_AT_RISK',
          title: 'Attendance Warning — Training At Risk',
          message: `You have ${updated.consecutiveAbsences} consecutive absences in ${enrollment.skill.name}. Continued absence may disable your training enrollment.`,
          metadata: { enrollmentId: enrollment.id, consecutiveAbsences: updated.consecutiveAbsences },
        },
        tx
      );
    }
  });

  invalidateWorkerAccessCache(enrollment.workerProfile.userId);
  emitToRoom(`user:${enrollment.workerProfile.userId}`, 'notification:new', {
    title: `Attendance Marked: ${input.status}`,
    message: `Your attendance for ${input.attendanceDate} (${enrollment.skill.name}) was marked ${input.status}.`,
    priority: 'NORMAL',
  });

  return hydrateEnrollment(enrollment.id);
}

export async function gradeTrainingTest(
  adminId: string,
  testId: string,
  input: {
    practicalMarks: number;
    theoryMarks: number;
    disciplineMarks: number;
    result: TrainingTestResult;
    extraDaysAdded?: number;
    adminNotes?: string;
    closeAsFailed?: boolean;
  }
) {
  const extraDays = input.extraDaysAdded ?? 0;
  if (extraDays < 0) {
    throw new AppError(400, 'Extra days cannot be negative', 'INVALID_EXTENSION');
  }

  const test = await prisma.trainingTestRecord.findUnique({
    where: { id: testId },
    include: {
      enrollment: {
        include: {
          workerProfile: true,
          skill: true,
          attendances: true,
          tests: true,
        },
      },
    },
  });
  if (!test) throw new AppError(404, 'Test record not found', 'TEST_NOT_FOUND');

  const enrollment = test.enrollment;
  if (
    enrollment.status !== TrainingEnrollmentStatus.IN_TRAINING &&
    enrollment.status !== TrainingEnrollmentStatus.APPROVED_SCHEDULED
  ) {
    throw new AppError(400, 'Cannot grade test for an inactive or closed enrollment', 'INVALID_STATE');
  }

  const enrichedTests = enrichTestsWithLockState(enrollment.tests);
  const currentEnriched = enrichedTests.find((t) => t.id === test.id);
  if (currentEnriched && !currentEnriched.isUnlocked && test.result === TrainingTestResult.PENDING) {
    throw new AppError(
      400,
      currentEnriched.lockReason || 'This test is still locked until its scheduled week completes.',
      'TEST_LOCKED'
    );
  }

  if (enrollment.extraDaysAdded + extraDays > MAX_EXTRA_DAYS_TOTAL) {
    throw new AppError(
      400,
      `Maximum ${MAX_EXTRA_DAYS_TOTAL} extra extension days allowed per enrollment (already used ${enrollment.extraDaysAdded}).`,
      'MAX_EXTENSION_EXCEEDED'
    );
  }

  const totalMarks = Math.min(100, Math.max(0, input.practicalMarks + input.theoryMarks + input.disciplineMarks));
  const videos = await getMergedVideosForEnrollment(enrollment.id, enrollment.skillId);
  const metrics = computeEnrollmentMetrics(enrollment, enrollment.attendances, videos, enrollment.tests);

  if (test.testType === TrainingTestType.FINAL_TEST && input.result === TrainingTestResult.PASS) {
    if (!metrics.attendanceMet) {
      throw new AppError(
        400,
        `Attendance is ${metrics.attendancePct}% (minimum ${enrollment.minAttendancePct}% required). Add extra days or record makeup attendance before passing Final Test.`,
        'ATTENDANCE_BELOW_MINIMUM'
      );
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.trainingTestRecord.update({
      where: { id: test.id },
      data: {
        practicalMarks: input.practicalMarks,
        theoryMarks: input.theoryMarks,
        disciplineMarks: input.disciplineMarks,
        totalMarks,
        result: input.result,
        extraDaysAdded: { increment: extraDays },
        conductedAt: new Date(),
        adminNotes: input.adminNotes?.trim() || null,
        gradedById: adminId,
      },
    });

    if (extraDays > 0 && enrollment.startDate) {
      const nextExtra = enrollment.extraDaysAdded + extraDays;
      const newExpectedEnd = addDaysUtc(enrollment.startDate, enrollment.baseDays + nextExtra - 1);
      await tx.rookieTrainingEnrollment.update({
        where: { id: enrollment.id },
        data: {
          extraDaysAdded: nextExtra,
          expectedEndDate: newExpectedEnd,
        },
      });
      await tx.trainingTestRecord.updateMany({
        where: { enrollmentId: enrollment.id, testType: TrainingTestType.FINAL_TEST },
        data: { scheduledDate: newExpectedEnd },
      });
    }

    if (test.testType === TrainingTestType.FINAL_TEST && input.closeAsFailed && input.result === TrainingTestResult.FAIL) {
      await tx.rookieTrainingEnrollment.update({
        where: { id: enrollment.id },
        data: {
          status: TrainingEnrollmentStatus.FAILED_CLOSED,
          disabledAt: new Date(),
          disabledReason: input.adminNotes?.trim() || 'Final test failed after remediation.',
          disabledById: adminId,
        },
      });
    }

    await createNotification(
      {
        userId: enrollment.workerProfile.userId,
        type: 'TRAINING_TEST_GRADED',
        title: `${test.testType === TrainingTestType.FINAL_TEST ? 'Final Test' : `Week ${test.weekNumber} Test`} Result: ${input.result}`,
        message: `Scored ${totalMarks}/100 in ${enrollment.skill.name}.${extraDays > 0 ? ` +${extraDays} extra training days added.` : ''}`,
        metadata: { enrollmentId: enrollment.id, testId: test.id, totalMarks, extraDaysAdded: extraDays },
      },
      tx
    );
  });

  invalidateWorkerAccessCache(enrollment.workerProfile.userId);
  emitToRoom(`user:${enrollment.workerProfile.userId}`, 'notification:new', {
    title: `${test.testType === TrainingTestType.FINAL_TEST ? 'Final Test' : `Week ${test.weekNumber} Test`} Result: ${input.result}`,
    message: `Scored ${totalMarks}/100 in ${enrollment.skill.name}.`,
    priority: 'HIGH',
  });

  return hydrateEnrollment(enrollment.id);
}

export async function markRookieDroppedOut(adminId: string, enrollmentId: string, reason: string) {
  const enrollment = await prisma.rookieTrainingEnrollment.findUnique({
    where: { id: enrollmentId },
    include: { workerProfile: true, skill: true },
  });
  if (!enrollment) throw new AppError(404, 'Enrollment not found', 'NOT_FOUND');
  if (!ACTIVE_ENROLLMENT_STATUSES.includes(enrollment.status)) {
    throw new AppError(400, 'Enrollment is already closed or completed', 'ALREADY_CLOSED');
  }

  await prisma.$transaction(async (tx) => {
    await tx.rookieTrainingEnrollment.update({
      where: { id: enrollment.id },
      data: {
        status: TrainingEnrollmentStatus.DROPPED_OUT,
        disabledAt: new Date(),
        disabledReason: reason.trim() || 'Dropped out mid-training.',
        disabledById: adminId,
      },
    });

    await createNotification(
      {
        userId: enrollment.workerProfile.userId,
        type: 'TRAINING_DROPPED_OUT',
        title: `Training Request Disabled: ${enrollment.skill.name}`,
        message: `Your training enrollment (${enrollment.enrollmentCode}) was marked dropped out and permanently disabled. You may submit a fresh request after the ${DROPOUT_COOLDOWN_DAYS}-day cooldown.`,
        metadata: { enrollmentId: enrollment.id },
      },
      tx
    );

    await recordAdminAudit(
      {
        adminId,
        action: 'ROOKIE_TRAINING_DROPPED_OUT',
        targetType: 'RookieTrainingEnrollment',
        targetId: enrollment.id,
        note: reason,
      },
      tx
    );
  });

  invalidateWorkerAccessCache(enrollment.workerProfile.userId);
  emitToRoom(`user:${enrollment.workerProfile.userId}`, 'notification:new', {
    title: `Training Request Disabled: ${enrollment.skill.name}`,
    message: `Your training enrollment (${enrollment.enrollmentCode}) was marked dropped out.`,
    priority: 'HIGH',
  });

  return hydrateEnrollment(enrollment.id);
}

export async function promoteEnrollmentToJunior(adminId: string, enrollmentId: string) {
  const hydrated = await hydrateEnrollment(enrollmentId);
  if (!hydrated) throw new AppError(404, 'Enrollment not found', 'NOT_FOUND');

  if (
    hydrated.status !== TrainingEnrollmentStatus.IN_TRAINING &&
    hydrated.status !== TrainingEnrollmentStatus.APPROVED_SCHEDULED
  ) {
    throw new AppError(400, 'Only active trainings can be promoted to Junior', 'INVALID_STATE');
  }

  if (!hydrated.metrics.allVideosCompleted) {
    throw new AppError(
      400,
      `Rookie must open/complete all ${hydrated.metrics.requiredVideosCount} required training videos first.`,
      'VIDEOS_INCOMPLETE'
    );
  }
  if (!hydrated.metrics.attendanceMet) {
    throw new AppError(
      400,
      `Attendance (${hydrated.metrics.attendancePct}%) is below the minimum ${hydrated.minAttendancePct}% requirement.`,
      'ATTENDANCE_BELOW_MINIMUM'
    );
  }
  if (!hydrated.metrics.finalTestPassed) {
    throw new AppError(400, 'Final Test must be graded PASS before promoting Rookie to Junior.', 'FINAL_TEST_NOT_PASSED');
  }

  await prisma.$transaction(async (tx) => {
    await tx.rookieTrainingEnrollment.update({
      where: { id: hydrated.id },
      data: {
        status: TrainingEnrollmentStatus.COMPLETED_PROMOTED,
        completedAt: new Date(),
      },
    });

    const existingApproved = await tx.workerApprovedSkill.findUnique({
      where: {
        workerProfileId_skillId: {
          workerProfileId: hydrated.workerProfileId,
          skillId: hydrated.skillId,
        },
      },
    });

    let appId = existingApproved?.applicationId;
    if (!appId) {
      const app = await tx.workerSkillApplication.upsert({
        where: {
          workerProfileId_skillId: {
            workerProfileId: hydrated.workerProfileId,
            skillId: hydrated.skillId,
          },
        },
        update: { status: ApplicationStatus.APPROVED, reviewedById: adminId, reviewedAt: new Date() },
        create: {
          applicationCode: `APP-${hydrated.enrollmentCode}`,
          workerProfileId: hydrated.workerProfileId,
          skillId: hydrated.skillId,
          experienceYears: 0,
          experienceNotes: 'Promoted via Rookie Centre Training Academy',
          status: ApplicationStatus.APPROVED,
          reviewedById: adminId,
          reviewedAt: new Date(),
        },
      });
      appId = app.id;
    }

    await tx.workerApprovedSkill.upsert({
      where: {
        workerProfileId_skillId: {
          workerProfileId: hydrated.workerProfileId,
          skillId: hydrated.skillId,
        },
      },
      update: {
        currentLevel: WorkerLevel.JUNIOR,
        approvalStatus: SkillApprovalStatus.ACTIVE,
        supervisedJobsRequired: 20,
        trainingCompleted: true,
        approvedById: adminId,
        approvedAt: new Date(),
      },
      create: {
        workerProfileId: hydrated.workerProfileId,
        skillId: hydrated.skillId,
        applicationId: appId,
        currentLevel: WorkerLevel.JUNIOR,
        approvalStatus: SkillApprovalStatus.ACTIVE,
        supervisedJobsRequired: 20,
        supervisedJobsCompleted: 0,
        trainingCompleted: true,
        approvedById: adminId,
      },
    });

    await tx.workerLevelHistory.create({
      data: {
        workerProfileId: hydrated.workerProfileId,
        skillId: hydrated.skillId,
        previousLevel: existingApproved?.currentLevel ?? WorkerLevel.ROOKIE,
        newLevel: WorkerLevel.JUNIOR,
        reason: `Completed ${hydrated.metrics.totalPlannedDays}-day centre training (${hydrated.metrics.attendancePct}% attendance) & passed Final Test`,
        changedById: adminId,
      },
    });

    await tx.workerProfile.update({
      where: { id: hydrated.workerProfileId },
      data: { isApprovedWorker: true, qrActive: true },
    });

    await createNotification(
      {
        userId: hydrated.workerProfile.userId,
        type: 'LEVEL_PROMOTED_JUNIOR',
        title: `Promoted to Junior: ${hydrated.skill.name}!`,
        message: `Congratulations! You passed the Final Test and are now a certified Junior Worker. Job Requests, Schedule, and Earnings are unlocked.`,
        metadata: { enrollmentId: hydrated.id, skillId: hydrated.skillId, newLevel: 'JUNIOR' },
      },
      tx
    );

    await recordAdminAudit(
      {
        adminId,
        action: 'ROOKIE_PROMOTED_TO_JUNIOR',
        targetType: 'RookieTrainingEnrollment',
        targetId: hydrated.id,
        newState: { level: 'JUNIOR', attendancePct: hydrated.metrics.attendancePct },
      },
      tx
    );
  });

  invalidateWorkerAccessCache(hydrated.workerProfile.userId);
  emitToRoom(`user:${hydrated.workerProfile.userId}`, 'notification:new', {
    title: `Promoted to Junior: ${hydrated.skill.name}!`,
    message: 'You passed Final Test and are now a certified Junior Worker. Job Requests, Schedule & Earnings unlocked!',
    priority: 'HIGH',
  });

  return hydrateEnrollment(hydrated.id);
}

export async function updateSkillTrainingConfig(
  adminId: string,
  skillId: string,
  input: {
    isTrainingAvailable: boolean;
    trainingDays: number;
    minAttendancePct: number;
    trainingUnavailableReason?: string | null;
  }
) {
  const skill = await prisma.serviceSkill.findUnique({ where: { id: skillId } });
  if (!skill) throw new AppError(404, 'Skill not found', 'SKILL_NOT_FOUND');

  const updated = await prisma.serviceSkill.update({
    where: { id: skillId },
    data: {
      isTrainingAvailable: input.isTrainingAvailable,
      trainingDays: input.isTrainingAvailable ? Math.max(1, input.trainingDays) : 0,
      minAttendancePct: Math.min(100, Math.max(50, input.minAttendancePct)),
      trainingUnavailableReason: input.isTrainingAvailable
        ? null
        : input.trainingUnavailableReason?.trim() || 'No centre training available for this service.',
    },
    include: { category: true },
  });

  await recordAdminAudit({
    adminId,
    action: 'SKILL_TRAINING_CONFIG_UPDATED',
    targetType: 'ServiceSkill',
    targetId: skillId,
    newState: {
      isTrainingAvailable: updated.isTrainingAvailable,
      trainingDays: updated.trainingDays,
      minAttendancePct: updated.minAttendancePct,
    },
  });

  return updated;
}

export async function createTrainingVideo(
  adminId: string,
  input: {
    skillId?: string | null;
    title: string;
    description?: string;
    channelName?: string;
    youtubeUrl: string;
    durationLabel?: string;
    sortOrder?: number;
    isRequired?: boolean;
  }
) {
  const parsed = parseYoutubeVideoId(input.youtubeUrl);
  if (input.skillId) {
    const skill = await prisma.serviceSkill.findUnique({ where: { id: input.skillId } });
    if (!skill) throw new AppError(404, 'Skill not found', 'SKILL_NOT_FOUND');
  }

  const video = await prisma.trainingVideo.create({
    data: {
      skillId: input.skillId || null,
      title: input.title.trim(),
      description: input.description?.trim() || null,
      channelName: input.channelName?.trim() || 'YouTube Training',
      youtubeUrl: parsed.youtubeUrl,
      youtubeVideoId: parsed.videoId,
      thumbnailUrl: parsed.thumbnailUrl,
      durationLabel: input.durationLabel?.trim() || null,
      sortOrder: input.sortOrder ?? 10,
      isRequired: input.isRequired ?? true,
      isActive: true,
    },
    include: { skill: { include: { category: true } } },
  });

  await recordAdminAudit({
    adminId,
    action: 'TRAINING_VIDEO_ADDED',
    targetType: 'TrainingVideo',
    targetId: video.id,
    newState: { title: video.title, youtubeVideoId: video.youtubeVideoId, skillId: video.skillId },
  });

  return video;
}

export async function deleteTrainingVideo(adminId: string, videoId: string) {
  const video = await prisma.trainingVideo.findUnique({ where: { id: videoId } });
  if (!video) throw new AppError(404, 'Training video not found', 'VIDEO_NOT_FOUND');

  await prisma.trainingVideo.delete({ where: { id: videoId } });
  await recordAdminAudit({
    adminId,
    action: 'TRAINING_VIDEO_DELETED',
    targetType: 'TrainingVideo',
    targetId: videoId,
  });
  return { deleted: true };
}
