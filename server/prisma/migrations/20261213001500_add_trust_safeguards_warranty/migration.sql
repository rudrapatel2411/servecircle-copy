-- CreateEnum
CREATE TYPE "TrainingEnrollmentStatus" AS ENUM ('REQUESTED', 'APPROVED_SCHEDULED', 'IN_TRAINING', 'COMPLETED_PROMOTED', 'FAILED_CLOSED', 'DROPPED_OUT', 'REJECTED');

-- CreateEnum
CREATE TYPE "DailyAttendanceStatus" AS ENUM ('PRESENT', 'ABSENT', 'LATE', 'EXCUSED_LEAVE', 'CENTRE_HOLIDAY');

-- CreateEnum
CREATE TYPE "TrainingTestType" AS ENUM ('WEEKLY_TEST', 'FINAL_TEST');

-- CreateEnum
CREATE TYPE "TrainingTestResult" AS ENUM ('PENDING', 'PASS', 'FAIL', 'NEEDS_EXTENSION');

-- CreateEnum
CREATE TYPE "CouponDiscountType" AS ENUM ('PERCENTAGE', 'FLAT');

-- AlterEnum
ALTER TYPE "WalletTransactionType" ADD VALUE 'CASHBACK_EARNED';

-- AlterTable
ALTER TABLE "assessment_centres" ADD COLUMN     "dailyCapacity" INTEGER NOT NULL DEFAULT 30;

-- AlterTable
ALTER TABLE "bookings" ADD COLUMN     "couponCode" TEXT;

-- AlterTable
ALTER TABLE "service_skills" ADD COLUMN     "isTrainingAvailable" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "minAttendancePct" INTEGER NOT NULL DEFAULT 80,
ADD COLUMN     "trainingDays" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "trainingUnavailableReason" TEXT;

-- AlterTable
ALTER TABLE "wallet_transactions" ADD COLUMN     "pointsDelta" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "worker_profiles" ADD COLUMN     "arrivedCancelStrikes" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "cooldownUntil" TIMESTAMP(3),
ADD COLUMN     "lastStrikeAt" TIMESTAMP(3),
ADD COLUMN     "matchingPriorityPenalty" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "worker_strike_logs" (
    "id" TEXT NOT NULL,
    "workerProfileId" TEXT NOT NULL,
    "bookingId" TEXT,
    "strikeType" TEXT NOT NULL DEFAULT 'ARRIVED_CANCEL_NO_OTP',
    "points" INTEGER NOT NULL DEFAULT 1,
    "reason" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "waivedAt" TIMESTAMP(3),
    "waivedByAdminId" TEXT,
    "waiveNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "worker_strike_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_warranties" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "workerProfileId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "warrantyDays" INTEGER NOT NULL DEFAULT 7,
    "damageCoverLimitInr" INTEGER NOT NULL DEFAULT 10000,
    "cashbackPointsAwarded" INTEGER NOT NULL DEFAULT 0,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "claimCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "service_warranties_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warranty_claims" (
    "id" TEXT NOT NULL,
    "claimCode" TEXT NOT NULL,
    "warrantyId" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "claimType" TEXT NOT NULL DEFAULT 'REWORK',
    "description" TEXT NOT NULL,
    "evidenceUrls" JSONB,
    "claimedAmountInr" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "reworkBookingId" TEXT,
    "adminNote" TEXT,
    "resolvedById" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "warranty_claims_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "b2b_organizations" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "orgType" TEXT NOT NULL DEFAULT 'Residential Society',
    "gstin" TEXT,
    "contactName" TEXT NOT NULL,
    "contactPhone" TEXT NOT NULL,
    "contactEmail" TEXT,
    "address" TEXT NOT NULL,
    "city" TEXT NOT NULL DEFAULT 'Ahmedabad',
    "pincode" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "b2b_organizations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "b2b_locations" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "blockType" TEXT NOT NULL DEFAULT 'Residential Tower',
    "unitsCount" INTEGER NOT NULL DEFAULT 48,
    "floorInfo" TEXT,
    "supervisorName" TEXT,
    "supervisorPhone" TEXT,
    "address" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "b2b_locations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "b2b_contracts" (
    "id" TEXT NOT NULL,
    "contractCode" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "categoryName" TEXT NOT NULL DEFAULT 'Facility Operations',
    "engagementType" TEXT NOT NULL DEFAULT 'MONTHLY_AMC',
    "frequency" TEXT NOT NULL DEFAULT 'Monthly',
    "workersAllocated" INTEGER NOT NULL DEFAULT 2,
    "monthlyValueInr" INTEGER NOT NULL DEFAULT 0,
    "gstPct" INTEGER NOT NULL DEFAULT 18,
    "startDate" TEXT NOT NULL,
    "endDate" TEXT,
    "slaTerms" TEXT,
    "contactName" TEXT NOT NULL,
    "contactPhone" TEXT NOT NULL,
    "locationSummary" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING_APPROVAL',
    "adminNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "b2b_contracts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "b2b_work_orders" (
    "id" TEXT NOT NULL,
    "orderCode" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "locationId" TEXT,
    "contractId" TEXT,
    "serviceName" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL DEFAULT 'general',
    "categoryName" TEXT NOT NULL DEFAULT 'Facility Operations',
    "engagementType" TEXT NOT NULL DEFAULT 'ONE_TIME',
    "locationLabel" TEXT NOT NULL,
    "fullSiteAddress" TEXT NOT NULL,
    "pincode" TEXT,
    "orgNameSnapshot" TEXT NOT NULL,
    "gstinSnapshot" TEXT,
    "contactName" TEXT NOT NULL,
    "contactPhone" TEXT NOT NULL,
    "alternatePhone" TEXT,
    "executionDate" TEXT NOT NULL,
    "timeSlot" TEXT NOT NULL,
    "urgency" TEXT NOT NULL DEFAULT 'ROUTINE',
    "workersRequired" INTEGER NOT NULL DEFAULT 2,
    "basePriceInr" INTEGER NOT NULL DEFAULT 0,
    "gstAmountInr" INTEGER NOT NULL DEFAULT 0,
    "totalAmountInr" INTEGER NOT NULL DEFAULT 0,
    "accessInstructions" TEXT,
    "status" TEXT NOT NULL DEFAULT 'REQUESTED',
    "adminNotes" TEXT,
    "assignedAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "b2b_work_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "b2b_work_order_assignments" (
    "id" TEXT NOT NULL,
    "workOrderId" TEXT NOT NULL,
    "workerProfileId" TEXT NOT NULL,
    "roleLabel" TEXT NOT NULL DEFAULT 'Specialist',
    "status" TEXT NOT NULL DEFAULT 'ASSIGNED',
    "completionNote" TEXT,
    "payoutInr" INTEGER NOT NULL DEFAULT 0,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "b2b_work_order_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "b2b_invoices" (
    "id" TEXT NOT NULL,
    "invoiceNumber" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "workOrderId" TEXT,
    "contractId" TEXT,
    "title" TEXT NOT NULL,
    "subtotalInr" INTEGER NOT NULL,
    "gstAmountInr" INTEGER NOT NULL,
    "totalAmountInr" INTEGER NOT NULL,
    "dueDate" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'UNPAID',
    "paymentMethod" TEXT,
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "b2b_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "b2b_support_tickets" (
    "id" TEXT NOT NULL,
    "ticketCode" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'Operations',
    "priority" TEXT NOT NULL DEFAULT 'NORMAL',
    "contactName" TEXT NOT NULL,
    "contactPhone" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "adminReply" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "b2b_support_tickets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "b2b_team_members" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'Supervisor',
    "phone" TEXT NOT NULL,
    "email" TEXT,
    "assignedArea" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "b2b_team_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "training_videos" (
    "id" TEXT NOT NULL,
    "skillId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "channelName" TEXT,
    "youtubeUrl" TEXT NOT NULL,
    "youtubeVideoId" TEXT NOT NULL,
    "thumbnailUrl" TEXT NOT NULL,
    "durationLabel" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isRequired" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "training_videos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rookie_training_enrollments" (
    "id" TEXT NOT NULL,
    "enrollmentCode" TEXT NOT NULL,
    "workerProfileId" TEXT NOT NULL,
    "skillId" TEXT NOT NULL,
    "centreId" TEXT,
    "status" "TrainingEnrollmentStatus" NOT NULL DEFAULT 'REQUESTED',
    "requestNotes" TEXT,
    "dailyStartTime" TEXT,
    "dailyEndTime" TEXT,
    "weeklyOffDay" INTEGER NOT NULL DEFAULT 0,
    "startDate" DATE,
    "baseDays" INTEGER NOT NULL DEFAULT 30,
    "extraDaysAdded" INTEGER NOT NULL DEFAULT 0,
    "expectedEndDate" DATE,
    "completedAt" TIMESTAMP(3),
    "minAttendancePct" INTEGER NOT NULL DEFAULT 80,
    "presentDaysCount" INTEGER NOT NULL DEFAULT 0,
    "absentDaysCount" INTEGER NOT NULL DEFAULT 0,
    "lateDaysCount" INTEGER NOT NULL DEFAULT 0,
    "consecutiveAbsences" INTEGER NOT NULL DEFAULT 0,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "disabledAt" TIMESTAMP(3),
    "disabledReason" TEXT,
    "disabledById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rookie_training_enrollments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rookie_video_views" (
    "id" TEXT NOT NULL,
    "enrollmentId" TEXT NOT NULL,
    "videoId" TEXT NOT NULL,
    "openedCount" INTEGER NOT NULL DEFAULT 0,
    "firstOpenedAt" TIMESTAMP(3),
    "lastOpenedAt" TIMESTAMP(3),
    "isCompleted" BOOLEAN NOT NULL DEFAULT false,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rookie_video_views_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "training_attendances" (
    "id" TEXT NOT NULL,
    "enrollmentId" TEXT NOT NULL,
    "attendanceDate" DATE NOT NULL,
    "status" "DailyAttendanceStatus" NOT NULL,
    "markedById" TEXT NOT NULL,
    "remarks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "training_attendances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "training_test_records" (
    "id" TEXT NOT NULL,
    "enrollmentId" TEXT NOT NULL,
    "testType" "TrainingTestType" NOT NULL,
    "weekNumber" INTEGER,
    "scheduledDate" DATE NOT NULL,
    "conductedAt" TIMESTAMP(3),
    "practicalMarks" INTEGER,
    "theoryMarks" INTEGER,
    "disciplineMarks" INTEGER,
    "totalMarks" INTEGER,
    "maxMarks" INTEGER NOT NULL DEFAULT 100,
    "passingMarks" INTEGER NOT NULL DEFAULT 60,
    "result" "TrainingTestResult" NOT NULL DEFAULT 'PENDING',
    "extraDaysAdded" INTEGER NOT NULL DEFAULT 0,
    "adminNotes" TEXT,
    "gradedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "training_test_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "coupons" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "discountType" "CouponDiscountType" NOT NULL DEFAULT 'PERCENTAGE',
    "discountValue" INTEGER NOT NULL,
    "maxDiscountInr" INTEGER NOT NULL DEFAULT 0,
    "minOrderInr" INTEGER NOT NULL DEFAULT 0,
    "usageLimit" INTEGER NOT NULL DEFAULT 100,
    "usedCount" INTEGER NOT NULL DEFAULT 0,
    "perUserLimit" INTEGER NOT NULL DEFAULT 1,
    "validFrom" DATE NOT NULL,
    "validUntil" DATE NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "coupons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "coupon_redemptions" (
    "id" TEXT NOT NULL,
    "couponId" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "discountAmountInr" INTEGER NOT NULL,
    "originalAmountInr" INTEGER NOT NULL,
    "finalAmountInr" INTEGER NOT NULL,
    "redeemedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "coupon_redemptions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "worker_strike_logs_workerProfileId_expiresAt_waivedAt_idx" ON "worker_strike_logs"("workerProfileId", "expiresAt", "waivedAt");

-- CreateIndex
CREATE INDEX "worker_strike_logs_bookingId_idx" ON "worker_strike_logs"("bookingId");

-- CreateIndex
CREATE UNIQUE INDEX "service_warranties_bookingId_key" ON "service_warranties"("bookingId");

-- CreateIndex
CREATE INDEX "service_warranties_customerId_status_expiresAt_idx" ON "service_warranties"("customerId", "status", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "warranty_claims_claimCode_key" ON "warranty_claims"("claimCode");

-- CreateIndex
CREATE INDEX "warranty_claims_warrantyId_status_idx" ON "warranty_claims"("warrantyId", "status");

-- CreateIndex
CREATE INDEX "warranty_claims_customerId_createdAt_idx" ON "warranty_claims"("customerId", "createdAt");

-- CreateIndex
CREATE INDEX "b2b_organizations_ownerId_idx" ON "b2b_organizations"("ownerId");

-- CreateIndex
CREATE INDEX "b2b_locations_organizationId_idx" ON "b2b_locations"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "b2b_contracts_contractCode_key" ON "b2b_contracts"("contractCode");

-- CreateIndex
CREATE INDEX "b2b_contracts_organizationId_status_idx" ON "b2b_contracts"("organizationId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "b2b_work_orders_orderCode_key" ON "b2b_work_orders"("orderCode");

-- CreateIndex
CREATE INDEX "b2b_work_orders_organizationId_status_createdAt_idx" ON "b2b_work_orders"("organizationId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "b2b_work_orders_status_createdAt_idx" ON "b2b_work_orders"("status", "createdAt");

-- CreateIndex
CREATE INDEX "b2b_work_order_assignments_workerProfileId_status_idx" ON "b2b_work_order_assignments"("workerProfileId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "b2b_work_order_assignments_workOrderId_workerProfileId_key" ON "b2b_work_order_assignments"("workOrderId", "workerProfileId");

-- CreateIndex
CREATE UNIQUE INDEX "b2b_invoices_invoiceNumber_key" ON "b2b_invoices"("invoiceNumber");

-- CreateIndex
CREATE UNIQUE INDEX "b2b_invoices_workOrderId_key" ON "b2b_invoices"("workOrderId");

-- CreateIndex
CREATE INDEX "b2b_invoices_organizationId_status_idx" ON "b2b_invoices"("organizationId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "b2b_support_tickets_ticketCode_key" ON "b2b_support_tickets"("ticketCode");

-- CreateIndex
CREATE INDEX "b2b_support_tickets_organizationId_status_idx" ON "b2b_support_tickets"("organizationId", "status");

-- CreateIndex
CREATE INDEX "b2b_team_members_organizationId_idx" ON "b2b_team_members"("organizationId");

-- CreateIndex
CREATE INDEX "training_videos_skillId_isActive_sortOrder_idx" ON "training_videos"("skillId", "isActive", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "rookie_training_enrollments_enrollmentCode_key" ON "rookie_training_enrollments"("enrollmentCode");

-- CreateIndex
CREATE INDEX "rookie_training_enrollments_workerProfileId_status_idx" ON "rookie_training_enrollments"("workerProfileId", "status");

-- CreateIndex
CREATE INDEX "rookie_training_enrollments_centreId_status_idx" ON "rookie_training_enrollments"("centreId", "status");

-- CreateIndex
CREATE INDEX "rookie_training_enrollments_skillId_status_idx" ON "rookie_training_enrollments"("skillId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "rookie_video_views_enrollmentId_videoId_key" ON "rookie_video_views"("enrollmentId", "videoId");

-- CreateIndex
CREATE INDEX "training_attendances_enrollmentId_attendanceDate_idx" ON "training_attendances"("enrollmentId", "attendanceDate");

-- CreateIndex
CREATE UNIQUE INDEX "training_attendances_enrollmentId_attendanceDate_key" ON "training_attendances"("enrollmentId", "attendanceDate");

-- CreateIndex
CREATE INDEX "training_test_records_enrollmentId_testType_weekNumber_idx" ON "training_test_records"("enrollmentId", "testType", "weekNumber");

-- CreateIndex
CREATE UNIQUE INDEX "coupons_code_key" ON "coupons"("code");

-- CreateIndex
CREATE INDEX "coupons_code_isActive_idx" ON "coupons"("code", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "coupon_redemptions_bookingId_key" ON "coupon_redemptions"("bookingId");

-- CreateIndex
CREATE INDEX "coupon_redemptions_couponId_customerId_idx" ON "coupon_redemptions"("couponId", "customerId");

-- AddForeignKey
ALTER TABLE "worker_strike_logs" ADD CONSTRAINT "worker_strike_logs_workerProfileId_fkey" FOREIGN KEY ("workerProfileId") REFERENCES "worker_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "worker_strike_logs" ADD CONSTRAINT "worker_strike_logs_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "worker_strike_logs" ADD CONSTRAINT "worker_strike_logs_waivedByAdminId_fkey" FOREIGN KEY ("waivedByAdminId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_warranties" ADD CONSTRAINT "service_warranties_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_warranties" ADD CONSTRAINT "service_warranties_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_warranties" ADD CONSTRAINT "service_warranties_workerProfileId_fkey" FOREIGN KEY ("workerProfileId") REFERENCES "worker_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warranty_claims" ADD CONSTRAINT "warranty_claims_warrantyId_fkey" FOREIGN KEY ("warrantyId") REFERENCES "service_warranties"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warranty_claims" ADD CONSTRAINT "warranty_claims_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warranty_claims" ADD CONSTRAINT "warranty_claims_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "b2b_organizations" ADD CONSTRAINT "b2b_organizations_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "b2b_locations" ADD CONSTRAINT "b2b_locations_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "b2b_organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "b2b_contracts" ADD CONSTRAINT "b2b_contracts_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "b2b_organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "b2b_work_orders" ADD CONSTRAINT "b2b_work_orders_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "b2b_organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "b2b_work_orders" ADD CONSTRAINT "b2b_work_orders_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "b2b_locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "b2b_work_orders" ADD CONSTRAINT "b2b_work_orders_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "b2b_contracts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "b2b_work_order_assignments" ADD CONSTRAINT "b2b_work_order_assignments_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "b2b_work_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "b2b_work_order_assignments" ADD CONSTRAINT "b2b_work_order_assignments_workerProfileId_fkey" FOREIGN KEY ("workerProfileId") REFERENCES "worker_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "b2b_invoices" ADD CONSTRAINT "b2b_invoices_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "b2b_organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "b2b_invoices" ADD CONSTRAINT "b2b_invoices_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "b2b_work_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "b2b_invoices" ADD CONSTRAINT "b2b_invoices_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "b2b_contracts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "b2b_support_tickets" ADD CONSTRAINT "b2b_support_tickets_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "b2b_organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "b2b_team_members" ADD CONSTRAINT "b2b_team_members_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "b2b_organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "training_videos" ADD CONSTRAINT "training_videos_skillId_fkey" FOREIGN KEY ("skillId") REFERENCES "service_skills"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rookie_training_enrollments" ADD CONSTRAINT "rookie_training_enrollments_workerProfileId_fkey" FOREIGN KEY ("workerProfileId") REFERENCES "worker_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rookie_training_enrollments" ADD CONSTRAINT "rookie_training_enrollments_skillId_fkey" FOREIGN KEY ("skillId") REFERENCES "service_skills"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rookie_training_enrollments" ADD CONSTRAINT "rookie_training_enrollments_centreId_fkey" FOREIGN KEY ("centreId") REFERENCES "assessment_centres"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rookie_training_enrollments" ADD CONSTRAINT "rookie_training_enrollments_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rookie_training_enrollments" ADD CONSTRAINT "rookie_training_enrollments_disabledById_fkey" FOREIGN KEY ("disabledById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rookie_video_views" ADD CONSTRAINT "rookie_video_views_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "rookie_training_enrollments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rookie_video_views" ADD CONSTRAINT "rookie_video_views_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "training_videos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "training_attendances" ADD CONSTRAINT "training_attendances_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "rookie_training_enrollments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "training_attendances" ADD CONSTRAINT "training_attendances_markedById_fkey" FOREIGN KEY ("markedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "training_test_records" ADD CONSTRAINT "training_test_records_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "rookie_training_enrollments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "training_test_records" ADD CONSTRAINT "training_test_records_gradedById_fkey" FOREIGN KEY ("gradedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coupons" ADD CONSTRAINT "coupons_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_couponId_fkey" FOREIGN KEY ("couponId") REFERENCES "coupons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

