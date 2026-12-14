const SERVICE_SLUG_IMAGES = {
  'ac-repair': '/ac-repair-uploaded.png',
  'electrician-visit': '/electrician-visit-uploaded.png',
  'electrical-safety-audit': '/electrician-visit-uploaded.png',
  'plumbing-fix': '/plumbing-fix-uploaded.png',
  'carpenter-visit': '/carpenter-visit-uploaded.png',
  'painter-pro': '/painter-pro-uploaded.png',
  'geyser-repair': '/geyser-repair-uploaded.png',
  'locksmith-pro': '/locksmith-pro-uploaded.png',
  'appliance-install': '/appliance-install-uploaded.png',
  'chimney-service': '/chimney-service-uploaded.png',
  'water-purifier': '/water-purifier-uploaded.png',

  'car-wash': '/car-wash-uploaded.png',
  'bike-repair': '/bike-repair-uploaded.jpg',
  'battery-jumpstart': '/battery-jumpstart-uploaded.jpg',
  'dent-paint': '/dent-paint-uploaded.jpg',
  'car-detailing': '/car-detailing-uploaded.jpg',
  'bike-puncture': '/bike-puncture-uploaded.jpg',
  'windshield-repair': '/windshield-repair-uploaded.jpg',
  'engine-coolant': '/engine-coolant-uploaded.jpg',

  'deep-clean': '/bathroom-clean-uploaded.jpg',
  'sofa-cleaning': '/sofa-cleaning-uploaded.jpg',
  'pest-control': '/pest-control-uploaded.jpg',
  'water-tank-clean': '/water-tank-clean-uploaded.jpg',
  'bathroom-deep-clean': '/bathroom-clean-uploaded.jpg',
  'kitchen-deep-clean': '/kitchen-clean-uploaded.jpg',
  'fridge-cleaning': '/fridge-clean-uploaded.jpg',

  'birthday-decor': 'https://images.unsplash.com/photo-1530103862676-de8c9debad1d?auto=format&fit=crop&w=400&q=75',
  'catering-service': '/cook-for-day-uploaded.jpg',
  'dj-setup': 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?auto=format&fit=crop&w=400&q=75',
  'photographer-pro': 'https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=400&q=75',
  'stage-lighting': 'https://images.unsplash.com/photo-1492684223066-81342ee5ff30?auto=format&fit=crop&w=400&q=75',
  'anchor-emcee': 'https://images.unsplash.com/photo-1511578314322-379afb476865?auto=format&fit=crop&w=400&q=75',

  'wifi-setup': '/wifi-setup-uploaded.jpg',
  'cctv-setup': '/smart-doorbell-uploaded.jpg',
  'smart-doorbell': '/smart-doorbell-uploaded.jpg',
  'smart-tv-setup': '/smart-tv-setup-uploaded.jpg',
  'pc-tuneup': '/pc-tuneup-uploaded.jpg',
  'printer-install': '/printer-install-uploaded.jpg',
  'home-theater-sync': '/home-theater-sync-uploaded.jpg',

  'elder-care': '/elder-care-uploaded.jpg',
  'beauty-home': '/beauty-home-uploaded.jpg',
  'makeup-artist': '/makeup-artist-uploaded.jpg',
  'yoga-instructor': '/yoga-instructor-uploaded.jpg',
  'cook-for-day': '/cook-for-day-uploaded.jpg',

  'driver-demand': '/driver-demand-uploaded.jpg',
  'packers-helper': '/packers-helper-uploaded.jpg',
  'errand-boy': '/errand-boy-uploaded.jpg',
  'laundry-pickup': '/ironing-help-uploaded.jpg',
  'ironing-help': '/ironing-help-uploaded.jpg',

  'home-tuition': '/home-tuition-uploaded.jpg',
  'seniors-computer': '/seniors-computer-uploaded.jpg',
  'spoken-english': '/home-tuition-uploaded.jpg',
  'coding-tutor': '/coding-tutor-uploaded.jpg',
  'resume-writing': '/resume-writing-uploaded.jpg',

  'doctor-visit': 'https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?auto=format&fit=crop&w=400&q=75',
  'physiotherapy': '/yoga-instructor-uploaded.jpg',
  'lab-diagnostics': 'https://images.unsplash.com/photo-1579154204601-01588f351e67?auto=format&fit=crop&w=400&q=75',
  'nurse-home-care': '/elder-care-uploaded.jpg',
  'mental-wellbeing': '/yoga-instructor-uploaded.jpg',
  'fitness-trainer': '/yoga-instructor-uploaded.jpg',

  'pet-grooming': 'https://images.unsplash.com/photo-1516734212186-a967f81ad0d7?auto=format&fit=crop&w=400&q=75',
  'vet-visit': 'https://images.unsplash.com/photo-1628009368231-7bb7cfcb0def?auto=format&fit=crop&w=400&q=75',
  'pet-walking': 'https://images.unsplash.com/photo-1541599540903-216a46ca1dc0?auto=format&fit=crop&w=400&q=75',
  'pet-sitting': 'https://images.unsplash.com/photo-1450778869180-41d0601e046e?auto=format&fit=crop&w=400&q=75',
  'aquarium-cleaning': 'https://images.unsplash.com/photo-1522069169874-c58ec4b76be5?auto=format&fit=crop&w=400&q=75',

  'home-chef': '/cook-for-day-uploaded.jpg',
  'tiffin-subscription': '/cook-for-day-uploaded.jpg',
  'custom-cake': 'https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&w=400&q=75',
  'banquet-catering': '/cook-for-day-uploaded.jpg',
  'dietician-plan': 'https://images.unsplash.com/photo-1490645935967-10de6ba17061?auto=format&fit=crop&w=400&q=75',

  'babysitting': '/elder-care-uploaded.jpg',
  'newborn-nanny': '/elder-care-uploaded.jpg',
  'special-needs-care': '/elder-care-uploaded.jpg',
  'seniors-activity-companion': '/elder-care-uploaded.jpg',

  'plant-care': '/plant-care-uploaded.jpg',
  'lawn-mowing': '/lawn-mowing-uploaded.jpg',
  'welding-gate-fix': '/welding-gate-fix-uploaded.jpg',
  'drip-irrigation': '/drip-irrigation-uploaded.jpg',
  'garden-design': '/garden-design-uploaded.jpg',
  'outdoor-lighting': '/outdoor-lighting-uploaded.jpg',
};

// Pool of varied service photos so remaining services in any category still get distinct visuals
const FALLBACK_POOL = [
  '/ac-repair-uploaded.png',
  '/sofa-cleaning-uploaded.jpg',
  '/carpenter-visit-uploaded.png',
  '/garden-design-uploaded.jpg',
  '/wifi-setup-uploaded.jpg',
  '/cook-for-day-uploaded.jpg',
  '/car-wash-uploaded.png',
  '/driver-demand-uploaded.jpg',
];

function hashSlug(slug) {
  let h = 0;
  for (let i = 0; i < slug.length; i++) {
    h = (h * 31 + slug.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function getServiceImage(svc, fallbackCategoryImg) {
  if (svc?.imageUrl) return svc.imageUrl;
  const slug = svc?.slug || svc?.id || '';
  if (slug && SERVICE_SLUG_IMAGES[slug]) {
    return SERVICE_SLUG_IMAGES[slug];
  }
  if (slug) {
    return FALLBACK_POOL[hashSlug(slug) % FALLBACK_POOL.length];
  }
  return fallbackCategoryImg || FALLBACK_POOL[0];
}

export const B2B_CATEGORY_IMAGES = {
  cleaning: 'https://images.unsplash.com/photo-1581578731548-c64695cc6952?auto=format&fit=crop&w=640&q=75',
  pest: 'https://images.unsplash.com/photo-1584820927498-cfe5211fd8bf?auto=format&fit=crop&w=640&q=75',
  maintenance: 'https://images.unsplash.com/photo-1621905252507-b35492cc74b4?auto=format&fit=crop&w=640&q=75',
  ac: 'https://images.unsplash.com/photo-1621905251189-08b45d6a269e?auto=format&fit=crop&w=640&q=75',
  security: 'https://images.unsplash.com/photo-1557597774-9d273605dfa9?auto=format&fit=crop&w=640&q=75',
  garden: 'https://images.unsplash.com/photo-1558904541-efa843a96f01?auto=format&fit=crop&w=640&q=75',
  common: 'https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&w=640&q=75',
  waste: 'https://images.unsplash.com/photo-1600518464441-9154a4dea21b?auto=format&fit=crop&w=640&q=75',
};

export const B2B_SERVICE_IMAGES = {
  c1: 'https://images.unsplash.com/photo-1581578731548-c64695cc6952?auto=format&fit=crop&w=600&q=75',
  c2: 'https://images.unsplash.com/photo-1520340356584-f9917d1eea6f?auto=format&fit=crop&w=600&q=75',
  c3: 'https://images.unsplash.com/photo-1538300342682-cf57afb97285?auto=format&fit=crop&w=600&q=75',
  c4: 'https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&w=600&q=75',
  c5: 'https://images.unsplash.com/photo-1560518883-ce09059eeffa?auto=format&fit=crop&w=600&q=75',
  c6: 'https://images.unsplash.com/photo-1524413840807-0c3cb6fa808d?auto=format&fit=crop&w=600&q=75',

  p1: 'https://images.unsplash.com/photo-1584820927498-cfe5211fd8bf?auto=format&fit=crop&w=600&q=75',
  p2: 'https://images.unsplash.com/photo-1581578731548-c64695cc6952?auto=format&fit=crop&w=600&q=75',
  p3: 'https://images.unsplash.com/photo-1504148455328-c376907d081c?auto=format&fit=crop&w=600&q=75',
  p4: 'https://images.unsplash.com/photo-1416879595882-3373a0480b5b?auto=format&fit=crop&w=600&q=75',
  p5: 'https://images.unsplash.com/photo-1584820927498-cfe5211fd8bf?auto=format&fit=crop&w=600&q=75',

  m1: 'https://images.unsplash.com/photo-1584622650111-993a426fbf0a?auto=format&fit=crop&w=600&q=75',
  m2: 'https://images.unsplash.com/photo-1621905252507-b35492cc74b4?auto=format&fit=crop&w=600&q=75',
  m3: 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=600&q=75',
  m4: 'https://images.unsplash.com/photo-1585704032915-c3400ca199e7?auto=format&fit=crop&w=600&q=75',
  m5: 'https://images.unsplash.com/photo-1581092921461-eab62e97a780?auto=format&fit=crop&w=600&q=75',

  a1: 'https://images.unsplash.com/photo-1621905251189-08b45d6a269e?auto=format&fit=crop&w=600&q=75',
  a2: 'https://images.unsplash.com/photo-1626806787461-102c1bfaaea1?auto=format&fit=crop&w=600&q=75',
  a3: 'https://images.unsplash.com/photo-1556910103-1c02745aae4d?auto=format&fit=crop&w=600&q=75',
  a4: 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=600&q=75',

  s1: 'https://images.unsplash.com/photo-1557597774-9d273605dfa9?auto=format&fit=crop&w=600&q=75',
  s2: 'https://images.unsplash.com/photo-1558002038-1055907df827?auto=format&fit=crop&w=600&q=75',
  s3: 'https://images.unsplash.com/photo-1544197150-b99a580bb7a8?auto=format&fit=crop&w=600&q=75',
  s4: 'https://images.unsplash.com/photo-1560518883-ce09059eeffa?auto=format&fit=crop&w=600&q=75',

  g1: 'https://images.unsplash.com/photo-1558904541-efa843a96f01?auto=format&fit=crop&w=600&q=75',
  g2: 'https://images.unsplash.com/photo-1585320806297-9794b3e4eeae?auto=format&fit=crop&w=600&q=75',
  g3: 'https://images.unsplash.com/photo-1466692476868-aef1dfb1e735?auto=format&fit=crop&w=600&q=75',
  g4: 'https://images.unsplash.com/photo-1416879595882-3373a0480b5b?auto=format&fit=crop&w=600&q=75',

  ca1: 'https://images.unsplash.com/photo-1538300342682-cf57afb97285?auto=format&fit=crop&w=600&q=75',
  ca2: 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=600&q=75',
  ca3: 'https://images.unsplash.com/photo-1585320806297-9794b3e4eeae?auto=format&fit=crop&w=600&q=75',
  ca4: 'https://images.unsplash.com/photo-1466692476868-aef1dfb1e735?auto=format&fit=crop&w=600&q=75',

  w1: 'https://images.unsplash.com/photo-1581578731548-c64695cc6952?auto=format&fit=crop&w=600&q=75',
  w2: 'https://images.unsplash.com/photo-1416879595882-3373a0480b5b?auto=format&fit=crop&w=600&q=75',
  w3: 'https://images.unsplash.com/photo-1600518464441-9154a4dea21b?auto=format&fit=crop&w=600&q=75',
};

export const B2B_IMAGE_FALLBACK = FALLBACK_POOL[0];

export function getB2BCategoryImage(categoryId) {
  return B2B_CATEGORY_IMAGES[categoryId] || FALLBACK_POOL[0];
}

export function getB2BServiceImage(idOrObj, categoryId) {
  if (idOrObj && typeof idOrObj === 'object') {
    if (idOrObj.imageUrl) return idOrObj.imageUrl;
    const sid = idOrObj.id || idOrObj.serviceId || '';
    if (sid && B2B_SERVICE_IMAGES[sid]) return B2B_SERVICE_IMAGES[sid];
    const cat = idOrObj.categoryId || categoryId;
    if (cat && B2B_CATEGORY_IMAGES[cat]) return B2B_CATEGORY_IMAGES[cat];
    return FALLBACK_POOL[hashSlug(sid || idOrObj.name || 'b2b') % FALLBACK_POOL.length];
  }
  const key = String(idOrObj || '');
  if (key && B2B_SERVICE_IMAGES[key]) return B2B_SERVICE_IMAGES[key];
  if (categoryId && B2B_CATEGORY_IMAGES[categoryId]) return B2B_CATEGORY_IMAGES[categoryId];
  return key ? FALLBACK_POOL[hashSlug(key) % FALLBACK_POOL.length] : FALLBACK_POOL[0];
}
