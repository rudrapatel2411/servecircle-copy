import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { io as ioClient } from 'socket.io-client';
import {
  BookingMode,
  BookingStatus,
  SkillApprovalStatus,
  UserRole,
  WorkerLevel,
} from '@prisma/client';
import { createHttpServer } from '../dist/app.js';
import { prisma } from '../dist/lib/prisma.js';

let server;
let baseUrl;

const createdBookingIds = [];
const createdUserIds = [];

async function api(method, path, token, body) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function createSyntheticWorker({ adminId, skillId, level, suffix, tag, completed = 0, required = 20, dutyStatus = 'offline' }) {
  const pwdHash = await bcrypt.hash('Test@1234', 10);
  const user = await prisma.user.create({
    data: {
      email: `suite_${tag}_${suffix}@test.local`,
      passwordHash: pwdHash,
      fullName: `Suite ${tag} ${suffix}`,
      phone: `9${Math.floor(100000000 + Math.random() * 899999999)}`,
      role: UserRole.WORKER,
      city: 'Ahmedabad',
      avatarUrl: 'https://placehold.co/120x120',
    },
  });
  createdUserIds.push(user.id);

  const profile = await prisma.workerProfile.create({
    data: {
      userId: user.id,
      workerCode: `ST-${tag.toUpperCase()}-${suffix}`,
      qrToken: `ST-QR-${tag}-${suffix}`,
      qrActive: true,
      city: 'Ahmedabad',
      dutyStatus,
      isApprovedWorker: true,
      yearsOfExperience: level === WorkerLevel.SENIOR ? 6 : 1,
      bio: `Automated suite ${tag}`,
      latitude: 23.03,
      longitude: 72.56,
    },
  });

  const app = await prisma.workerSkillApplication.create({
    data: {
      applicationCode: `ST-APP-${tag}-${suffix}`,
      workerProfileId: profile.id,
      skillId,
      experienceYears: level === WorkerLevel.SENIOR ? 6 : 1,
      status: 'APPROVED',
      reviewedById: adminId,
      reviewedAt: new Date(),
    },
  });

  await prisma.workerApprovedSkill.create({
    data: {
      workerProfileId: profile.id,
      skillId,
      applicationId: app.id,
      approvedById: adminId,
      currentLevel: level,
      approvalStatus: SkillApprovalStatus.ACTIVE,
      supervisedJobsRequired: level === WorkerLevel.JUNIOR ? required : 0,
      supervisedJobsCompleted: completed,
      trainingCompleted: true,
    },
  });

  const loginRes = await api('POST', '/api/auth/login', null, {
    email: user.email,
    password: 'Test@1234',
  });
  assert.equal(loginRes.status, 200, `Login failed for ${user.email}: ${JSON.stringify(loginRes.data)}`);

  return { user, profile, token: loginRes.data.token };
}

async function createSyntheticBooking({ customerId, seniorProfileId, seniorUserId, service, label, suffix }) {
  const b = await prisma.booking.create({
    data: {
      bookingCode: `ST-${label}-${suffix}`,
      customerId,
      categoryId: service.categoryId,
      serviceId: service.id,
      requiredSkillId: service.requiredSkillId,
      assignedWorkerId: seniorProfileId,
      bookingMode: BookingMode.FAST,
      status: BookingStatus.IN_PROGRESS,
      problemDescription: `Automated test scope for ${label}`,
      address: `B-402, Suite Heights, ${label}, Navrangpura, Ahmedabad`,
      city: 'Ahmedabad',
      latitude: 23.031,
      longitude: 72.561,
      baseAmount: 299,
      totalAmount: 299,
      subscriptionSnapshot: { tier: 'BASIC', discountPct: 0 },
      customerContactUnlocked: false,
    },
  });
  createdBookingIds.push(b.id);

  await prisma.bookingProof.createMany({
    data: [
      { bookingId: b.id, uploadedById: seniorUserId, stage: 'BEFORE_SERVICE', imageUrl: 'https://placehold.co/100x100' },
      { bookingId: b.id, uploadedById: seniorUserId, stage: 'AFTER_SERVICE', imageUrl: 'https://placehold.co/100x100' },
    ],
  });

  return b;
}

describe('ServeCircle Junior-Senior 20-Service Progression & Cross-Panel Suite', () => {
  before(async () => {
    const httpBundle = createHttpServer();
    server = httpBundle.server;
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    if (createdBookingIds.length > 0) {
      await prisma.bookingProof.deleteMany({ where: { bookingId: { in: createdBookingIds } } });
      await prisma.notificationOutbox.deleteMany({ where: { bookingId: { in: createdBookingIds } } });
      await prisma.notification.deleteMany({ where: { bookingId: { in: createdBookingIds } } });
      await prisma.bookingStatusHistory.deleteMany({ where: { bookingId: { in: createdBookingIds } } });
      await prisma.booking.deleteMany({ where: { id: { in: createdBookingIds } } });
    }
    if (createdUserIds.length > 0) {
      const profiles = await prisma.workerProfile.findMany({
        where: { userId: { in: createdUserIds } },
        select: { id: true },
      });
      const profileIds = profiles.map((p) => p.id);
      if (profileIds.length > 0) {
        await prisma.workerLevelHistory.deleteMany({ where: { workerProfileId: { in: profileIds } } });
        await prisma.workerApprovedSkill.deleteMany({ where: { workerProfileId: { in: profileIds } } });
        await prisma.workerSkillApplication.deleteMany({ where: { workerProfileId: { in: profileIds } } });
        await prisma.workerProfile.deleteMany({ where: { id: { in: profileIds } } });
      }
      await prisma.notificationOutbox.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.notification.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await prisma.$disconnect();
  });

  test('1. Seed invariant: all 19 categories have >= 5 active Juniors and >= 20 service requirement', async () => {
    const categories = await prisma.serviceCategory.findMany({
      include: {
        skills: {
          include: {
            approvedWorkers: {
              where: { approvalStatus: SkillApprovalStatus.ACTIVE, currentLevel: WorkerLevel.JUNIOR },
            },
          },
        },
      },
    });
    assert.ok(categories.length >= 19);
    for (const cat of categories) {
      const jrIds = new Set();
      for (const sk of cat.skills) {
        for (const ws of sk.approvedWorkers) {
          jrIds.add(ws.workerProfileId);
          assert.ok(ws.supervisedJobsRequired >= 20, `${sk.name} has supervisedJobsRequired=${ws.supervisedJobsRequired}`);
        }
      }
      assert.ok(jrIds.size >= 5, `Category ${cat.name} only has ${jrIds.size} Juniors`);
    }
  });

  test('2. Live /api/auth/demo-workers matches Senior roster 1:1 with accurate passwords', async () => {
    const dir = await api('GET', '/api/auth/demo-workers');
    assert.equal(dir.status, 200);
    assert.ok(dir.data.seniors.length >= 19);
    assert.ok(dir.data.juniors.length >= 164);
    assert.ok(dir.data.rookies.length >= 3);

    const srLogin = await api('POST', '/api/auth/login', null, {
      email: 'homerepairs.worker@gmail.com',
      password: 'worker123',
    });
    assert.equal(srLogin.status, 200);
    const roster = await api('GET', '/api/worker/my-juniors', srLogin.data.token);
    assert.equal(roster.status, 200);

    const loginHomeJuniors = dir.data.juniors.filter((j) => j.categorySlug === 'home-repairs');
    assert.equal(loginHomeJuniors.length, roster.data.juniors.length);

    const vijay = dir.data.juniors.find((j) => j.email === 'vijay.worker@servecircle.in');
    assert.ok(vijay);
    assert.equal(vijay.password, 'Worker@123');
    const jr1 = dir.data.juniors.find((j) => j.email === 'plumber.jr1@gmail.com');
    assert.ok(jr1);
    assert.equal(jr1.password, 'worker123');

    const vijayLogin = await api('POST', '/api/auth/login', null, { email: vijay.email, password: vijay.password });
    assert.equal(vijayLogin.status, 200);
    const jr1Login = await api('POST', '/api/auth/login', null, { email: jr1.email, password: jr1.password });
    assert.equal(jr1Login.status, 200);
  });

  test('3. Junior authorization boundaries, cross-category isolation, busy/offline checks & direct dispatch lifecycle', async () => {
    const admin = await prisma.user.findFirst({ where: { role: UserRole.ADMIN } });
    assert.ok(admin);

    const services = await prisma.serviceCatalogItem.findMany({
      where: { isActive: true },
      include: { requiredSkill: true, category: true },
      take: 25,
    });
    const svcCat1 = services.find((s) => s.category.slug === 'home-repairs') || services[0];
    const sameCatSiblingSkill = await prisma.serviceSkill.findFirst({
      where: { categoryId: svcCat1.categoryId, id: { not: svcCat1.requiredSkillId } },
    });
    const svcOtherCat = services.find((s) => s.categoryId !== svcCat1.categoryId);
    assert.ok(svcOtherCat, 'Expected a second distinct category');

    const suffix = crypto.randomBytes(3).toString('hex');
    const pwdHash = await bcrypt.hash('Test@1234', 10);
    const customer = await prisma.user.create({
      data: {
        email: `st_cust_${suffix}@test.local`,
        passwordHash: pwdHash,
        fullName: 'Suite Customer',
        phone: `99100${Math.floor(10000 + Math.random() * 89999)}`,
        role: UserRole.CUSTOMER,
        city: 'Ahmedabad',
      },
    });
    createdUserIds.push(customer.id);

    const senior1 = await createSyntheticWorker({
      adminId: admin.id,
      skillId: svcCat1.requiredSkillId,
      level: WorkerLevel.SENIOR,
      suffix,
      tag: 'sr1',
      dutyStatus: 'online',
    });
    const senior2 = await createSyntheticWorker({
      adminId: admin.id,
      skillId: svcCat1.requiredSkillId,
      level: WorkerLevel.SENIOR,
      suffix: `${suffix}b`,
      tag: 'sr2',
      dutyStatus: 'online',
    });
    const otherCatSenior = await createSyntheticWorker({
      adminId: admin.id,
      skillId: svcOtherCat.requiredSkillId,
      level: WorkerLevel.SENIOR,
      suffix,
      tag: 'srother',
      dutyStatus: 'online',
    });
    // Junior starts at 17 completed out of 20 required (uses sibling skill if available to test category matching!)
    const junior = await createSyntheticWorker({
      adminId: admin.id,
      skillId: sameCatSiblingSkill ? sameCatSiblingSkill.id : svcCat1.requiredSkillId,
      level: WorkerLevel.JUNIOR,
      suffix,
      tag: 'jr',
      completed: 17,
      required: 20,
      dutyStatus: 'offline',
    });

    // 3a. Junior cannot access Senior-only endpoints (403)
    const jrRosterTry = await api('GET', '/api/worker/my-juniors', junior.token);
    assert.equal(jrRosterTry.status, 403);
    const jrHistTry = await api('GET', `/api/worker/juniors/${junior.profile.id}/history`, junior.token);
    assert.equal(jrHistTry.status, 403);

    // 3b. Cross-category Senior cannot inspect unrelated Junior (403)
    const crossCatTry = await api('GET', `/api/worker/juniors/${junior.profile.id}/history`, otherCatSenior.token);
    assert.equal(crossCatTry.status, 403);

    // 3c. Senior roster includes same-category sibling Junior as OFFLINE
    const rosterOffline = await api('GET', '/api/worker/my-juniors', senior1.token);
    assert.equal(rosterOffline.status, 200);
    const jrCardOffline = rosterOffline.data.juniors.find((j) => j.workerProfileId === junior.profile.id);
    assert.ok(jrCardOffline);
    assert.equal(jrCardOffline.availabilityState, 'OFFLINE');
    assert.equal(jrCardOffline.supervisedJobsCompleted, 17);
    assert.equal(jrCardOffline.supervisedJobsRequired, 20);

    // 3d. Booking #1 (service 18): Offline Junior rejected (409 JUNIOR_OFFLINE), On-Duty Free accepted + Direct Address sent
    const b1 = await createSyntheticBooking({
      customerId: customer.id,
      seniorProfileId: senior1.profile.id,
      seniorUserId: senior1.user.id,
      service: svcCat1,
      label: 'S18',
      suffix,
    });
    const pairOff = await api('POST', `/api/worker/bookings/${b1.id}/pair-junior`, senior1.token, {
      juniorWorkerProfileId: junior.profile.id,
    });
    assert.equal(pairOff.status, 409);
    assert.equal(pairOff.data.code, 'JUNIOR_OFFLINE');

    // Switch Junior ON DUTY
    const dutyOn = await api('PATCH', '/api/worker/duty-status', junior.token, {
      dutyStatus: 'online',
      latitude: 23.035,
      longitude: 72.565,
      locationPermissionState: 'granted',
    });
    assert.equal(dutyOn.status, 200);

    // Available Juniors for booking shows RELATED_CATEGORY / EXACT_SKILL + ONLINE_FREE
    const availRes = await api('GET', `/api/worker/bookings/${b1.id}/available-juniors`, senior1.token);
    assert.equal(availRes.status, 200);
    const availJr = availRes.data.juniors.find((j) => j.workerProfileId === junior.profile.id);
    assert.equal(availJr?.availabilityState, 'ONLINE_FREE');

    const pairOk = await api('POST', `/api/worker/bookings/${b1.id}/pair-junior`, senior1.token, {
      juniorWorkerProfileId: junior.profile.id,
    });
    assert.equal(pairOk.status, 200);

    // Second Senior cannot steal busy Junior (409 JUNIOR_BUSY) & sees busyWithSeniorName in roster
    const bConflict = await createSyntheticBooking({
      customerId: customer.id,
      seniorProfileId: senior2.profile.id,
      seniorUserId: senior2.user.id,
      service: svcCat1,
      label: 'CONFLICT',
      suffix,
    });
    const rosterSr2 = await api('GET', '/api/worker/my-juniors', senior2.token);
    const busyRow = rosterSr2.data.juniors.find((j) => j.workerProfileId === junior.profile.id);
    assert.equal(busyRow.availabilityState, 'ONLINE_BUSY');
    assert.equal(busyRow.busyWithSeniorName, senior1.user.fullName);

    const stealRes = await api('POST', `/api/worker/bookings/${bConflict.id}/pair-junior`, senior2.token, {
      juniorWorkerProfileId: junior.profile.id,
    });
    assert.equal(stealRes.status, 409);
    assert.equal(stealRes.data.code, 'JUNIOR_BUSY');

    // 3e. Junior Acknowledge & Self-View + Customer & Admin Booking Sync
    const ack1 = await api('POST', `/api/worker/supervised-jobs/${b1.id}/acknowledge`, junior.token, {
      ackStatus: 'WITH_SENIOR',
    });
    assert.equal(ack1.status, 200);
    assert.equal(ack1.data.booking.workflowState.juniorCompanion.juniorAckStatus, 'WITH_SENIOR');

    const jrJobs = await api('GET', '/api/worker/jobs', junior.token);
    assert.equal(jrJobs.status, 200);
    assert.equal(jrJobs.data.supervisedJobs[0].directAddress, b1.address);
    assert.equal(jrJobs.data.supervisedProgress.completed, 17);
    assert.equal(jrJobs.data.supervisedProgress.required, 20);

    const custToken = (await api('POST', '/api/auth/login', null, { email: customer.email, password: 'Test@1234' })).data.token;
    const custBooking = await api('GET', `/api/bookings/${b1.id}`, custToken);
    assert.equal(custBooking.status, 200);
    assert.equal(custBooking.data.booking.supervisedJunior.workerCode, junior.profile.workerCode);

    // 3f. Complete service #18 WITHOUT review -> pendingReview=true, then review via /junior-review with HOLD +3 -> target 23
    const comp18 = await api('POST', `/api/worker/bookings/${b1.id}/complete`, senior1.token, {
      completionNotes: 'Done service #18',
    });
    assert.equal(comp18.status, 200);
    assert.equal(comp18.data.booking.workflowState.juniorReviewPending, true);

    const rev18Hold = await api('POST', `/api/worker/bookings/${b1.id}/junior-review`, senior1.token, {
      rating: 3,
      tags: ['Needs More Technical Practice'],
      customNote: 'Should test earthing properly before touching MCB.',
      recommendation: 'HOLD_EXTENSION',
      extraJobsAdded: 3,
    });
    assert.equal(rev18Hold.status, 200);
    assert.equal(rev18Hold.data.completedCount, 18); // NOT double counted!
    assert.equal(rev18Hold.data.heldExtension, true);
    assert.equal(rev18Hold.data.promotedToSenior, false);

    // Duplicate review blocked (409 ALREADY_REVIEWED)
    const dupRev = await api('POST', `/api/worker/bookings/${b1.id}/junior-review`, senior1.token, {
      rating: 5,
      recommendation: 'APPROVE',
    });
    assert.equal(dupRev.status, 409);

    const skillAfterEarlyHold = await prisma.workerApprovedSkill.findFirst({
      where: { workerProfileId: junior.profile.id },
    });
    assert.equal(skillAfterEarlyHold.supervisedJobsRequired, 23); // 20 + 3 early hold honored!

    // 3g. Reset target back to 20 to explicitly test 20th-job Hold (+5 -> 25) and eventual Senior Promotion at 25
    await prisma.workerApprovedSkill.update({
      where: { id: skillAfterEarlyHold.id },
      data: { supervisedJobsRequired: 20, supervisedJobsCompleted: 19 },
    });

    // 20th job -> Hold (+5 -> 25) keeps Junior at JUNIOR level
    const b20 = await createSyntheticBooking({
      customerId: customer.id,
      seniorProfileId: senior1.profile.id,
      seniorUserId: senior1.user.id,
      service: svcCat1,
      label: 'S20HOLD',
      suffix,
    });
    assert.equal(
      (await api('POST', `/api/worker/bookings/${b20.id}/pair-junior`, senior1.token, { juniorWorkerProfileId: junior.profile.id })).status,
      200
    );
    const comp20Hold = await api('POST', `/api/worker/bookings/${b20.id}/complete`, senior1.token, {
      completionNotes: 'Completed 20th job with hold feedback',
      juniorReview: {
        rating: 2,
        tags: ['Work Quality Not Ready', 'Behaviour / Etiquette Issue'],
        customNote: 'Work finishing is rough and argued with customer.',
        recommendation: 'HOLD_EXTENSION',
        extraJobsAdded: 5,
      },
    });
    assert.equal(comp20Hold.status, 200);

    const after20Skill = await prisma.workerApprovedSkill.findFirst({
      where: { workerProfileId: junior.profile.id },
    });
    assert.equal(after20Skill.currentLevel, WorkerLevel.JUNIOR);
    assert.equal(after20Skill.supervisedJobsCompleted, 20);
    assert.equal(after20Skill.supervisedJobsRequired, 25);

    // 3h. View Junior History & Self-View checks
    const [srHist, jrDash, jrProf, jrIdCard] = await Promise.all([
      api('GET', `/api/worker/juniors/${junior.profile.id}/history`, senior1.token),
      api('GET', '/api/worker/dashboard', junior.token),
      api('GET', '/api/worker/profile', junior.token),
      api('GET', '/api/worker/id-card', junior.token),
    ]);
    assert.equal(srHist.status, 200);
    assert.equal(srHist.data.history.length, 2);
    assert.ok(srHist.data.history[0].dayOfWeek);
    assert.ok(srHist.data.history[0].dateLabel);
    assert.ok(srHist.data.history[0].timeLabel);
    assert.equal(srHist.data.history[0].juniorReview.recommendation, 'HOLD_EXTENSION');
    assert.equal(jrDash.data.juniorMentorship.categoryMentors.some((m) => m.workerCode === senior1.profile.workerCode), true);
    assert.equal(jrDash.data.juniorMentorship.stats.holdCount, 2);
    assert.equal(jrProf.data.profile.juniorMentorship.supervisedServices.length, 2);
    assert.equal(jrIdCard.data.idCard.highestLevel, 'JUNIOR');
    assert.ok(jrIdCard.data.idCard.juniorMentorshipSummary?.primaryMentor);

    // 3i. Complete jobs #21..#25 approving at #25 -> Auto-promotes to SENIOR & counts as SENIOR everywhere
    for (let n = 21; n <= 25; n++) {
      const bn = await createSyntheticBooking({
        customerId: customer.id,
        seniorProfileId: senior1.profile.id,
        seniorUserId: senior1.user.id,
        service: svcCat1,
        label: `S${n}`,
        suffix,
      });
      assert.equal(
        (await api('POST', `/api/worker/bookings/${bn.id}/pair-junior`, senior1.token, { juniorWorkerProfileId: junior.profile.id })).status,
        200
      );
      assert.equal(
        (
          await api('POST', `/api/worker/bookings/${bn.id}/complete`, senior1.token, {
            completionNotes: `Approved practice #${n}`,
            juniorReview: {
              rating: 5,
              tags: ['Good Work Quality', 'Polite & Respectful Behaviour'],
              customNote: `Solid improvement on service #${n}.`,
              recommendation: 'APPROVE',
            },
          })
        ).status,
        200
      );
    }

    const promotedLogin = await api('POST', '/api/auth/login', null, {
      email: junior.user.email,
      password: 'Test@1234',
    });
    assert.equal(promotedLogin.status, 200);
    assert.equal(promotedLogin.data.user.workerAccess.highestLevel, 'SENIOR');
    assert.equal(promotedLogin.data.user.workerAccess.canAccessIndependentJobs, true);

    // Newly promoted Senior leaves Junior roster & Login Juniors and appears in Login Seniors!
    const rosterFinal = await api('GET', '/api/worker/my-juniors', senior1.token);
    assert.equal(rosterFinal.data.juniors.some((j) => j.workerProfileId === junior.profile.id), false);

    const dirFinal = await api('GET', '/api/auth/demo-workers');
    assert.equal(dirFinal.data.juniors.some((j) => j.email === junior.user.email), false);
    assert.equal(dirFinal.data.seniors.some((s) => s.email === junior.user.email), true);

    // Admin panel visibility check
    const adminTok = (await api('POST', '/api/auth/login', null, { email: 'admin2@gmail.com', password: 'Admin@123' })).data.token;
    const [adminBook, adminWorkers] = await Promise.all([
      api('GET', `/api/admin/bookings/${b20.id}`, adminTok),
      api('GET', '/api/admin/workers', adminTok),
    ]);
    assert.equal(adminBook.status, 200);
    assert.equal(adminBook.data.booking.supervisedJunior.workerCode, junior.profile.workerCode);
    assert.equal(adminBook.data.booking.workflowState.juniorReview.recommendation, 'HOLD_EXTENSION');
    const adminJrRow = adminWorkers.data.workers.find((w) => w.id === junior.profile.id);
    assert.equal(adminJrRow.approvedSkills[0].currentLevel, 'SENIOR');
    assert.ok(adminJrRow.approvedSkills[0].mentorNotes);
  });

  test('4. Input validation (Zod 400), state guards, and wrong-Senior / wrong-Junior ownership (403/409)', async () => {
    const admin = await prisma.user.findFirst({ where: { role: UserRole.ADMIN } });
    const service = await prisma.serviceCatalogItem.findFirst({
      where: { isActive: true },
      include: { requiredSkill: true, category: true },
    });
    const suffix = crypto.randomBytes(3).toString('hex');
    const pwdHash = await bcrypt.hash('Test@1234', 10);
    const customer = await prisma.user.create({
      data: {
        email: `st4_cust_${suffix}@test.local`,
        passwordHash: pwdHash,
        fullName: 'Suite4 Customer',
        phone: `99200${Math.floor(10000 + Math.random() * 89999)}`,
        role: UserRole.CUSTOMER,
        city: 'Ahmedabad',
      },
    });
    createdUserIds.push(customer.id);

    const srOwner = await createSyntheticWorker({
      adminId: admin.id,
      skillId: service.requiredSkillId,
      level: WorkerLevel.SENIOR,
      suffix: `${suffix}o`,
      tag: 's4o',
      dutyStatus: 'online',
    });
    const srOther = await createSyntheticWorker({
      adminId: admin.id,
      skillId: service.requiredSkillId,
      level: WorkerLevel.SENIOR,
      suffix: `${suffix}x`,
      tag: 's4x',
      dutyStatus: 'online',
    });
    const jr1 = await createSyntheticWorker({
      adminId: admin.id,
      skillId: service.requiredSkillId,
      level: WorkerLevel.JUNIOR,
      suffix: `${suffix}j1`,
      tag: 'j4a',
      dutyStatus: 'online',
    });
    const jrOther = await createSyntheticWorker({
      adminId: admin.id,
      skillId: service.requiredSkillId,
      level: WorkerLevel.JUNIOR,
      suffix: `${suffix}j2`,
      tag: 'j4b',
      dutyStatus: 'online',
    });

    const b = await createSyntheticBooking({
      customerId: customer.id,
      seniorProfileId: srOwner.profile.id,
      seniorUserId: srOwner.user.id,
      service,
      label: 'VAL4',
      suffix,
    });

    // Invalid UUID on pair-junior -> 400
    const badUuid = await api('POST', `/api/worker/bookings/${b.id}/pair-junior`, srOwner.token, {
      juniorWorkerProfileId: 'not-a-uuid',
    });
    assert.equal(badUuid.status, 400);

    // Non-owner Senior cannot pair or complete or remove -> 403
    const otherPair = await api('POST', `/api/worker/bookings/${b.id}/pair-junior`, srOther.token, {
      juniorWorkerProfileId: jr1.profile.id,
    });
    assert.equal(otherPair.status, 403);

    // Review before completion -> 409 INVALID_STATE
    const earlyRev = await api('POST', `/api/worker/bookings/${b.id}/junior-review`, srOwner.token, {
      rating: 5,
      recommendation: 'APPROVE',
    });
    assert.equal(earlyRev.status, 409);

    // Pair valid jr1
    assert.equal(
      (await api('POST', `/api/worker/bookings/${b.id}/pair-junior`, srOwner.token, { juniorWorkerProfileId: jr1.profile.id })).status,
      200
    );

    // Unpaired Junior jrOther cannot acknowledge -> 403
    const wrongAck = await api('POST', `/api/worker/supervised-jobs/${b.id}/acknowledge`, jrOther.token, {
      ackStatus: 'ACKNOWLEDGED',
    });
    assert.equal(wrongAck.status, 403);

    // Invalid ackStatus -> 400
    const badAck = await api('POST', `/api/worker/supervised-jobs/${b.id}/acknowledge`, jr1.token, {
      ackStatus: 'INVALID_ACK',
    });
    assert.equal(badAck.status, 400);

    // Invalid review ratings & bounds -> 400
    const badRating0 = await api('POST', `/api/worker/bookings/${b.id}/complete`, srOwner.token, {
      juniorReview: { rating: 0, recommendation: 'APPROVE' },
    });
    assert.equal(badRating0.status, 400);
    const badRating6 = await api('POST', `/api/worker/bookings/${b.id}/complete`, srOwner.token, {
      juniorReview: { rating: 6, recommendation: 'APPROVE' },
    });
    assert.equal(badRating6.status, 400);
    const badExtra = await api('POST', `/api/worker/bookings/${b.id}/complete`, srOwner.token, {
      juniorReview: { rating: 2, recommendation: 'HOLD_EXTENSION', extraJobsAdded: 99 },
    });
    assert.equal(badExtra.status, 400);

    // Complete b cleanly first (respecting single active FAST booking per worker)
    assert.equal(
      (await api('POST', `/api/worker/bookings/${b.id}/complete`, srOwner.token, {
        juniorReview: { rating: 5, recommendation: 'APPROVE' },
      })).status,
      200
    );

    // Complete cleanly without pairing on a second booking -> junior-review returns 400 NO_JUNIOR_PAIRED
    const bSolo = await createSyntheticBooking({
      customerId: customer.id,
      seniorProfileId: srOwner.profile.id,
      seniorUserId: srOwner.user.id,
      service,
      label: 'SOLO4',
      suffix,
    });
    assert.equal((await api('POST', `/api/worker/bookings/${bSolo.id}/complete`, srOwner.token, {})).status, 200);
    const noJrRev = await api('POST', `/api/worker/bookings/${bSolo.id}/junior-review`, srOwner.token, {
      rating: 5,
      recommendation: 'APPROVE',
    });
    assert.equal(noJrRev.status, 400);
    assert.equal(noJrRev.data.code, 'NO_JUNIOR_PAIRED');
  });

  test('5. Un-pairing Junior (DELETE /pair-junior) releases busy lock so another Senior can re-pair immediately', async () => {
    const admin = await prisma.user.findFirst({ where: { role: UserRole.ADMIN } });
    const service = await prisma.serviceCatalogItem.findFirst({
      where: { isActive: true },
      include: { requiredSkill: true, category: true },
    });
    const suffix = crypto.randomBytes(3).toString('hex');
    const pwdHash = await bcrypt.hash('Test@1234', 10);
    const customer = await prisma.user.create({
      data: {
        email: `st5_cust_${suffix}@test.local`,
        passwordHash: pwdHash,
        fullName: 'Suite5 Customer',
        phone: `99300${Math.floor(10000 + Math.random() * 89999)}`,
        role: UserRole.CUSTOMER,
        city: 'Ahmedabad',
      },
    });
    createdUserIds.push(customer.id);

    const srA = await createSyntheticWorker({
      adminId: admin.id,
      skillId: service.requiredSkillId,
      level: WorkerLevel.SENIOR,
      suffix: `${suffix}a`,
      tag: 's5a',
      dutyStatus: 'online',
    });
    const srB = await createSyntheticWorker({
      adminId: admin.id,
      skillId: service.requiredSkillId,
      level: WorkerLevel.SENIOR,
      suffix: `${suffix}b`,
      tag: 's5b',
      dutyStatus: 'online',
    });
    const jr = await createSyntheticWorker({
      adminId: admin.id,
      skillId: service.requiredSkillId,
      level: WorkerLevel.JUNIOR,
      suffix: `${suffix}j`,
      tag: 'j5',
      dutyStatus: 'online',
    });

    const bA = await createSyntheticBooking({
      customerId: customer.id,
      seniorProfileId: srA.profile.id,
      seniorUserId: srA.user.id,
      service,
      label: 'UNPA',
      suffix,
    });
    const bB = await createSyntheticBooking({
      customerId: customer.id,
      seniorProfileId: srB.profile.id,
      seniorUserId: srB.user.id,
      service,
      label: 'UNPB',
      suffix,
    });

    assert.equal(
      (await api('POST', `/api/worker/bookings/${bA.id}/pair-junior`, srA.token, { juniorWorkerProfileId: jr.profile.id })).status,
      200
    );
    // Junior is busy -> srB fails with 409
    assert.equal(
      (await api('POST', `/api/worker/bookings/${bB.id}/pair-junior`, srB.token, { juniorWorkerProfileId: jr.profile.id })).status,
      409
    );

    // srA removes Junior
    const delRes = await api('DELETE', `/api/worker/bookings/${bA.id}/pair-junior`, srA.token);
    assert.equal(delRes.status, 200);

    // Junior is now free again -> srB succeeds!
    const availB = await api('GET', `/api/worker/bookings/${bB.id}/available-juniors`, srB.token);
    const freeEntry = availB.data.juniors.find((x) => x.workerProfileId === jr.profile.id);
    assert.equal(freeEntry?.availabilityState, 'ONLINE_FREE');

    assert.equal(
      (await api('POST', `/api/worker/bookings/${bB.id}/pair-junior`, srB.token, { juniorWorkerProfileId: jr.profile.id })).status,
      200
    );
  });

  test('6. Live Socket.IO realtime events emitted for assign, ack, hold review & Senior promotion', async () => {
    const admin = await prisma.user.findFirst({ where: { role: UserRole.ADMIN } });
    const service = await prisma.serviceCatalogItem.findFirst({
      where: { isActive: true },
      include: { requiredSkill: true, category: true },
    });
    const suffix = crypto.randomBytes(3).toString('hex');
    const pwdHash = await bcrypt.hash('Test@1234', 10);
    const customer = await prisma.user.create({
      data: {
        email: `st6_cust_${suffix}@test.local`,
        passwordHash: pwdHash,
        fullName: 'Suite6 Customer',
        phone: `99400${Math.floor(10000 + Math.random() * 89999)}`,
        role: UserRole.CUSTOMER,
        city: 'Ahmedabad',
      },
    });
    createdUserIds.push(customer.id);

    const sr = await createSyntheticWorker({
      adminId: admin.id,
      skillId: service.requiredSkillId,
      level: WorkerLevel.SENIOR,
      suffix: `${suffix}s`,
      tag: 's6',
      dutyStatus: 'online',
    });
    // Start at 18 so job #1 (complete with HOLD +1 or #19) -> wait: start at 19 so bHold hits 20 with Hold (+1 -> 21), then bPromo hits 21 -> promotes!
    const jr = await createSyntheticWorker({
      adminId: admin.id,
      skillId: service.requiredSkillId,
      level: WorkerLevel.JUNIOR,
      suffix: `${suffix}j`,
      tag: 'j6',
      completed: 19,
      required: 20,
      dutyStatus: 'online',
    });

    const srSock = ioClient(baseUrl, { path: '/socket.io', auth: { token: sr.token }, transports: ['websocket'] });
    const jrSock = ioClient(baseUrl, { path: '/socket.io', auth: { token: jr.token }, transports: ['websocket'] });

    const waitConnect = (sock) =>
      new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error('Socket connect timeout')), 4000);
        sock.on('connect', () => {
          clearTimeout(t);
          resolve();
        });
      });

    await Promise.all([waitConnect(srSock), waitConnect(jrSock)]);

    const srEvents = [];
    const jrEvents = [];
    srSock.on('booking:junior_acknowledged', (p) => srEvents.push({ event: 'booking:junior_acknowledged', payload: p }));
    jrSock.on('booking:junior_assigned', (p) => jrEvents.push({ event: 'booking:junior_assigned', payload: p }));
    jrSock.on('worker:junior_review_hold', (p) => jrEvents.push({ event: 'worker:junior_review_hold', payload: p }));
    jrSock.on('worker:promoted_senior', (p) => jrEvents.push({ event: 'worker:promoted_senior', payload: p }));

    const waitForEvent = async (arr, evtName, minCount = 1) => {
      const deadline = Date.now() + 4000;
      while (Date.now() < deadline) {
        if (arr.filter((e) => e.event === evtName).length >= minCount) return;
        await new Promise((r) => setTimeout(r, 40));
      }
      throw new Error(`Timed out waiting for socket event ${evtName}`);
    };

    try {
      const bHold = await createSyntheticBooking({
        customerId: customer.id,
        seniorProfileId: sr.profile.id,
        seniorUserId: sr.user.id,
        service,
        label: 'WS20H',
        suffix,
      });

      assert.equal(
        (await api('POST', `/api/worker/bookings/${bHold.id}/pair-junior`, sr.token, { juniorWorkerProfileId: jr.profile.id })).status,
        200
      );
      await waitForEvent(jrEvents, 'booking:junior_assigned');

      assert.equal(
        (await api('POST', `/api/worker/supervised-jobs/${bHold.id}/acknowledge`, jr.token, { ackStatus: 'ACKNOWLEDGED' })).status,
        200
      );
      await waitForEvent(srEvents, 'booking:junior_acknowledged');

      assert.equal(
        (
          await api('POST', `/api/worker/bookings/${bHold.id}/complete`, sr.token, {
            juniorReview: {
              rating: 2,
              tags: ['Work Quality Not Ready'],
              customNote: 'Extend by 1 more job',
              recommendation: 'HOLD_EXTENSION',
              extraJobsAdded: 1,
            },
          })
        ).status,
        200
      );
      await waitForEvent(jrEvents, 'worker:junior_review_hold');

      // Now 20/21 -> complete #21 with APPROVE -> worker:promoted_senior socket event!
      const bPromo = await createSyntheticBooking({
        customerId: customer.id,
        seniorProfileId: sr.profile.id,
        seniorUserId: sr.user.id,
        service,
        label: 'WS21P',
        suffix,
      });
      assert.equal(
        (await api('POST', `/api/worker/bookings/${bPromo.id}/pair-junior`, sr.token, { juniorWorkerProfileId: jr.profile.id })).status,
        200
      );
      assert.equal(
        (
          await api('POST', `/api/worker/bookings/${bPromo.id}/complete`, sr.token, {
            juniorReview: {
              rating: 5,
              tags: ['Good Work Quality'],
              customNote: 'Ready for Senior!',
              recommendation: 'APPROVE',
            },
          })
        ).status,
        200
      );
      await waitForEvent(jrEvents, 'worker:promoted_senior');

      const promoEvt = jrEvents.find((e) => e.event === 'worker:promoted_senior');
      assert.equal(promoEvt.payload.newLevel, 'SENIOR');
      assert.equal(promoEvt.payload.completedCount, 21);
    } finally {
      srSock.disconnect();
      jrSock.disconnect();
    }
  });

  test('7. Multi-category spot check across specialized & standard categories (Seniors & Juniors)', async () => {
    const spotChecks = [
      { seniorEmail: 'travelcommute.worker@gmail.com', categorySlug: 'travel-commute' },
      { seniorEmail: 'foodkitchen.worker@gmail.com', categorySlug: 'food-kitchen' },
      { seniorEmail: 'petservices.worker@gmail.com', categorySlug: 'pet-services' },
      { seniorEmail: 'eventshub.worker@gmail.com', categorySlug: 'events-hub' },
    ];

    const dir = await api('GET', '/api/auth/demo-workers');
    assert.equal(dir.status, 200);

    for (const sc of spotChecks) {
      const srLogin = await api('POST', '/api/auth/login', null, {
        email: sc.seniorEmail,
        password: 'worker123',
      });
      assert.equal(srLogin.status, 200, `Failed Senior login ${sc.seniorEmail}`);
      const roster = await api('GET', '/api/worker/my-juniors', srLogin.data.token);
      assert.equal(roster.status, 200);
      assert.ok(roster.data.juniors.length >= 5, `${sc.seniorEmail} roster should have >= 5 Juniors`);

      const catJuniors = dir.data.juniors.filter((j) => j.categorySlug === sc.categorySlug);
      assert.equal(catJuniors.length, roster.data.juniors.length, `Mismatch on ${sc.categorySlug}`);

      const jrSample = catJuniors[0];
      const jrLogin = await api('POST', '/api/auth/login', null, {
        email: jrSample.email,
        password: jrSample.password,
      });
      assert.equal(jrLogin.status, 200);
      const [dash, prof, card] = await Promise.all([
        api('GET', '/api/worker/dashboard', jrLogin.data.token),
        api('GET', '/api/worker/profile', jrLogin.data.token),
        api('GET', '/api/worker/id-card', jrLogin.data.token),
      ]);
      assert.equal(dash.status, 200);
      assert.equal(prof.status, 200);
      assert.equal(card.status, 200);
      assert.ok(
        dash.data.juniorMentorship?.categoryMentors?.length >= 1,
        `Junior ${jrSample.email} in ${sc.categorySlug} must see at least 1 Senior Mentor`
      );
    }
  });

  test('8. Worker ID Card works with/without photo, syncs photo updates immediately, and passes encrypted QR verification', async () => {
    const admin = await prisma.user.findFirst({ where: { role: UserRole.ADMIN } });
    const service = await prisma.serviceCatalogItem.findFirst({
      where: { isActive: true },
      include: { requiredSkill: true, category: true },
    });
    const suffix = crypto.randomBytes(3).toString('hex');
    const worker = await createSyntheticWorker({
      adminId: admin.id,
      skillId: service.requiredSkillId,
      level: WorkerLevel.JUNIOR,
      suffix,
      tag: 'idcard',
      completed: 4,
      required: 20,
      dutyStatus: 'online',
    });

    // Clear initial avatar to verify ID card QR still works pre-photo + requiresPhoto=true
    await prisma.user.update({ where: { id: worker.user.id }, data: { avatarUrl: null } });

    const preCard = await api('GET', '/api/worker/id-card', worker.token);
    assert.equal(preCard.status, 200);
    assert.equal(preCard.data.idCard.eligible, true);
    assert.equal(preCard.data.idCard.requiresPhoto, true);
    assert.equal(preCard.data.idCard.avatarUrl, null);
    assert.ok(preCard.data.idCard.encryptedQrPayload, 'Eligible worker must still get encryptedQrPayload before uploading photo');

    // Upload new photo -> returns ok=true, avatarUrl, and refreshed idCard with new photo & encryptedQrPayload
    const samplePhoto = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const photoRes = await api('POST', '/api/worker/profile/photo', worker.token, { avatarUrl: samplePhoto });
    assert.equal(photoRes.status, 200);
    assert.equal(photoRes.data.ok, true);
    assert.equal(photoRes.data.avatarUrl, samplePhoto);
    assert.equal(photoRes.data.idCard.requiresPhoto, false);
    assert.equal(photoRes.data.idCard.avatarUrl, samplePhoto);
    assert.ok(photoRes.data.idCard.encryptedQrPayload);

    // Confirm subsequent GET /id-card & /auth/me reflect updated photo
    const [postCard, meRes] = await Promise.all([
      api('GET', '/api/worker/id-card', worker.token),
      api('GET', '/api/auth/me', worker.token),
    ]);
    assert.equal(postCard.status, 200);
    assert.equal(postCard.data.idCard.avatarUrl, samplePhoto);
    assert.equal(meRes.status, 200);
    assert.equal(meRes.data.user.avatarUrl, samplePhoto);

    // Verify encrypted QR roundtrip & returned photo
    const qrVerify = await api('POST', '/api/auth/verify-worker-qr', worker.token, {
      qrPayload: postCard.data.idCard.encryptedQrPayload,
    });
    assert.equal(qrVerify.status, 200);
    assert.equal(qrVerify.data.verified, true);
    assert.equal(qrVerify.data.worker.workerCode, worker.profile.workerCode);
    assert.equal(qrVerify.data.worker.avatarUrl, samplePhoto);
  });

  test('9. Before & After proof photos workflow: stage order guards, camera/gallery base64 upload, delete/retake, realtime broadcast & Customer/Admin visibility', async () => {
    const adminSeed = await prisma.user.findFirst({ where: { role: UserRole.ADMIN } });
    const activeServices = await prisma.serviceCatalogItem.findMany({
      where: { isActive: true },
      include: { requiredSkill: true, category: true },
    });
    const service = activeServices.find((s) => {
      const cfg = s.workflowConfig || {};
      return Boolean(cfg.requiresBeforePhoto) && Boolean(cfg.requiresAfterPhoto);
    });
    assert.ok(service, 'Expected at least one active service requiring both BEFORE_SERVICE and AFTER_SERVICE photos');

    const suffix = crypto.randomBytes(3).toString('hex');
    const pwdHash = await bcrypt.hash('Test@1234', 10);

    const [customer, adminUser, senior] = await Promise.all([
      prisma.user.create({
        data: {
          email: `st9_cust_${suffix}@test.local`,
          passwordHash: pwdHash,
          fullName: 'Suite9 Customer',
          phone: `99810${Math.floor(10000 + Math.random() * 89999)}`,
          role: UserRole.CUSTOMER,
          city: 'Ahmedabad',
        },
      }),
      prisma.user.create({
        data: {
          email: `st9_admin_${suffix}@test.local`,
          passwordHash: pwdHash,
          fullName: 'Suite9 Admin',
          phone: `99820${Math.floor(10000 + Math.random() * 89999)}`,
          role: UserRole.ADMIN,
          city: 'Ahmedabad',
        },
      }),
      createSyntheticWorker({
        adminId: adminSeed.id,
        skillId: service.requiredSkillId,
        level: WorkerLevel.SENIOR,
        suffix,
        tag: 'sr9',
        dutyStatus: 'online',
      }),
    ]);
    createdUserIds.push(customer.id, adminUser.id);

    const [custLogin, adminLogin] = await Promise.all([
      api('POST', '/api/auth/login', null, { email: customer.email, password: 'Test@1234' }),
      api('POST', '/api/auth/login', null, { email: adminUser.email, password: 'Test@1234' }),
    ]);
    assert.equal(custLogin.status, 200);
    assert.equal(adminLogin.status, 200);

    const booking = await prisma.booking.create({
      data: {
        bookingCode: `ST-PROOF-${suffix}`,
        customerId: customer.id,
        categoryId: service.categoryId,
        serviceId: service.id,
        requiredSkillId: service.requiredSkillId,
        assignedWorkerId: senior.profile.id,
        bookingMode: BookingMode.FAST,
        status: BookingStatus.OTP_VERIFIED,
        problemDescription: 'Before & After camera/gallery proof workflow test',
        address: 'Plot 14, Suite Lane, Ahmedabad',
        city: 'Ahmedabad',
        latitude: 23.031,
        longitude: 72.561,
        baseAmount: 299,
        totalAmount: 299,
        subscriptionSnapshot: { tier: 'BASIC', discountPct: 0 },
        customerContactUnlocked: true,
      },
    });
    createdBookingIds.push(booking.id);

    const custSock = ioClient(baseUrl, { path: '/socket.io', auth: { token: custLogin.data.token }, transports: ['websocket'] });
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('Customer socket timeout')), 4000);
      custSock.on('connect', () => {
        clearTimeout(t);
        resolve();
      });
    });
    const statusUpdates = [];
    custSock.on('booking:status_updated', (p) => statusUpdates.push(p));

    const sampleBeforePng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const sampleAfterJpg = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';

    try {
      // 1. AFTER_SERVICE rejected at OTP_VERIFIED -> 400 START_SERVICE_FIRST
      const earlyAfter = await api('POST', `/api/worker/bookings/${booking.id}/proofs`, senior.token, {
        stage: 'AFTER_SERVICE',
        imageUrl: sampleAfterJpg,
      });
      assert.equal(earlyAfter.status, 400);
      assert.equal(earlyAfter.data.code, 'START_SERVICE_FIRST');

      // 2. BEFORE_SERVICE allowed at OTP_VERIFIED (camera/gallery base64) + broadcasts booking:status_updated
      const beforeUpload1 = await api('POST', `/api/worker/bookings/${booking.id}/proofs`, senior.token, {
        stage: 'BEFORE_SERVICE',
        imageUrl: sampleBeforePng,
        caption: 'Initial camera shot',
      });
      assert.equal(beforeUpload1.status, 201);
      assert.equal(beforeUpload1.data.proof.stage, 'BEFORE_SERVICE');

      const deadline = Date.now() + 4000;
      while (Date.now() < deadline && !statusUpdates.some((e) => e.bookingId === booking.id && e.proofStage === 'BEFORE_SERVICE')) {
        await new Promise((r) => setTimeout(r, 40));
      }
      assert.ok(
        statusUpdates.some((e) => e.bookingId === booking.id && e.proofStage === 'BEFORE_SERVICE'),
        'Expected realtime booking:status_updated on proof upload'
      );

      // 3. Delete/retake uploaded photo at OTP_VERIFIED
      const delRes = await api(
        'DELETE',
        `/api/worker/bookings/${booking.id}/proofs/${beforeUpload1.data.proof.id}`,
        senior.token
      );
      assert.equal(delRes.status, 200);
      assert.equal(delRes.data.ok, true);
      assert.equal(delRes.data.deletedId, beforeUpload1.data.proof.id);

      // 4. Transition OTP_VERIFIED -> IN_PROGRESS
      const startRes = await api('POST', `/api/worker/bookings/${booking.id}/start`, senior.token, {});
      assert.equal(startRes.status, 200);
      assert.equal(startRes.data.booking.status, 'IN_PROGRESS');

      // 5. AFTER_SERVICE rejected before BEFORE_SERVICE -> 400 BEFORE_PHOTO_REQUIRED_FIRST
      const afterWithoutBefore = await api('POST', `/api/worker/bookings/${booking.id}/proofs`, senior.token, {
        stage: 'AFTER_SERVICE',
        imageUrl: sampleAfterJpg,
      });
      assert.equal(afterWithoutBefore.status, 400);
      assert.equal(afterWithoutBefore.data.code, 'BEFORE_PHOTO_REQUIRED_FIRST');

      // 6. Re-upload BEFORE_SERVICE, confirm complete still fails -> 400 AFTER_PHOTO_REQUIRED
      const beforeUpload2 = await api('POST', `/api/worker/bookings/${booking.id}/proofs`, senior.token, {
        stage: 'BEFORE_SERVICE',
        imageUrl: sampleBeforePng,
        caption: 'Gallery before photo',
      });
      assert.equal(beforeUpload2.status, 201);

      const earlyComplete = await api('POST', `/api/worker/bookings/${booking.id}/complete`, senior.token, {});
      assert.equal(earlyComplete.status, 400);
      assert.equal(earlyComplete.data.code, 'AFTER_PHOTO_REQUIRED');

      // 7. Upload AFTER_SERVICE photo
      const afterUpload = await api('POST', `/api/worker/bookings/${booking.id}/proofs`, senior.token, {
        stage: 'AFTER_SERVICE',
        imageUrl: sampleAfterJpg,
        caption: 'Completed work proof',
      });
      assert.equal(afterUpload.status, 201);
      assert.equal(afterUpload.data.proof.stage, 'AFTER_SERVICE');

      // 8. Verify Customer & Admin detail APIs both expose BEFORE & AFTER proofs
      const [custView, adminView] = await Promise.all([
        api('GET', `/api/bookings/${booking.id}`, custLogin.data.token),
        api('GET', `/api/admin/bookings/${booking.id}`, adminLogin.data.token),
      ]);
      assert.equal(custView.status, 200);
      assert.equal(adminView.status, 200);
      assert.equal(custView.data.booking.proofs.length, 2);
      assert.equal(adminView.data.booking.proofs.length, 2);
      assert.deepEqual(
        adminView.data.booking.proofs.map((p) => p.stage),
        ['BEFORE_SERVICE', 'AFTER_SERVICE']
      );

      // 9. Complete booking now succeeds 200
      const finishRes = await api('POST', `/api/worker/bookings/${booking.id}/complete`, senior.token, {
        completionNotes: 'Proof photos verified cleanly',
      });
      assert.equal(finishRes.status, 200);
      assert.equal(finishRes.data.booking.status, 'COMPLETED');
    } finally {
      custSock.disconnect();
    }
  });
});
