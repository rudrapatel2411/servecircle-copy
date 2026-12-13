import { prisma } from './prisma.js';
import { TtlCache } from './ttlCache.js';

const lookupCache = new TtlCache<CatalogMaps>(4);
const LOOKUP_TTL_MS = 120_000;

export interface CatalogMaps {
  categoriesById: Map<string, Awaited<ReturnType<typeof prisma.serviceCategory.findMany>>[number]>;
  skillsById: Map<string, Awaited<ReturnType<typeof prisma.serviceSkill.findMany>>[number] & { category?: Awaited<ReturnType<typeof prisma.serviceCategory.findMany>>[number] }>;
  servicesById: Map<string, Awaited<ReturnType<typeof prisma.serviceCatalogItem.findMany>>[number]>;
}

export async function getCatalogMaps(): Promise<CatalogMaps> {
  return lookupCache.getOrSet('maps', LOOKUP_TTL_MS, async () => {
    const [categories, services] = await Promise.all([
      prisma.serviceCategory.findMany({ include: { skills: true } }),
      prisma.serviceCatalogItem.findMany(),
    ]);
    const categoriesById = new Map(categories.map(({ skills: _s, ...c }) => [c.id, c]));
    const skillsById = new Map<
      string,
      Awaited<ReturnType<typeof prisma.serviceSkill.findMany>>[number] & {
        category?: Awaited<ReturnType<typeof prisma.serviceCategory.findMany>>[number];
      }
    >();
    for (const cat of categories) {
      const catClean = categoriesById.get(cat.id);
      for (const s of cat.skills) {
        skillsById.set(s.id, { ...s, category: catClean });
      }
    }
    const servicesById = new Map(services.map((s) => [s.id, s]));
    return { categoriesById, skillsById, servicesById };
  });
}

export function invalidateCatalogMapsCache() {
  lookupCache.clear();
}
