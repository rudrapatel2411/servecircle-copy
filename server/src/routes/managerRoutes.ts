import { Router } from 'express';
import { BookingStatus, TrainingEnrollmentStatus, UserRole } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { AppError, asyncHandler } from '../lib/errors.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

export const managerRouter = Router();

managerRouter.use(requireAuth, requireRole(UserRole.MANAGER, UserRole.ADMIN));

async function resolveManagerScope(userId: string, role: UserRole, overrideCity?: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      fullName: true,
      email: true,
      city: true,
      managedCentreId: true,
      managedCentre: {
        select: { id: true, name: true, city: true, address: true, dailyCapacity: true, isActive: true },
      },
    },
  });
  if (!user) {
    throw new AppError(404, 'Manager account not found', 'NOT_FOUND');
  }

  const city =
    (role === UserRole.ADMIN && overrideCity?.trim()) ||
    user.managedCentre?.city ||
    user.city ||
    'Ahmedabad';

  return {
    manager: user,
    city,
    managedCentre: user.managedCentre,
    centreId: user.managedCentreId,
    scopeMode: user.managedCentreId ? 'CENTRE_AND_CITY' : 'CITY',
  };
}

managerRouter.get(
  '/overview',
  asyncHandler(async (req, res) => {
    const scope = await resolveManagerScope(
      req.auth!.userId,
      req.auth!.role,
      typeof req.query.city === 'string' ? req.query.city : undefined
    );

    const cityFilter = { equals: scope.city, mode: 'insensitive' as const };
    const activeStatuses: BookingStatus[] = [
      BookingStatus.SEARCHING,
      BookingStatus.PENDING_WORKER_ACCEPTANCE,
      BookingStatus.AWAITING_PAYMENT,
      BookingStatus.CONFIRMED,
      BookingStatus.ASSIGNED,
      BookingStatus.ACCEPTED,
      BookingStatus.EN_ROUTE,
      BookingStatus.ARRIVED,
      BookingStatus.OTP_VERIFIED,
      BookingStatus.IN_PROGRESS,
    ];

    const [
      totalBookings,
      activeBookings,
      completedBookings,
      totalWorkers,
      onlineWorkers,
      rookiesInCentre,
      openComplaints,
      recentBookings,
      cityWorkers,
      cityCentres,
      recentComplaints,
    ] = await Promise.all([
      prisma.booking.count({ where: { city: cityFilter } }),
      prisma.booking.count({ where: { city: cityFilter, status: { in: activeStatuses } } }),
      prisma.booking.count({ where: { city: cityFilter, status: { in: [BookingStatus.COMPLETED, BookingStatus.CLOSED] } } }),
      prisma.workerProfile.count({ where: { city: cityFilter, isApprovedWorker: true } }),
      prisma.workerProfile.count({ where: { city: cityFilter, isApprovedWorker: true, dutyStatus: 'online' } }),
      prisma.rookieTrainingEnrollment.count({
        where: {
          ...(scope.centreId ? { centreId: scope.centreId } : { centre: { city: cityFilter } }),
          status: {
            in: [
              TrainingEnrollmentStatus.REQUESTED,
              TrainingEnrollmentStatus.APPROVED_SCHEDULED,
              TrainingEnrollmentStatus.IN_TRAINING,
            ],
          },
        },
      }),
      prisma.supportComplaint.count({
        where: {
          status: { in: ['OPEN', 'IN_REVIEW'] },
          OR: [{ booking: { city: cityFilter } }, { reporter: { city: cityFilter } }],
        },
      }),
      prisma.booking.findMany({
        where: { city: cityFilter },
        select: {
          id: true,
          bookingCode: true,
          status: true,
          bookingMode: true,
          city: true,
          address: true,
          totalAmount: true,
          createdAt: true,
          service: { select: { name: true } },
          category: { select: { name: true } },
          customer: { select: { id: true, fullName: true, phone: true } },
          assignedWorker: { select: { id: true, workerCode: true, user: { select: { fullName: true } } } },
        },
        orderBy: { createdAt: 'desc' },
        take: 15,
      }),
      prisma.workerProfile.findMany({
        where: { city: cityFilter },
        select: {
          id: true,
          workerCode: true,
          dutyStatus: true,
          isOccupied: true,
          isApprovedWorker: true,
          ratingAvg: true,
          completedBookingsCount: true,
          user: { select: { id: true, fullName: true, email: true, phone: true } },
          approvedSkills: {
            where: { approvalStatus: 'ACTIVE' },
            select: {
              currentLevel: true,
              skill: { select: { name: true, category: { select: { name: true } } } },
            },
          },
        },
        orderBy: [{ dutyStatus: 'desc' }, { createdAt: 'desc' }],
        take: 25,
      }),
      prisma.assessmentCentre.findMany({
        where: { city: cityFilter, isActive: true },
        orderBy: { name: 'asc' },
      }),
      prisma.supportComplaint.findMany({
        where: {
          OR: [{ booking: { city: cityFilter } }, { reporter: { city: cityFilter } }],
        },
        select: {
          id: true,
          complaintCode: true,
          category: true,
          priority: true,
          status: true,
          subject: true,
          createdAt: true,
          reporter: { select: { fullName: true } },
          booking: { select: { bookingCode: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 15,
      }),
    ]);

    res.json({
      scope: {
        city: scope.city,
        scopeMode: scope.scopeMode,
        managedCentre: scope.managedCentre,
        managerName: scope.manager.fullName,
        managerEmail: scope.manager.email,
      },
      stats: {
        totalBookings,
        activeBookings,
        completedBookings,
        totalWorkers,
        onlineWorkers,
        rookiesInCentre,
        openComplaints,
      },
      centres: cityCentres,
      recentBookings,
      workers: cityWorkers,
      complaints: recentComplaints,
    });
  })
);

managerRouter.get(
  '/bookings',
  asyncHandler(async (req, res) => {
    const scope = await resolveManagerScope(
      req.auth!.userId,
      req.auth!.role,
      typeof req.query.city === 'string' ? req.query.city : undefined
    );
    const status = typeof req.query.status === 'string' && req.query.status !== 'ALL' ? req.query.status : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const bookings = await prisma.booking.findMany({
      where: {
        city: { equals: scope.city, mode: 'insensitive' },
        ...(status ? { status: status as BookingStatus } : {}),
        ...(search
          ? {
              OR: [
                { bookingCode: { contains: search, mode: 'insensitive' } },
                { service: { name: { contains: search, mode: 'insensitive' } } },
                { customer: { fullName: { contains: search, mode: 'insensitive' } } },
                { assignedWorker: { user: { fullName: { contains: search, mode: 'insensitive' } } } },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        bookingCode: true,
        status: true,
        bookingMode: true,
        city: true,
        address: true,
        totalAmount: true,
        createdAt: true,
        scheduledStartAt: true,
        service: { select: { name: true } },
        category: { select: { name: true } },
        customer: { select: { fullName: true, phone: true } },
        assignedWorker: { select: { workerCode: true, user: { select: { fullName: true } } } },
      },
      orderBy: { createdAt: 'desc' },
      take: 60,
    });

    res.json({ city: scope.city, bookings });
  })
);

managerRouter.get(
  '/workers',
  asyncHandler(async (req, res) => {
    const scope = await resolveManagerScope(
      req.auth!.userId,
      req.auth!.role,
      typeof req.query.city === 'string' ? req.query.city : undefined
    );
    const workers = await prisma.workerProfile.findMany({
      where: { city: { equals: scope.city, mode: 'insensitive' } },
      select: {
        id: true,
        workerCode: true,
        dutyStatus: true,
        isOccupied: true,
        isApprovedWorker: true,
        ratingAvg: true,
        completedBookingsCount: true,
        city: true,
        user: { select: { id: true, fullName: true, email: true, phone: true } },
        approvedSkills: {
          where: { approvalStatus: 'ACTIVE' },
          select: {
            currentLevel: true,
            supervisedJobsCompleted: true,
            supervisedJobsRequired: true,
            skill: { select: { name: true, category: { select: { name: true } } } },
          },
        },
      },
      orderBy: [{ dutyStatus: 'desc' }, { createdAt: 'desc' }],
      take: 100,
    });

    res.json({ city: scope.city, workers });
  })
);

managerRouter.get(
  '/centre',
  asyncHandler(async (req, res) => {
    const scope = await resolveManagerScope(
      req.auth!.userId,
      req.auth!.role,
      typeof req.query.city === 'string' ? req.query.city : undefined
    );
    const cityFilter = { equals: scope.city, mode: 'insensitive' as const };
    const centreWhere = scope.centreId ? { centreId: scope.centreId } : { centre: { city: cityFilter } };

    const [centres, enrollments, appointments] = await Promise.all([
      prisma.assessmentCentre.findMany({
        where: { city: cityFilter, isActive: true },
        orderBy: { name: 'asc' },
      }),
      prisma.rookieTrainingEnrollment.findMany({
        where: centreWhere,
        include: {
          workerProfile: { select: { workerCode: true, user: { select: { fullName: true, email: true, phone: true } } } },
          skill: { select: { name: true } },
          centre: { select: { name: true, city: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 40,
      }),
      prisma.assessmentAppointment.findMany({
        where: centreWhere,
        include: {
          workerProfile: { select: { workerCode: true, user: { select: { fullName: true, phone: true } } } },
          skill: { select: { name: true } },
          centre: { select: { name: true, city: true } },
        },
        orderBy: { startTime: 'desc' },
        take: 30,
      }),
    ]);

    res.json({
      city: scope.city,
      managedCentre: scope.managedCentre,
      centres,
      enrollments,
      appointments,
    });
  })
);

managerRouter.get(
  '/complaints',
  asyncHandler(async (req, res) => {
    const scope = await resolveManagerScope(
      req.auth!.userId,
      req.auth!.role,
      typeof req.query.city === 'string' ? req.query.city : undefined
    );
    const cityFilter = { equals: scope.city, mode: 'insensitive' as const };

    const complaints = await prisma.supportComplaint.findMany({
      where: {
        OR: [{ booking: { city: cityFilter } }, { reporter: { city: cityFilter } }],
      },
      include: {
        reporter: { select: { fullName: true, email: true, phone: true } },
        booking: { select: { bookingCode: true, status: true, service: { select: { name: true } } } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    res.json({ city: scope.city, complaints });
  })
);
