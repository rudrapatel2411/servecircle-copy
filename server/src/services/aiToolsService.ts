import { BookingMode, BookingStatus } from '@prisma/client';
import { type FunctionDeclaration, Type } from '@google/genai';
import { prisma } from '../lib/prisma.js';
import { evaluateServiceEligibility, getActiveCustomerSubscription } from './subscriptionService.js';
import {
  evaluateWorkerFastEligibility,
  findEligibleAdvanceWorkers,
  queryBoundingBoxSeniorWorkers,
} from './presenceService.js';
import { getMatchingConfig } from './configService.js';
import { getOrCreateCustomerWallet } from './walletService.js';
import {
  getCachedKnowledge,
  getPlatformPolicyTopic,
  getRelatedActiveServices,
  searchCatalog,
} from './aiKnowledgeService.js';

export interface CustomerAiRequestContext {
  userId: string;
  city?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

/**
 * Gemini Function Declarations strictly scoped to read-only, PII-safe customer operations.
 * AI can NEVER write to bookings, payments, OTPs, wallets, or worker records.
 */
export const AI_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'search_services',
    description:
      'Search ServeCircle active services stored in PostgreSQL using English, Hindi, Gujarati, or Hinglish problem keywords. Always use this before recommending any service so you only recommend real active slugs.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Problem or service keywords (e.g. "ac not cooling", "bathroom tap leak", "sofa cleaning", "door lock").',
        },
        categorySlug: {
          type: Type.STRING,
          description: 'Optional canonical category slug filter (e.g. "home-repairs", "cleaning-hygiene", "vehicle-services").',
        },
        limit: {
          type: Type.INTEGER,
          description: 'Maximum results to return (1 to 10, default 6).',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'get_service_quote_and_eligibility',
    description:
      'Evaluate authoritative backend pricing, plan discount, platform fee, FAST/ADVANCE eligibility, Ultra FAST unlock, and emergency eligibility for a specific service slug for the logged-in customer.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        serviceSlug: {
          type: Type.STRING,
          description: 'Exact active service slug returned by search_services (e.g. "ac-repair").',
        },
        serviceTier: {
          type: Type.STRING,
          enum: ['standard', 'premium'],
          description: 'Optional tier (default "standard").',
        },
        requestedMode: {
          type: Type.STRING,
          enum: ['FAST', 'ADVANCE'],
          description: 'Optional booking mode to inspect.',
        },
      },
      required: ['serviceSlug'],
    },
  },
  {
    name: 'check_live_availability',
    description:
      'Check aggregate nearby verified Senior worker availability using the real ServeCircle matching engine (up to 15 km for FAST, slot check for ADVANCE). Never exposes worker names, phones, or GPS.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        serviceSlug: {
          type: Type.STRING,
          description: 'Exact active service slug.',
        },
        mode: {
          type: Type.STRING,
          enum: ['FAST', 'ADVANCE'],
          description: 'FAST for immediate nearby workers or ADVANCE for scheduled slot.',
        },
        city: {
          type: Type.STRING,
          description: 'Optional city name if customer mentioned one.',
        },
        scheduledStartAtIso: {
          type: Type.STRING,
          description: 'Optional ISO datetime for ADVANCE slot check.',
        },
      },
      required: ['serviceSlug', 'mode'],
    },
  },
  {
    name: 'get_customer_context',
    description:
      'Fetch the logged-in customer’s own subscription plan, wallet balance, unpaid visiting fee due, ServePoints, and concise recent booking statuses (no PII, no OTP codes, no worker phone/GPS).',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'get_platform_policy',
    description:
      'Retrieve verified ServeCircle platform rules and policies directly from backend config (booking modes, plans, warranty, visiting fee, OTP execution, emergency safety, coupon privacy, hygiene, privacy, or categories overview).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        topic: {
          type: Type.STRING,
          enum: [
            'overview',
            'categories_overview',
            'booking_modes',
            'plans',
            'warranty',
            'visiting_fee',
            'otp_execution',
            'emergency',
            'coupons',
            'safety_hygiene',
            'privacy',
          ],
          description: 'Policy topic to retrieve.',
        },
      },
      required: ['topic'],
    },
  },
];

function buildDistanceRangeLabel(distanceKm: number | null): string | null {
  if (distanceKm === null || !Number.isFinite(distanceKm)) return null;
  if (distanceKm <= 4) return 'within 4 km';
  if (distanceKm <= 8) return 'within 8 km';
  if (distanceKm <= 15) return 'within 15 km';
  return 'outside 15 km';
}

export async function toolCheckServiceAvailability(
  ctx: CustomerAiRequestContext,
  args: {
    serviceSlug: string;
    mode: 'FAST' | 'ADVANCE';
    city?: string;
    scheduledStartAtIso?: string;
  }
) {
  const knowledge = await getCachedKnowledge();
  const svc = knowledge.serviceBySlug.get(args.serviceSlug);
  if (!svc) {
    return { available: false, status: 'SERVICE_NOT_FOUND', note: 'Service not found in active catalog.' };
  }

  const mode = args.mode === 'ADVANCE' ? 'ADVANCE' : 'FAST';
  const resolvedCity = (args.city || ctx.city || '').trim();
  const hasCoords =
    typeof ctx.latitude === 'number' &&
    Number.isFinite(ctx.latitude) &&
    typeof ctx.longitude === 'number' &&
    Number.isFinite(ctx.longitude);

  // Check plan/mode eligibility first so we never claim availability if ineligible
  const elig = await evaluateServiceEligibility({
    userId: ctx.userId,
    serviceSlugOrId: svc.slug,
  }).catch(() => null);

  if (elig && !elig.entitlement.canAccessService) {
    return {
      serviceSlug: svc.slug,
      mode,
      available: false,
      status: 'PLAN_RESTRICTED',
      note: elig.entitlement.accessDeniedReason || 'This service requires a higher subscription plan.',
    };
  }
  if (elig && mode === 'FAST' && !elig.entitlement.allowFast) {
    return {
      serviceSlug: svc.slug,
      mode,
      available: false,
      status: 'MODE_NOT_ELIGIBLE',
      note: elig.entitlement.fastDeniedReason || 'FAST booking is not eligible on your current plan for this service.',
    };
  }
  if (elig && mode === 'ADVANCE' && !elig.entitlement.allowAdvance) {
    return {
      serviceSlug: svc.slug,
      mode,
      available: false,
      status: 'MODE_NOT_ELIGIBLE',
      note: elig.entitlement.advanceDeniedReason || 'This service is FAST-only and cannot be booked in ADVANCE.',
    };
  }

  if (mode === 'FAST') {
    if (!hasCoords) {
      return {
        serviceSlug: svc.slug,
        mode: 'FAST',
        available: null,
        status: 'LOCATION_REQUIRED',
        note: 'Exact GPS/map pin location is required on the booking page to check live nearby FAST workers within 15 km.',
      };
    }

    const cfg = await getMatchingConfig();
    const maxRadiusKm = cfg.stageRadiiKm[cfg.stageRadiiKm.length - 1] ?? 15;
    const now = new Date();
    const candidates = await queryBoundingBoxSeniorWorkers({
      requiredSkillId: svc.requiredSkillId,
      targetLat: ctx.latitude!,
      targetLng: ctx.longitude!,
      radiusKm: maxRadiusKm,
      excludeWorkerIds: [],
      now,
    });

    let eligibleCount = 0;
    let nearestDist: number | null = null;
    for (const w of candidates) {
      const check = evaluateWorkerFastEligibility({
        worker: w,
        requiredSkillId: svc.requiredSkillId,
        targetLat: ctx.latitude!,
        targetLng: ctx.longitude!,
        maxRadiusKm,
        now,
        requireLiveSocket: cfg.requireLiveSocket !== false,
      });
      if (check.eligible && check.distanceKm !== null) {
        eligibleCount += 1;
        if (nearestDist === null || check.distanceKm < nearestDist) {
          nearestDist = check.distanceKm;
        }
      }
    }

    return {
      serviceSlug: svc.slug,
      mode: 'FAST',
      available: eligibleCount > 0,
      eligibleOnlineWorkersCount: eligibleCount,
      searchRadiusKm: maxRadiusKm,
      nearestRangeLabel: buildDistanceRangeLabel(nearestDist),
      note:
        eligibleCount > 0
          ? `${eligibleCount} verified Senior specialist(s) currently appear online and ready within ${maxRadiusKm} km (${buildDistanceRangeLabel(nearestDist)}). Final assignment still requires booking confirmation and worker acceptance.`
          : `No online Senior specialist for ${svc.name} is currently ready within ${maxRadiusKm} km. Do not promise instant ETA; suggest ADVANCE scheduling if eligible.`,
    };
  }

  // ADVANCE mode check
  if (!resolvedCity && !hasCoords) {
    return {
      serviceSlug: svc.slug,
      mode: 'ADVANCE',
      available: null,
      status: 'CITY_REQUIRED',
      note: 'Select a city or address on the booking page to check available ADVANCE slots.',
    };
  }

  const slotStart =
    args.scheduledStartAtIso && !Number.isNaN(new Date(args.scheduledStartAtIso).getTime())
      ? new Date(args.scheduledStartAtIso)
      : new Date(Date.now() + 24 * 60 * 60 * 1000);
  const effectiveStart =
    slotStart.getTime() > Date.now() + 10 * 60 * 1000
      ? slotStart
      : new Date(Date.now() + 24 * 60 * 60 * 1000);
  const effectiveEnd = new Date(effectiveStart.getTime() + svc.estimatedDurationMin * 60 * 1000);

  const advanceWorkers = await findEligibleAdvanceWorkers({
    requiredSkillId: svc.requiredSkillId,
    city: resolvedCity || 'Unknown',
    scheduledStartAt: effectiveStart,
    scheduledEndAt: effectiveEnd,
    targetLat: hasCoords ? ctx.latitude! : undefined,
    targetLng: hasCoords ? ctx.longitude! : undefined,
  });

  return {
    serviceSlug: svc.slug,
    mode: 'ADVANCE',
    available: advanceWorkers.length > 0,
    checkedSlotIso: effectiveStart.toISOString(),
    eligibleSlotWorkersCount: advanceWorkers.length,
    note:
      advanceWorkers.length > 0
        ? `At least ${advanceWorkers.length} verified Senior specialist(s) match this slot. Worker acceptance and online deposit confirm the booking.`
        : `No verified Senior specialist matched the checked slot (${effectiveStart.toISOString().slice(0, 10)}) in ${resolvedCity || 'your area'}. Suggest picking another date/time on the booking page.`,
  };
}

export async function toolGetCustomerContext(userId: string) {
  const [subInfo, wallet, recentBookings] = await Promise.all([
    getActiveCustomerSubscription(userId),
    getOrCreateCustomerWallet(userId),
    prisma.booking.findMany({
      where: { customerId: userId },
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: {
        id: true,
        bookingCode: true,
        status: true,
        subStatus: true,
        bookingMode: true,
        paymentStatus: true,
        totalAmount: true,
        scheduledStartAt: true,
        createdAt: true,
        service: { select: { slug: true, name: true } },
        warranty: { select: { status: true, expiresAt: true, warrantyDays: true } },
      },
    }),
  ]);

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
    BookingStatus.COMPLETED,
  ];

  // Intentionally omit email, phone, full address, OTP value, worker PII, and internal payment refs.
  return {
    subscription: {
      planCode: subInfo.plan.code,
      planName: subInfo.plan.name,
      discountPct: subInfo.plan.discountPct,
      platformFeePct: subInfo.plan.platformFeePct,
      allowSeniorPreference: subInfo.plan.allowSeniorPreference,
      expiresAt: subInfo.subscription?.expiresAt?.toISOString() ?? null,
      expiredDuringCheck: subInfo.expiredDuringCheck,
    },
    wallet: {
      balanceInr: wallet.balance,
      pendingDueInr: wallet.pendingDue,
      servePoints: wallet.servePoints,
      blockedForNonEmergencyBooking: wallet.pendingDue > 0,
    },
    recentBookings: recentBookings.map((b) => ({
      bookingId: b.id,
      bookingCode: b.bookingCode,
      serviceSlug: b.service.slug,
      serviceName: b.service.name,
      status: b.status,
      subStatus: b.subStatus,
      bookingMode: b.bookingMode,
      paymentStatus: b.paymentStatus,
      totalAmount: b.totalAmount,
      isActive: activeStatuses.includes(b.status),
      scheduledStartAt: b.scheduledStartAt?.toISOString() ?? null,
      hasOtpReadyHint: b.status === BookingStatus.ARRIVED,
      warrantyActive: Boolean(b.warranty && b.warranty.status === 'ACTIVE' && b.warranty.expiresAt > new Date()),
      warrantyDays: b.warranty?.warrantyDays ?? null,
      warrantyExpiresAt: b.warranty?.expiresAt?.toISOString() ?? null,
    })),
  };
}

export async function executeAiTool(
  toolName: string,
  rawArgs: Record<string, unknown>,
  ctx: CustomerAiRequestContext
): Promise<Record<string, unknown>> {
  switch (toolName) {
    case 'search_services': {
      const query = String(rawArgs.query || '').trim();
      const categorySlug = typeof rawArgs.categorySlug === 'string' && rawArgs.categorySlug.trim()
        ? rawArgs.categorySlug.trim()
        : undefined;
      const limit = Number(rawArgs.limit || 6);
      const matches = await searchCatalog(query, { categorySlug, limit });
      const related = await getRelatedActiveServices(
        matches.slice(0, 2).map((m) => m.slug),
        3
      );
      return {
        matches: matches.map((s) => ({
          slug: s.slug,
          name: s.name,
          nameHi: s.nameHi,
          nameGu: s.nameGu,
          categorySlug: s.categorySlug,
          categoryName: s.categoryName,
          description: s.description,
          basePrice: s.basePrice,
          standardPrice: s.standardPrice,
          premiumPrice: s.premiumPrice,
          defaultBookingMode: s.defaultBookingMode,
          allowFast: s.allowFast,
          allowAdvance: s.allowAdvance,
          isAdvanceOriented: s.isAdvanceOriented,
          isEmergencyEligible: s.isEmergencyEligible,
          estimatedDurationMin: s.estimatedDurationMin,
          requiresBeforePhoto: s.requiresBeforePhoto,
          requiresAfterPhoto: s.requiresAfterPhoto,
        })),
        relatedSuggestions: related.map((r) => ({
          slug: r.slug,
          name: r.name,
          categorySlug: r.categorySlug,
          categoryName: r.categoryName,
          basePrice: r.basePrice,
        })),
        totalFound: matches.length,
      };
    }

    case 'get_service_quote_and_eligibility': {
      const serviceSlug = String(rawArgs.serviceSlug || '').trim();
      if (!serviceSlug) return { error: 'serviceSlug is required' };
      const tier = rawArgs.serviceTier === 'premium' ? 'premium' : 'standard';
      try {
        const std = await evaluateServiceEligibility({
          userId: ctx.userId,
          serviceSlugOrId: serviceSlug,
          serviceTier: tier,
        });
        const alt = await evaluateServiceEligibility({
          userId: ctx.userId,
          serviceSlugOrId: serviceSlug,
          serviceTier: tier === 'standard' ? 'premium' : 'standard',
        });
        return {
          service: {
            slug: std.service.slug,
            name: std.service.name,
            categorySlug: std.service.categorySlug,
            categoryName: std.service.categoryName,
            estimatedDurationMin: std.service.estimatedDurationMin,
            isAdvanceOriented: std.service.isAdvanceOriented,
            isEmergencyEligible: std.service.isEmergencyEligible,
          },
          entitlement: {
            planCode: std.entitlement.planCode,
            planName: std.entitlement.planName,
            canAccessService: std.entitlement.canAccessService,
            accessDeniedReason: std.entitlement.accessDeniedReason,
            allowFast: std.entitlement.allowFast,
            fastDeniedReason: std.entitlement.fastDeniedReason,
            allowAdvance: std.entitlement.allowAdvance,
            advanceDeniedReason: std.entitlement.advanceDeniedReason,
            ultraFastUnlocked: std.entitlement.ultraFastUnlocked,
            allowSeniorPreference: std.entitlement.allowSeniorPreference,
            discountPct: std.entitlement.discountPct,
            platformFeePct: std.entitlement.platformFeePct,
            enforcedWarrantyNote: '7 to 15 days rework warranty (backend clamps to 7–15 days)',
          },
          selectedPricing: std.pricing,
          alternateTierPricing: alt.pricing,
        };
      } catch (err) {
        return { error: err instanceof Error ? err.message : 'Service not found or ineligible' };
      }
    }

    case 'check_live_availability': {
      const serviceSlug = String(rawArgs.serviceSlug || '').trim();
      if (!serviceSlug) return { error: 'serviceSlug is required' };
      const mode = rawArgs.mode === 'ADVANCE' ? 'ADVANCE' : 'FAST';
      return toolCheckServiceAvailability(ctx, {
        serviceSlug,
        mode,
        city: typeof rawArgs.city === 'string' ? rawArgs.city : undefined,
        scheduledStartAtIso:
          typeof rawArgs.scheduledStartAtIso === 'string' ? rawArgs.scheduledStartAtIso : undefined,
      });
    }

    case 'get_customer_context':
      return toolGetCustomerContext(ctx.userId);

    case 'get_platform_policy':
      return getPlatformPolicyTopic(String(rawArgs.topic || 'overview'));

    default:
      return { error: `Unknown tool: ${toolName}` };
  }
}

/**
 * Ensures every recommended service card returned to the frontend is hydrated and verified
 * directly from PostgreSQL + evaluateServiceEligibility (never trusting LLM-generated prices or slugs).
 */
export async function hydrateVerifiedRecommendations(
  userId: string,
  items: Array<{
    slug: string;
    reason?: string;
    relationType?: 'primary' | 'related';
  }>,
  problemHint?: string,
  language: 'en' | 'hi' | 'gu' = 'en'
) {
  const knowledge = await getCachedKnowledge();
  const seen = new Set<string>();
  const verified: Array<{
    slug: string;
    serviceId: string;
    name: string;
    displayName: string;
    categorySlug: string;
    categoryName: string;
    description: string;
    standardPrice: number;
    premiumPrice: number;
    userStandardTotal: number;
    userPremiumTotal: number;
    discountPct: number;
    platformFeePct: number;
    advanceDepositRequired: number;
    planCode: string;
    canAccessService: boolean;
    accessDeniedReason: string | null;
    allowFast: boolean;
    allowAdvance: boolean;
    ultraFastUnlocked: boolean;
    isEmergencyEligible: boolean;
    estimatedDurationMin: number;
    defaultBookingMode: BookingMode;
    relationType: 'primary' | 'related';
    reason: string;
    bookingUrl: string;
  }> = [];

  for (const item of items) {
    const slug = String(item.slug || '').trim().toLowerCase();
    if (!slug || seen.has(slug)) continue;
    const svc = knowledge.serviceBySlug.get(slug);
    if (!svc) continue;
    seen.add(slug);

    try {
      const stdEval = await evaluateServiceEligibility({
        userId,
        serviceSlugOrId: slug,
        serviceTier: 'standard',
      });
      const premEval = await evaluateServiceEligibility({
        userId,
        serviceSlugOrId: slug,
        serviceTier: 'premium',
      });

      const qs = new URLSearchParams();
      qs.set('serviceId', svc.slug);
      qs.set('tier', 'standard');
      if (problemHint && problemHint.trim()) {
        qs.set('problem', problemHint.trim().slice(0, 220));
      }

      const displayName =
        language === 'hi' ? svc.nameHi : language === 'gu' ? svc.nameGu : svc.name;

      verified.push({
        slug: svc.slug,
        serviceId: svc.id,
        name: svc.name,
        displayName,
        categorySlug: svc.categorySlug,
        categoryName: svc.categoryName,
        description:
          language === 'hi' ? svc.descriptionHi : language === 'gu' ? svc.descriptionGu : svc.description,
        standardPrice: svc.standardPrice,
        premiumPrice: svc.premiumPrice,
        userStandardTotal: stdEval.pricing.totalAmount,
        userPremiumTotal: premEval.pricing.totalAmount,
        discountPct: stdEval.entitlement.discountPct,
        platformFeePct: stdEval.entitlement.platformFeePct,
        advanceDepositRequired: stdEval.pricing.advanceDepositRequired,
        planCode: stdEval.entitlement.planCode,
        canAccessService: stdEval.entitlement.canAccessService,
        accessDeniedReason: stdEval.entitlement.accessDeniedReason,
        allowFast: stdEval.entitlement.allowFast,
        allowAdvance: stdEval.entitlement.allowAdvance,
        ultraFastUnlocked: stdEval.entitlement.ultraFastUnlocked,
        isEmergencyEligible: svc.isEmergencyEligible,
        estimatedDurationMin: svc.estimatedDurationMin,
        defaultBookingMode: svc.defaultBookingMode,
        relationType: item.relationType === 'related' ? 'related' : 'primary',
        reason: (item.reason || '').trim().slice(0, 180),
        bookingUrl: `/customer/book?${qs.toString()}`,
      });
    } catch {
      // Skip any service that fails live eligibility verification
    }

    if (verified.length >= 6) break;
  }

  return verified;
}
