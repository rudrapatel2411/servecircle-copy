import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BookingMode, SubscriptionTier } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { getCommercialConfig, getMatchingConfig, type CommercialConfig, type MatchingConfig } from './configService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const CACHE_TTL_MS = 5 * 60 * 1000;

interface LocalizedSnippet {
  name?: string;
  description?: string;
}

export interface CachedServiceEntry {
  id: string;
  slug: string;
  name: string;
  nameHi: string;
  nameGu: string;
  description: string;
  descriptionHi: string;
  descriptionGu: string;
  categoryId: string;
  categorySlug: string;
  categoryName: string;
  requiredSkillId: string;
  requiredSkillSlug: string;
  requiredSkillName: string;
  basePrice: number;
  standardPrice: number;
  premiumPrice: number;
  defaultBookingMode: BookingMode;
  allowFast: boolean;
  allowAdvance: boolean;
  isAdvanceOriented: boolean;
  isEmergencyEligible: boolean;
  estimatedDurationMin: number;
  workflowKey: string;
  requiresBeforePhoto: boolean;
  requiresAfterPhoto: boolean;
  tags: string[];
  // Pre-normalized search fields
  searchName: string;
  searchNameWords: string[];
  searchCat: string;
  searchCatWords: string[];
  searchDesc: string;
  searchDescWords: string[];
}

export interface CachedPlanSummary {
  code: SubscriptionTier;
  name: string;
  tagline: string | null;
  monthlyPriceInr: number;
  durationDays: number;
  discountPct: number;
  platformFeePct: number;
  defaultAllowFast: boolean;
  defaultAllowAdvance: boolean;
  matchingPriority: number;
  allowSeniorPreference: boolean;
  configuredWarrantyDays: number;
  enforcedWarrantyMinDays: number;
  enforcedWarrantyMaxDays: number;
  supportTier: string;
  perks: string[];
}

export interface CachedKnowledgeSnapshot {
  loadedAt: number;
  categories: Array<{
    id: string;
    slug: string;
    name: string;
    description: string | null;
    serviceCount: number;
    skillCount: number;
  }>;
  skillsCount: number;
  services: CachedServiceEntry[];
  serviceBySlug: Map<string, CachedServiceEntry>;
  plans: CachedPlanSummary[];
  matchingConfig: MatchingConfig;
  commercialConfig: CommercialConfig;
  ultraFastUnlockedSlugs: string[];
  strictAdvanceOnlySlugs: string[];
  fastOnlySlugs: string[];
  emergencyEligibleSlugs: string[];
  plusPlusOnlySlugs: string[];
}

let cachedSnapshot: CachedKnowledgeSnapshot | null = null;
let inFlightKnowledgePromise: Promise<CachedKnowledgeSnapshot> | null = null;
let i18nEnrichmentLoaded = false;
let i18nEn: Record<string, LocalizedSnippet> = {};
let i18nHi: Record<string, LocalizedSnippet> = {};
let i18nGu: Record<string, LocalizedSnippet> = {};

function loadI18nEnrichmentOnce() {
  if (i18nEnrichmentLoaded) return;
  i18nEnrichmentLoaded = true;
  const i18nDir = path.resolve(__dirname, '../../../client/src/i18n');
  const safeRead = (filename: string): Record<string, LocalizedSnippet> => {
    try {
      const fullPath = path.join(i18nDir, filename);
      if (!fs.existsSync(fullPath)) return {};
      const parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  };
  // Strictly used for Hindi/Gujarati search synonym recall on DB-verified slugs only.
  i18nEn = safeRead('services_en.json');
  i18nHi = safeRead('services_hi.json');
  i18nGu = safeRead('services_gu.json');
}

const STOP_WORDS = new Set([
  'my', 'the', 'is', 'are', 'in', 'on', 'at', 'to', 'for', 'of', 'a', 'an', 'and', 'or',
  'i', 'me', 'we', 'you', 'need', 'want', 'book', 'get', 'not', 'working', 'what', 'how',
  'can', 'do', 'does', 'hai', 'hain', 'ka', 'ki', 'ke', 'ko', 'karna', 'karvana', 'chahiye',
  'chaiye', 'mere', 'mera', 'ghar', 'mein', 'che', 'chhe', 'karvu', 'se', 'please', 'pls',
  'help', 'with', 'problem', 'issue', 'broken', 'fix', 'repair', 'service', 'services',
  'home', 'price', 'cost', 'rate', 'kitna', 'ketlo', 'ketla', 'batao', 'bolo', 'show',
  'maru', 'mare', 'ma', 'par', 'kya', 'kaise', 'kahi', 'bhai', 'sir', 'ji',
  'provide', 'offer', 'available', 'madad', 'sakte', 'kar', 'karo', 'tell',
  'about', 'explain', 'list', 'all', 'aap', 'tum', 'tu', 'tame', 'su', 'shu',
]);

// Domain synonyms across English, Hinglish, and Gujlish for DB catalog retrieval
const SYNONYM_MAP: Record<string, string[]> = {
  ac: ['ac', 'air conditioner', 'cooling', 'split', 'window', 'compressor', 'refrigerant'],
  thanda: ['ac', 'fridge', 'cooling'],
  cool: ['ac', 'cooling', 'fridge'],
  cooling: ['ac', 'cooling', 'fridge', 'refrigerator'],
  fridge: ['fridge', 'refrigerator', 'cooling'],
  fan: ['electrician', 'fan', 'wiring', 'switch'],
  pankha: ['electrician', 'fan', 'wiring', 'switch'],
  pankho: ['electrician', 'fan', 'wiring', 'switch'],
  bijli: ['electrician', 'wiring', 'switch', 'mcb', 'electrical', 'power'],
  light: ['electrician', 'lighting', 'lights', 'bulb', 'socket'],
  spark: ['electrician', 'short circuit', 'wiring', 'electrical'],
  mcb: ['electrician', 'electrical', 'wiring', 'safety'],
  switch: ['electrician', 'switch', 'socket', 'wiring'],
  wire: ['electrician', 'wiring', 'electrical'],
  wiring: ['electrician', 'wiring', 'electrical'],
  shock: ['electrician', 'electrical', 'wiring'],
  plumber: ['plumber', 'plumbing', 'pipe', 'leakage', 'tap', 'drain'],
  plumbing: ['plumber', 'plumbing', 'pipe', 'leakage', 'tap'],
  nal: ['plumber', 'plumbing', 'tap', 'leakage', 'pipe'],
  pipe: ['plumber', 'plumbing', 'pipe', 'leakage', 'drain'],
  leak: ['plumber', 'plumbing', 'leakage', 'waterproofing', 'drip'],
  leaking: ['plumber', 'plumbing', 'leakage', 'waterproofing', 'drip'],
  leakage: ['plumber', 'plumbing', 'leakage', 'waterproofing'],
  seepage: ['waterproofing', 'painter', 'damp', 'plumbing', 'leakage'],
  damp: ['waterproofing', 'painter', 'wall', 'seepage'],
  seelan: ['waterproofing', 'painter', 'damp', 'wall'],
  paani: ['plumber', 'water', 'tank', 'purifier', 'ro'],
  pani: ['plumber', 'water', 'tank', 'purifier', 'ro'],
  tanki: ['water tank', 'tank'],
  ro: ['water purifier', 'ro', 'purifier'],
  geyser: ['geyser', 'heater', 'hot water'],
  carpenter: ['carpenter', 'woodwork', 'furniture', 'door', 'cabinet', 'hinge'],
  lakdi: ['carpenter', 'woodwork', 'furniture', 'polish'],
  door: ['carpenter', 'door', 'locksmith', 'doorbell'],
  darwaza: ['carpenter', 'door', 'locksmith'],
  darwajo: ['carpenter', 'door', 'locksmith'],
  hinge: ['carpenter', 'door', 'cabinet'],
  lock: ['locksmith', 'lock', 'key'],
  tala: ['locksmith', 'lock', 'key'],
  talu: ['locksmith', 'lock', 'key'],
  chabi: ['locksmith', 'key', 'lock'],
  chavi: ['locksmith', 'key', 'lock'],
  key: ['locksmith', 'key', 'lock'],
  paint: ['painting', 'painter', 'wall', 'primer', 'wallpaper'],
  rang: ['painting', 'painter', 'wall', 'holi'],
  wall: ['painter', 'painting', 'wallpaper', 'waterproofing'],
  diwar: ['painter', 'painting', 'waterproofing', 'wall'],
  safai: ['cleaning', 'clean', 'deep cleaning', 'sofa', 'bathroom', 'kitchen', 'tank'],
  clean: ['cleaning', 'clean', 'deep cleaning'],
  cleaning: ['cleaning', 'clean', 'deep cleaning'],
  jhadu: ['cleaning', 'deep cleaning'],
  pocha: ['cleaning', 'deep cleaning'],
  sofa: ['sofa', 'carpet', 'upholstery'],
  carpet: ['carpet', 'sofa'],
  bathroom: ['bathroom', 'plumber', 'cleaning'],
  kitchen: ['kitchen', 'chimney', 'cook', 'chef', 'modular'],
  chimney: ['chimney', 'kitchen', 'exhaust'],
  pest: ['pest', 'cockroach', 'termite', 'ants', 'mosquito'],
  cockroach: ['pest', 'cockroach'],
  termite: ['pest', 'termite'],
  deemak: ['pest', 'termite'],
  udhai: ['pest', 'termite'],
  macchar: ['mosquito', 'fogging', 'pest'],
  mosquito: ['mosquito', 'fogging', 'pest'],
  car: ['car', 'windshield', 'battery', 'driver', 'cab', 'detailing'],
  gadi: ['car', 'bike', 'scooter', 'driver'],
  gaadi: ['car', 'bike', 'scooter', 'driver'],
  bike: ['bike', 'scooter', 'puncture'],
  scooter: ['scooter', 'bike', 'puncture'],
  activa: ['scooter', 'bike', 'puncture'],
  battery: ['battery', 'jumpstart', 'car'],
  puncture: ['puncture', 'tyre', 'bike'],
  tyre: ['puncture', 'tyre', 'bike'],
  driver: ['driver', 'cab', 'airport', 'outstation'],
  cab: ['cab', 'airport', 'driver'],
  salon: ['salon', 'beauty', 'makeup'],
  beauty: ['beauty', 'salon', 'makeup'],
  makeup: ['makeup', 'bridal', 'beauty'],
  doctor: ['doctor', 'nurse', 'physio', 'vet'],
  nurse: ['nurse', 'care', 'patient'],
  physio: ['physiotherapy', 'physio'],
  blood: ['blood', 'lab', 'diagnostics'],
  yoga: ['yoga', 'fitness'],
  cook: ['cook', 'chef', 'catering', 'tiffin'],
  khana: ['cook', 'chef', 'catering', 'tiffin'],
  chef: ['chef', 'cook', 'catering'],
  tiffin: ['tiffin', 'dabba'],
  cake: ['cake', 'birthday'],
  birthday: ['birthday', 'cake', 'party', 'decor'],
  party: ['party', 'birthday', 'dj', 'catering', 'lighting', 'anchor'],
  wifi: ['wi-fi', 'wifi', 'router'],
  internet: ['wi-fi', 'wifi', 'router'],
  router: ['router', 'wi-fi', 'wifi'],
  tv: ['tv', 'home theater', 'smart tv'],
  laptop: ['laptop', 'pc', 'computer'],
  cctv: ['cctv', 'camera'],
  pet: ['pet', 'dog', 'cat', 'vet', 'aquarium'],
  dog: ['dog', 'pet', 'vet'],
  kutta: ['dog', 'pet', 'vet'],
  kutro: ['dog', 'pet', 'vet'],
  cat: ['cat', 'pet', 'vet'],
  fish: ['fish', 'aquarium'],
  baby: ['babysitter', 'newborn', 'nanny'],
  baccha: ['babysitter', 'newborn', 'nanny'],
  elder: ['senior', 'elder', 'care'],
  senior: ['senior', 'elder', 'companion'],
  shift: ['shifting', 'packers', 'movers', 'storage', 'transport'],
  shifting: ['shifting', 'packers', 'movers', 'transport'],
  packers: ['packers', 'shifting', 'movers'],
  movers: ['movers', 'packers', 'shifting'],
  tutor: ['tutor', 'tuition', 'english', 'coding'],
  tuition: ['tutor', 'tuition'],
  laundry: ['laundry', 'ironing', 'dry clean'],
  iron: ['ironing', 'laundry'],
  istri: ['ironing', 'laundry'],
  garden: ['garden', 'lawn', 'plant', 'irrigation'],
  plant: ['plant', 'garden', 'lawn'],
  gate: ['welding', 'gate', 'security', 'cctv'],
  welding: ['welding', 'gate'],
  guard: ['security', 'guard'],
  // Devanagari / Gujarati high-frequency terms mapped to English catalog concepts
  'एसी': ['ac', 'cooling'],
  'कूलिंग': ['ac', 'cooling'],
  'बिजली': ['electrician', 'wiring', 'switch'],
  'पंखा': ['electrician', 'fan'],
  'लाइट': ['electrician', 'lighting'],
  'प्लंबर': ['plumber', 'plumbing'],
  'नल': ['plumber', 'tap', 'leakage'],
  'पाइप': ['plumber', 'pipe', 'leakage'],
  'लीकेज': ['plumber', 'leakage', 'waterproofing'],
  'पानी': ['water', 'plumber', 'tank', 'purifier'],
  'सफाई': ['cleaning', 'deep cleaning'],
  'ताला': ['locksmith', 'lock', 'key'],
  'चाबी': ['locksmith', 'key', 'lock'],
  'कारपेंटर': ['carpenter', 'door', 'furniture'],
  'पेंट': ['painter', 'painting', 'wall'],
  'कीड़े': ['pest', 'cockroach'],
  'दीमक': ['termite', 'pest'],
  'कार': ['car', 'wash', 'battery'],
  'बाइक': ['bike', 'puncture'],
  'ड्राइवर': ['driver', 'cab'],
  'ડોક્ટર': ['doctor', 'nurse'],
  'એસી': ['ac', 'cooling'],
  'વીજળી': ['electrician', 'wiring'],
  'પંખો': ['electrician', 'fan'],
  'પ્લમ્બર': ['plumber', 'plumbing'],
  'નળ': ['plumber', 'tap', 'leakage'],
  'પાઇપ': ['plumber', 'pipe', 'leakage'],
  'લીકેજ': ['plumber', 'leakage', 'waterproofing'],
  'પાણી': ['water', 'plumber', 'tank', 'purifier'],
  'સફાઈ': ['cleaning', 'deep cleaning'],
  'તાળું': ['locksmith', 'lock', 'key'],
  'ચાવી': ['locksmith', 'key', 'lock'],
  'સુથાર': ['carpenter', 'door', 'furniture'],
  'રંગ': ['painter', 'painting', 'wall'],
  'કાર': ['car', 'wash', 'battery'],
  'બાઈક': ['bike', 'puncture'],
  'ડ્રાઈવર': ['driver', 'cab'],
};

// Cross-category contextual service suggestions (verified against active DB slugs at runtime)
const RELATED_SERVICE_SLUGS: Record<string, string[]> = {
  'ac-repair': ['electrical-safety', 'electrician-visit', 'air-purifier-service'],
  'electrician-visit': ['electrical-safety', 'smart-doorbell', 'ac-repair'],
  'plumbing-fix': ['waterproofing', 'bathroom-deep-clean', 'water-purifier'],
  'waterproofing': ['painter-pro', 'plumbing-fix', 'deep-clean'],
  'painter-pro': ['waterproofing', 'deep-clean', 'wallpaper-install'],
  'carpenter-visit': ['locksmith-pro', 'furniture-polish', 'modular-kitchen-fix'],
  'locksmith-pro': ['carpenter-visit', 'smart-doorbell', 'cctv-setup'],
  'geyser-repair': ['plumbing-fix', 'electrician-visit', 'electrical-safety'],
  'chimney-service': ['kitchen-deep-clean', 'pest-control', 'electrician-visit'],
  'deep-clean': ['sofa-cleaning', 'pest-control', 'bathroom-deep-clean', 'kitchen-deep-clean'],
  'kitchen-deep-clean': ['chimney-service', 'pest-control', 'fridge-cleaning'],
  'bathroom-deep-clean': ['plumbing-fix', 'water-tank-clean', 'pest-control'],
  'sofa-cleaning': ['deep-clean', 'pest-control', 'sofa-upholstery'],
  'full-home-shifting': ['deep-clean', 'pest-control', 'wifi-setup', 'ac-repair'],
  'office-shifting': ['deep-clean', 'wifi-setup', 'cctv-setup'],
  'tenant-ready': ['deep-clean', 'painter-pro', 'pest-control', 'electrical-safety'],
  'car-wash': ['car-detailing', 'battery-jumpstart', 'engine-coolant'],
  'bike-repair': ['bike-puncture', 'car-wash'],
  'battery-jumpstart': ['car-detailing', 'bike-repair'],
  'wifi-setup': ['cctv-setup', 'smart-tv-setup', 'pc-tuneup'],
  'cctv-setup': ['wifi-setup', 'smart-doorbell', 'electrician-visit'],
  'birthday-decor': ['custom-cake', 'photographer-pro', 'catering-service', 'dj-setup'],
  'doctor-visit': ['lab-diagnostics', 'nurse-home-care', 'pharmacy-delivery'],
  'nurse-home-care': ['physiotherapy', 'elder-care', 'doctor-visit'],
  'elder-care': ['nurse-home-care', 'physiotherapy', 'seniors-computer'],
  'pet-grooming': ['vet-visit', 'pet-walking', 'sofa-cleaning'],
  'plant-care': ['garden-design', 'drip-irrigation', 'lawn-mowing'],
};

function normalizeText(str: string): string {
  return String(str || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(str: string): string[] {
  const n = normalizeText(str);
  return n ? n.split(' ') : [];
}

function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 99;
  const dp: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[a.length][b.length];
}

function matchTermInWords(term: string, words: string[], fullText: string): number {
  if (!term) return 0;
  if (term.includes(' ')) {
    return fullText.includes(term) ? 2 : 0;
  }
  for (const w of words) {
    if (w === term) return 2;
    if (term.length >= 3 && w.startsWith(term)) return 1.4;
    if (term.length >= 5 && w.includes(term)) return 1.0;
  }
  return 0;
}

export function invalidateAiCatalogCache() {
  cachedSnapshot = null;
}

/**
 * Loads active ServeCircle catalog, categories, skills, plans, entitlements and configs
 * directly from PostgreSQL (source of truth) and caches in RAM for 5 minutes.
 * Uses in-flight deduplication and sequential queries to stay gentle on Supabase Session Pooler limits.
 */
export async function getCachedKnowledge(forceRefresh = false): Promise<CachedKnowledgeSnapshot> {
  if (!forceRefresh && cachedSnapshot && Date.now() - cachedSnapshot.loadedAt < CACHE_TTL_MS) {
    return cachedSnapshot;
  }
  if (!forceRefresh && inFlightKnowledgePromise) {
    return inFlightKnowledgePromise;
  }

  inFlightKnowledgePromise = (async () => {
    loadI18nEnrichmentOnce();

    const categoriesDb = await prisma.serviceCategory.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
    });
    const skillsDb = await prisma.serviceSkill.findMany({
      where: { isActive: true },
      select: { id: true, categoryId: true, slug: true, name: true },
    });
    const servicesDb = await prisma.serviceCatalogItem.findMany({
      where: { isActive: true },
      include: {
        category: { select: { id: true, slug: true, name: true } },
        requiredSkill: { select: { id: true, slug: true, name: true } },
      },
      orderBy: [{ category: { sortOrder: 'asc' } }, { name: 'asc' }],
    });
    const plansDb = await prisma.subscriptionPlan.findMany({
      where: { isActive: true },
      orderBy: { monthlyPriceInr: 'asc' },
    });
    const entitlementsDb = await prisma.planServiceEntitlement.findMany({
      include: {
        plan: { select: { code: true } },
        service: { select: { slug: true, isActive: true } },
      },
    });
    const matchingConfig = await getMatchingConfig();
    const commercialConfig = await getCommercialConfig();

  const serviceCountByCat = new Map<string, number>();
  const skillCountByCat = new Map<string, number>();

  for (const s of skillsDb) {
    skillCountByCat.set(s.categoryId, (skillCountByCat.get(s.categoryId) ?? 0) + 1);
  }

  const services: CachedServiceEntry[] = servicesDb.map((svc) => {
    serviceCountByCat.set(svc.categoryId, (serviceCountByCat.get(svc.categoryId) ?? 0) + 1);
    const en = i18nEn[svc.slug] || {};
    const hi = i18nHi[svc.slug] || {};
    const gu = i18nGu[svc.slug] || {};
    const wf = (svc.workflowConfig as { requiresBeforePhoto?: boolean; requiresAfterPhoto?: boolean } | null) || {};
    const tags = Array.isArray(svc.tags) ? svc.tags.map(String) : [];

    const searchName = normalizeText(
      [svc.name, en.name, hi.name, gu.name, svc.slug.replace(/-/g, ' '), svc.requiredSkill.name].join(' ')
    );
    const searchCat = normalizeText([svc.category.name, svc.category.slug.replace(/-/g, ' ')].join(' '));
    const searchDesc = normalizeText(
      [svc.description, en.description, hi.description, gu.description, tags.join(' ')].join(' ')
    );

    return {
      id: svc.id,
      slug: svc.slug,
      name: svc.name,
      nameHi: hi.name || svc.name,
      nameGu: gu.name || svc.name,
      description: svc.description || '',
      descriptionHi: hi.description || svc.description || '',
      descriptionGu: gu.description || svc.description || '',
      categoryId: svc.categoryId,
      categorySlug: svc.category.slug,
      categoryName: svc.category.name,
      requiredSkillId: svc.requiredSkillId,
      requiredSkillSlug: svc.requiredSkill.slug,
      requiredSkillName: svc.requiredSkill.name,
      basePrice: svc.basePrice,
      standardPrice: svc.standardPrice,
      premiumPrice: svc.premiumPrice,
      defaultBookingMode: svc.defaultBookingMode,
      allowFast: svc.allowFast,
      allowAdvance: svc.allowAdvance,
      isAdvanceOriented: svc.isAdvanceOriented,
      isEmergencyEligible: svc.isEmergencyEligible,
      estimatedDurationMin: svc.estimatedDurationMin,
      workflowKey: svc.workflowKey,
      requiresBeforePhoto: Boolean(wf.requiresBeforePhoto),
      requiresAfterPhoto: Boolean(wf.requiresAfterPhoto),
      tags,
      searchName,
      searchNameWords: tokenize(searchName),
      searchCat,
      searchCatWords: tokenize(searchCat),
      searchDesc,
      searchDescWords: tokenize(searchDesc),
    };
  });

  const serviceBySlug = new Map(services.map((s) => [s.slug, s]));

  const ultraFastSet = new Set<string>();
  const plusBlockedFreeSet = new Set<string>();
  for (const ent of entitlementsDb) {
    if (!ent.service.isActive) continue;
    if (ent.plan.code === SubscriptionTier.ULTRA && ent.ultraFastUnlocked && ent.allowFast) {
      ultraFastSet.add(ent.service.slug);
    }
    if (ent.plan.code === SubscriptionTier.FREE && !ent.canAccessService) {
      plusBlockedFreeSet.add(ent.service.slug);
    }
  }

  const strictAdvanceOnlySlugs = services
    .filter((s) => s.isAdvanceOriented && !s.allowFast && !ultraFastSet.has(s.slug))
    .map((s) => s.slug);
  const fastOnlySlugs = services
    .filter((s) => s.allowFast && !s.allowAdvance)
    .map((s) => s.slug);
  const emergencyEligibleSlugs = services
    .filter((s) => s.isEmergencyEligible)
    .map((s) => s.slug);

  const plans: CachedPlanSummary[] = plansDb.map((p) => ({
    code: p.code,
    name: p.name,
    tagline: p.tagline,
    monthlyPriceInr: p.monthlyPriceInr,
    durationDays: p.durationDays,
    discountPct: p.discountPct,
    platformFeePct: p.platformFeePct,
    defaultAllowFast: p.defaultAllowFast,
    defaultAllowAdvance: p.defaultAllowAdvance,
    matchingPriority: p.matchingPriority,
    allowSeniorPreference: p.allowSeniorPreference,
    configuredWarrantyDays: p.warrantyDays,
    // Actual backend activation rule in server/src/services/warrantyService.ts clamps to [7, 15].
    enforcedWarrantyMinDays: 7,
    enforcedWarrantyMaxDays: 15,
    supportTier: p.supportTier,
    perks: Array.isArray(p.perks) ? p.perks.map(String) : [],
  }));

  cachedSnapshot = {
    loadedAt: Date.now(),
    categories: categoriesDb.map((c) => ({
      id: c.id,
      slug: c.slug,
      name: c.name,
      description: c.description,
      serviceCount: serviceCountByCat.get(c.id) ?? 0,
      skillCount: skillCountByCat.get(c.id) ?? 0,
    })),
    skillsCount: skillsDb.length,
    services,
    serviceBySlug,
    plans,
    matchingConfig,
    commercialConfig,
    ultraFastUnlockedSlugs: Array.from(ultraFastSet),
    strictAdvanceOnlySlugs,
    fastOnlySlugs,
    emergencyEligibleSlugs,
    plusPlusOnlySlugs: Array.from(plusBlockedFreeSet),
  };

    return cachedSnapshot;
  })();

  try {
    return await inFlightKnowledgePromise;
  } finally {
    inFlightKnowledgePromise = null;
  }
}

/**
 * Searches active PostgreSQL catalog services with multilingual (EN/HI/GU/Hinglish/Gujlish)
 * synonym matching and safe edit-distance typo tolerance.
 */
export async function searchCatalog(
  query: string,
  options: { categorySlug?: string; limit?: number } = {}
): Promise<CachedServiceEntry[]> {
  const knowledge = await getCachedKnowledge();
  const limit = Math.min(20, Math.max(1, options.limit ?? 8));
  const pool = options.categorySlug
    ? knowledge.services.filter((s) => s.categorySlug === options.categorySlug)
    : knowledge.services;

  const normQuery = normalizeText(query);
  if (!normQuery) {
    return pool.slice(0, limit);
  }

  const rawTokens = normQuery.split(' ').filter(Boolean);
  const meaningfulTokens = rawTokens.filter((t) => !STOP_WORDS.has(t) && (t.length >= 2 || /[^\x00-\x7F]/.test(t)));
  if (meaningfulTokens.length === 0) {
    return [];
  }
  const tokens = meaningfulTokens;

  const scored: Array<{ entry: CachedServiceEntry; score: number }> = [];

  for (const entry of pool) {
    let score = 0;

    if (entry.searchName.includes(normQuery) && normQuery.length >= 3) {
      score += 120;
    }

    for (const token of tokens) {
      const candidates = Array.from(new Set([token, ...(SYNONYM_MAP[token] || [])]));
      let tokenBest = 0;

      for (const term of candidates) {
        const isDirect = term === token;
        const weight = isDirect ? 1 : 0.78;

        const nameHit = matchTermInWords(term, entry.searchNameWords, entry.searchName);
        if (nameHit > 0) tokenBest = Math.max(tokenBest, Math.round(nameHit * 50 * weight));

        const catHit = matchTermInWords(term, entry.searchCatWords, entry.searchCat);
        if (catHit > 0) tokenBest = Math.max(tokenBest, Math.round(catHit * 18 * weight));

        const descHit = matchTermInWords(term, entry.searchDescWords, entry.searchDesc);
        if (descHit > 0) tokenBest = Math.max(tokenBest, Math.round(descHit * 12 * weight));
      }

      if (tokenBest === 0 && token.length >= 4 && /^[a-z0-9]+$/.test(token)) {
        const maxDist = token.length >= 6 ? 2 : 1;
        for (const w of entry.searchNameWords) {
          if (w.length < 4 || !/^[a-z0-9]+$/.test(w)) continue;
          const dist = editDistance(token, w);
          if (dist <= maxDist) {
            tokenBest = Math.max(tokenBest, dist === 1 ? 30 : 18);
          }
        }
      }

      score += tokenBest;
    }

    if (score >= 16) {
      scored.push({ entry, score });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.entry.basePrice - b.entry.basePrice);
  return scored.slice(0, limit).map((x) => x.entry);
}

/**
 * Returns verified active cross-category related services for a set of primary service slugs.
 */
export async function getRelatedActiveServices(
  primarySlugs: string[],
  maxCount = 3
): Promise<CachedServiceEntry[]> {
  const knowledge = await getCachedKnowledge();
  const seen = new Set(primarySlugs);
  const results: CachedServiceEntry[] = [];

  for (const slug of primarySlugs) {
    const related = RELATED_SERVICE_SLUGS[slug] || [];
    for (const relSlug of related) {
      if (seen.has(relSlug)) continue;
      const entry = knowledge.serviceBySlug.get(relSlug);
      if (entry) {
        seen.add(relSlug);
        results.push(entry);
        if (results.length >= maxCount) return results;
      }
    }
  }
  return results;
}

export type PolicyTopic =
  | 'overview'
  | 'booking_modes'
  | 'plans'
  | 'warranty'
  | 'visiting_fee'
  | 'otp_execution'
  | 'emergency'
  | 'coupons'
  | 'safety_hygiene'
  | 'privacy'
  | 'categories_overview';

/**
 * Builds grounded policy information strictly matching actual ServeCircle backend code.
 */
export async function getPlatformPolicyTopic(topic: PolicyTopic | string): Promise<Record<string, unknown>> {
  const k = await getCachedKnowledge();
  const mc = k.matchingConfig;
  const cc = k.commercialConfig;
  const maxRadius = mc.stageRadiiKm[mc.stageRadiiKm.length - 1] ?? 15;
  const workerArrivalShare = Math.round(((cc.arrivalCancelFeeInr ?? 199) * (cc.arrivalFeeWorkerSharePct ?? 85)) / 100);

  const policies: Record<string, Record<string, unknown>> = {
    overview: {
      categoriesCount: k.categories.length,
      skillsCount: k.skillsCount,
      activeServicesCount: k.services.length,
      bookingModes: ['FAST', 'ADVANCE'],
      maxFastRadiusKm: maxRadius,
      plans: k.plans.map((p) => p.code),
      currency: 'INR',
      note: 'All bookings, pricing, OTP verification, matching, and warranty are enforced by the ServeCircle backend.',
    },
    categories_overview: {
      totalCategories: k.categories.length,
      totalSkills: k.skillsCount,
      totalActiveServices: k.services.length,
      categories: k.categories.map((c) => ({
        slug: c.slug,
        name: c.name,
        serviceCount: c.serviceCount,
      })),
    },
    booking_modes: {
      FAST: `Immediate on-demand dispatch. Backend expands radius progressively (${mc.stageRadiiKm.join(' km -> ')} km, up to ${maxRadius} km) over ${mc.maxDeadlineSec}s to online, Ready-to-go, verified Senior workers. If nobody accepts in time, status becomes NO_WORKER_FOUND (never auto-converted; customer can choose ADVANCE explicitly).`,
      ADVANCE: `Scheduled future slot (>5 min ahead). Checks verified Senior workers' weekly availability slots, leaves, and overlapping bookings. Requires ${cc.advanceDepositPct}% online deposit after worker accepts before unlocking contact details.`,
      ultraFastUnlockedServices: k.ultraFastUnlockedSlugs,
      strictAdvanceOnlyServices: k.strictAdvanceOnlySlugs,
      fastOnlyServices: k.fastOnlySlugs,
      plusAndAboveOnlyServices: k.plusPlusOnlySlugs,
    },
    plans: {
      isDemoPlan: true,
      plans: k.plans.map((p) => ({
        code: p.code,
        name: p.name,
        monthlyPriceInr: p.monthlyPriceInr,
        discountPct: p.discountPct,
        platformFeePct: p.platformFeePct,
        matchingPriority: p.matchingPriority,
        allowSeniorPreference: p.allowSeniorPreference,
        actualEnforcedWarrantyDays: '7 to 15 days (clamped by backend warrantyService.ts)',
        note:
          p.configuredWarrantyDays > 15
            ? `Plan metadata lists ${p.configuredWarrantyDays} days, but backend warranty activation currently grants up to 15 days.`
            : undefined,
      })),
    },
    warranty: {
      enforcedRangeDays: '7–15 days',
      damageCoverMaxInr: cc.damageCoverMaxInr,
      servePointsCashbackPct: cc.servePointsCashbackPct,
      eligibilityCondition:
        'Activated ONLY when a booking reaches CLOSED after genuine in-app payment with verified Start OTP (otpVerifiedAt != null). Off-platform cash bypasses forfeit warranty and Damage Cover.',
      importantNote:
        'Do NOT promise 30-day or 90-day warranties. Even though higher plan records mention 30/90 days, actual backend activation logic in warrantyService.ts currently enforces 7–15 days (7 for Free, 15 capped for paid plans).',
    },
    visiting_fee: {
      amountInr: cc.arrivalCancelFeeInr,
      workerSharePct: cc.arrivalFeeWorkerSharePct,
      workerShareInr: workerArrivalShare,
      triggers: [
        'Customer cancels a non-emergency booking after worker has marked ARRIVED (before OTP verification).',
        'Customer rejects an extra-work quotation submitted by the worker.',
      ],
      unpaidDueRule:
        'Deducted from ServeCircle wallet first; any remainder becomes pendingDue and blocks new non-emergency bookings until settled.',
      normalGracePeriodMin: cc.cancellationFeeGraceMin,
      normalCancelFeePctAfterGrace: cc.cancellationFeePct,
    },
    otp_execution: {
      startOtpRule:
        'A 4-digit Start OTP is generated and revealed to the customer ONLY when the worker marks ARRIVED. Share it only after checking the worker at your doorstep and optionally scanning their ServeCircle QR ID Card.',
      otpExpiryMin: cc.otpExpiryMin,
      otpMaxAttempts: cc.otpMaxAttempts,
      photosRule:
        'Certain categories (AC/appliance, cleaning, vehicle, relocation, electrical/plumbing) require Before and/or After photo proofs uploaded by the worker before completion.',
      quotationRule:
        'Extra work or spare parts require an in-app versioned quotation approved by the customer before being added to the total.',
    },
    emergency: {
      backendEmergencyEligibleSlugs: k.emergencyEligibleSlugs,
      workflow:
        'Emergency requests bypass regular queues and pendingDue blocks and route straight to ServeCircle Admin Ops for immediate technician dispatch.',
      criticalSafetyRule:
        'For immediate life-safety danger (active fire, gas leak odor, severe electrical shock, structural collapse, or medical emergency), call India emergency helpline 112 (or 108 Ambulance) immediately and follow safety isolation steps (turn off MCB / main valve / open windows without flipping switches).',
      note: 'Do not guarantee emergency dispatch for non-eligible catalog services; mention Emergency Hub only for urgent household situations covered by ServeCircle.',
    },
    coupons: {
      rule: 'ServeCircle promo/coupon codes are private social-media-only codes managed by Admin. AI cannot list, reveal, guess, or promise coupon codes. If a customer already has a code, they can apply and validate it on the Live Tracking / Checkout payment screen.',
    },
    safety_hygiene: {
      juniorRule:
        'Junior professionals must complete supervised training jobs with a verified Senior Specialist in the same category before unlocking independent solo jobs (PoliciesPage states 5 supervised jobs as the mentorship standard).',
      hygieneStandards:
        'Clean uniform, ServeCircle Digital QR ID Card, sanitized tools, drop-cloth, indoor shoe covers, and post-work cleanup.',
      workerVerification:
        'Customers can scan a worker’s encrypted ServeCircle QR ID Card using the in-app Verify Worker scanner.',
    },
    privacy: {
      addressAndPhoneMasking:
        'Exact customer street address and personal mobile number stay masked from workers until booking acceptance/confirmation.',
      activeOnlyGps:
        'Worker live GPS is tracked only during online duty or active assigned jobs and stops when offline.',
      diagnosticPhotos:
        'Photos uploaded in this AI assistant are analyzed in memory to identify visible issues and are NOT saved to the ServeCircle database.',
      noDataExposure: 'Passwords, OTPs, QR tokens, and payment credentials are never shared with AI.',
    },
  };

  if (topic in policies) {
    return { topic, ...policies[topic] };
  }
  return { topic: 'overview', ...policies.overview };
}
