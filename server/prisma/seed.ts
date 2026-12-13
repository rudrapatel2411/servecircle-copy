import 'dotenv/config';
import { PrismaClient, AccountStatus, UserRole, ApplicationStatus, WorkerLevel, ApprovalDecision, AssessmentOutcome, SkillApprovalStatus, SubscriptionStatus, SubscriptionTier } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { seedBookingAndSubscriptionSystem } from './seedCatalogData.js';
import { seedRookieTrainingSystem } from './seedTrainingData.js';

const prisma = new PrismaClient();

const CANONICAL_CATEGORIES = [
  {
    slug: 'home-repairs',
    name: 'Home Repairs',
    description: 'Plumbing, electrical, AC repair, carpentry & painting',
    rubric: ['Tool Handling & Readiness', 'Electrical/Water Safety', 'Diagnostic Accuracy', 'Finish & Cleanup'],
    skills: ['Plumber', 'Electrician', 'AC Technician', 'Carpenter', 'Painter', 'Mason / Construction'],
  },
  {
    slug: 'vehicle-services',
    name: 'Vehicle Services',
    description: 'Car/bike mechanic, doorstep wash, puncture & detailing',
    rubric: ['Vehicle Safety & Jacking', 'Diagnostic Skill', 'Equipment Care', 'Surface Protection'],
    skills: ['Car Mechanic', 'Bike Mechanic', 'Car Washing & Detailing', 'Tyre Puncture & Alignment', 'Auto Electrician'],
  },
  {
    slug: 'cleaning-hygiene',
    name: 'Cleaning & Hygiene',
    description: 'Deep home cleaning, sofa/carpet wash & pest control',
    rubric: ['Chemical Dilution & PPE', 'Surface-Safe Technique', 'Sanitization Thoroughness', 'Odor & Residue Check'],
    skills: ['Home Deep Cleaning', 'Sofa & Carpet Cleaning', 'Pest Control Specialist', 'Water Tank Cleaning', 'Kitchen & Bathroom Cleaning'],
  },
  {
    slug: 'home-it-smart-devices',
    name: 'Home IT & Smart Devices',
    description: 'CCTV setup, WiFi router, PC repair & smart TV',
    rubric: ['ESD & Hardware Safety', 'Network/Device Configuration', 'Cable Management', 'Client Walkthrough'],
    skills: ['CCTV Installation', 'WiFi & Router Setup', 'Laptop / PC Repair', 'Smart TV & Home Automation', 'Printer & Network Support'],
  },
  {
    slug: 'care-family',
    name: 'Care & Family',
    description: 'Patient attendant, senior companion & post-surgery care',
    rubric: ['Hygiene & Infection Control', 'Vitals & Mobility Handling', 'Empathy & Communication', 'Emergency Protocol'],
    skills: ['Patient Caretaker', 'Senior Citizen Companion', 'Post-Operative Nursing', 'Special Needs Attendant'],
  },
  {
    slug: 'utility-daily-help',
    name: 'Utility & Daily Help',
    description: 'House maid, clothes laundry, ironing & daily help',
    rubric: ['Hygiene & Punctuality', 'Fabric & Surface Care', 'Task Organization', 'Customer Etiquette'],
    skills: ['Full-Time House Maid', 'Clothes Laundry & Ironing', 'Grocery & Daily Errands', 'Cook Assistant'],
  },
  {
    slug: 'learning-support',
    name: 'Learning & Support',
    description: 'Private home tutor, language trainer & yoga coach',
    rubric: ['Subject Mastery', 'Pedagogy & Clarity', 'Posture/Safety Guidance', 'Session Structuring'],
    skills: ['Private Home Tutor', 'English / Language Coach', 'Music & Guitar Teacher', 'Personal Yoga & Fitness Coach'],
  },
  {
    slug: 'property-society',
    name: 'Property & Society',
    description: 'Security guard, pump operator, gate & maintenance',
    rubric: ['Access Control & Vigilance', 'Equipment Operation', 'Incident Logging', 'Emergency Response'],
    skills: ['Society Security Guard', 'Facility Supervisor', 'Water Pump Operator', 'Gate & Intercom Tech', 'Boundary Painter'],
  },
  {
    slug: 'seasonal-festive',
    name: 'Seasonal & Festive',
    description: 'Festive light cascade, Diwali cleaning & waterproofing',
    rubric: ['Height & Electrical Safety', 'Weatherproofing Quality', 'Aesthetic Execution', 'Site Cleanup'],
    skills: ['Festive Light Cascading Tech', 'Pre-Diwali Deep Cleaner', 'Holi & Party Cleanup', 'Monsoon Roof Waterproofing'],
  },
  {
    slug: 'furniture-decor',
    name: 'Furniture & Decor',
    description: 'Furniture assembly, modular wardrobe & wallpaper',
    rubric: ['Measurement & Alignment', 'Hardware & Joinery', 'Wall/Floor Protection', 'Visual Finish'],
    skills: ['Custom Furniture Carpenter', 'Modular Wardrobe Assembly', 'Upholstery & Cushion Maker', 'Wallpaper & Wall Panel Installer'],
  },
  {
    slug: 'garden-outdoor',
    name: 'Garden & Outdoor',
    description: 'Lawn care, gardener, pruning & balcony green setup',
    rubric: ['Plant & Soil Knowledge', 'Pruning & Tool Safety', 'Irrigation Setup', 'Garden Waste Disposal'],
    skills: ['Professional Gardener', 'Lawn Mower & Trimmer', 'Balcony Planter Designer', 'Organic Pest & Fertilizer Expert'],
  },
  {
    slug: 'packers-movers',
    name: 'Packers & Movers',
    description: 'House shifting, fragile packing & transit truck porter',
    rubric: ['Fragile Cushioning Technique', 'Safe Lifting Ergonomics', 'Inventory Tagging', 'Loading Balance'],
    skills: ['Household Shifting Mover', 'Fragile Packing Specialist', 'Loading & Unloading Porter', 'Transit Truck Driver'],
  },
  {
    slug: 'health-wellness',
    name: 'Health & Wellness',
    description: 'Physiotherapist at home, certified nurse & doctor visit',
    rubric: ['Clinical Sterility & PPE', 'Assessment & Technique', 'Patient Comfort', 'Documentation Accuracy'],
    skills: ['Home Physiotherapist', 'Certified Home Nurse', 'Blood Sample Collector', 'Elderly Healthcare Assistant'],
  },
  {
    slug: 'kids-elderly-care',
    name: 'Kids & Elderly Care',
    description: 'Certified babysitter, nanny & bedside elderly care',
    rubric: ['Child/Elder Safety Awareness', 'First Aid Readiness', 'Patience & Engagement', 'Feeding & Hygiene'],
    skills: ['Certified Nanny / Babysitter', 'Infant Caregiver', 'Elderly Bedside Assistant', 'Child Homework Support'],
  },
  {
    slug: 'pet-services',
    name: 'Pet Services',
    description: 'Dog walker, pet groomer, vet home check & boarding',
    rubric: ['Animal Handling & Calmness', 'Sanitation & Tool Sterility', 'Leash/Restraint Safety', 'Coat & Skin Check'],
    skills: ['Professional Pet Groomer', 'Certified Dog Walker', 'Vet Assistant at Home', 'Pet Boarding & Sitting Caretaker'],
  },
  {
    slug: 'food-kitchen',
    name: 'Food Kitchen',
    description: 'Gourmet home chef, daily family cook & cake baker',
    rubric: ['Food Hygiene & FSSAI Basics', 'Knife & Heat Safety', 'Taste & Presentation', 'Kitchen Reset'],
    skills: ['Gourmet Home Chef', 'North/South Indian Family Cook', 'Mughlai & Biryani Master', 'Custom Cake Baker & Decorator'],
  },
  {
    slug: 'travel-commute',
    name: 'Travel & Commute',
    description: 'Outstation chauffeur, daily driver & airport commute',
    rubric: ['Defensive Driving & Signals', 'Pre-Trip Vehicle Check', 'Route & Navigation', 'Passenger Courtesy'],
    skills: ['Verified Outstation Chauffeur', 'Daily City Car Driver', 'Airport Commute Driver', 'Luxury Car Chauffeur'],
  },
  {
    slug: 'society-management',
    name: 'Society Management',
    description: 'Biometric guard roster, society maintenance & lift tech',
    rubric: ['System & Roster Discipline', 'Electrical/Lift Safety', 'Resident Coordination', 'Audit Reporting'],
    skills: ['Biometric Guard Supervisor', 'Society Electrician & Plumber', 'Lift Maintenance Tech', 'RWA Desk Coordinator'],
  },
  {
    slug: 'events-hub',
    name: 'Events Hub',
    description: 'Theme balloon decor, sound & DJ setup, event photo',
    rubric: ['Setup & Rigging Safety', 'Creative Composition / Sound Check', 'Time Management', 'Venue Care'],
    skills: ['Theme Balloon & Floral Decorator', 'Sound & DJ Setup Specialist', 'Candid Event Photographer', 'Party Event Coordinator'],
  },
];

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

async function main() {
  console.log('Seeding ServeCircle catalog, centres, and core accounts...');

  // 1. Seed 19 canonical categories & skills
  for (let i = 0; i < CANONICAL_CATEGORIES.length; i++) {
    const cat = CANONICAL_CATEGORIES[i];
    const savedCat = await prisma.serviceCategory.upsert({
      where: { slug: cat.slug },
      update: {
        name: cat.name,
        description: cat.description,
        sortOrder: i + 1,
        isActive: true,
      },
      create: {
        slug: cat.slug,
        name: cat.name,
        description: cat.description,
        sortOrder: i + 1,
        isActive: true,
      },
    });

    for (const skillName of cat.skills) {
      const skillSlug = `${cat.slug}--${slugify(skillName)}`;
      await prisma.serviceSkill.upsert({
        where: { slug: skillSlug },
        update: {
          categoryId: savedCat.id,
          name: skillName,
          assessmentRubricSchema: {
            criteria: cat.rubric.map((label) => ({
              key: slugify(label),
              label,
              maxScore: 10,
            })),
          },
          isActive: true,
        },
        create: {
          categoryId: savedCat.id,
          slug: skillSlug,
          name: skillName,
          description: `${skillName} under ${cat.name}`,
          requiresPracticalTest: true,
          assessmentRubricSchema: {
            criteria: cat.rubric.map((label) => ({
              key: slugify(label),
              label,
              maxScore: 10,
            })),
          },
          isActive: true,
        },
      });
    }
  }

  // 2. Seed Assessment Centres
  const centres = [
    { name: 'ServeCircle Ahmedabad Hub', city: 'Ahmedabad', address: '104 Titanium City Centre, Prahlad Nagar, Ahmedabad' },
    { name: 'ServeCircle Surat Hub', city: 'Surat', address: '208 International Business Centre, Piplod, Surat' },
    { name: 'ServeCircle Vadodara Hub', city: 'Vadodara', address: '302 Windsor Plaza, Alkapuri, Vadodara' },
    { name: 'ServeCircle Mumbai Hub', city: 'Mumbai', address: '412 Lotus Corporate Park, Goregaon East, Mumbai' },
  ];

  for (const centre of centres) {
    await prisma.assessmentCentre.upsert({
      where: { name_city: { name: centre.name, city: centre.city } },
      update: { address: centre.address, isActive: true },
      create: centre,
    });
  }

  // 3. Seed Admin, Assessor, Customer, B2B accounts
  const adminHash = await bcrypt.hash('Admin@123', 10);
  const userHash = await bcrypt.hash('Customer@123', 10);
  const b2bHash = await bcrypt.hash('B2b@123', 10);
  const workerHash = await bcrypt.hash('Worker@123', 10);

  const admin = await prisma.user.upsert({
    where: { email: 'admin@servecircle.in' },
    update: {},
    create: {
      fullName: 'Platform Administrator',
      email: 'admin@servecircle.in',
      phone: '9999900001',
      passwordHash: adminHash,
      role: UserRole.ADMIN,
      city: 'Ahmedabad',
    },
  });

  await prisma.user.upsert({
    where: { email: 'assessor@servecircle.in' },
    update: {},
    create: {
      fullName: 'Lead Practical Assessor',
      email: 'assessor@servecircle.in',
      phone: '9999900002',
      passwordHash: adminHash,
      role: UserRole.ADMIN,
      city: 'Ahmedabad',
    },
  });

  await prisma.user.upsert({
    where: { email: 'customer@servecircle.in' },
    update: {},
    create: {
      fullName: 'Aarav Mehta',
      email: 'customer@servecircle.in',
      phone: '9999900003',
      passwordHash: userHash,
      role: UserRole.CUSTOMER,
      city: 'Ahmedabad',
    },
  });

  await prisma.user.upsert({
    where: { email: 'b2b@servecircle.in' },
    update: {},
    create: {
      fullName: 'Greenfield Society RWA',
      email: 'b2b@servecircle.in',
      phone: '9999900004',
      passwordHash: b2bHash,
      role: UserRole.B2B,
      city: 'Ahmedabad',
    },
  });

  // 4. Seed two sample workers (1 unapproved applicant, 1 approved Senior)
  const plumberSkill = await prisma.serviceSkill.findFirst({ where: { name: 'Plumber' } });
  const electricianSkill = await prisma.serviceSkill.findFirst({ where: { name: 'Electrician' } });

  const karanUser = await prisma.user.upsert({
    where: { email: 'karan.worker@servecircle.in' },
    update: {},
    create: {
      fullName: 'Karan Patel',
      email: 'karan.worker@servecircle.in',
      phone: '9876500010',
      passwordHash: workerHash,
      role: UserRole.WORKER,
      city: 'Ahmedabad',
      address: 'Satellite Road, Ahmedabad',
    },
  });

  const karanProfile = await prisma.workerProfile.upsert({
    where: { userId: karanUser.id },
    update: {},
    create: {
      userId: karanUser.id,
      workerCode: 'SC-W-1001',
      city: 'Ahmedabad',
      address: 'Satellite Road, Ahmedabad',
      bio: 'Aspiring home repair technician',
      experienceBand: 'fresher',
      yearsOfExperience: 0,
      profileCompleted: true,
      isApprovedWorker: false,
      qrToken: 'SCQR-1001-KARAN',
      qrActive: false,
    },
  });

  if (plumberSkill) {
    await prisma.workerSkillApplication.upsert({
      where: { workerProfileId_skillId: { workerProfileId: karanProfile.id, skillId: plumberSkill.id } },
      update: {},
      create: {
        applicationCode: 'APP-2026-1001',
        workerProfileId: karanProfile.id,
        skillId: plumberSkill.id,
        experienceYears: 0,
        experienceNotes: 'Completed basic ITI plumbing workshop',
        status: ApplicationStatus.SUBMITTED,
      },
    });
  }

  const rameshUser = await prisma.user.upsert({
    where: { email: 'ramesh.worker@servecircle.in' },
    update: {},
    create: {
      fullName: 'Ramesh Kumar',
      email: 'ramesh.worker@servecircle.in',
      phone: '9876500011',
      passwordHash: workerHash,
      role: UserRole.WORKER,
      city: 'Ahmedabad',
      address: 'Navrangpura, Ahmedabad',
    },
  });

  const rameshProfile = await prisma.workerProfile.upsert({
    where: { userId: rameshUser.id },
    update: {},
    create: {
      userId: rameshUser.id,
      workerCode: 'SC-W-1002',
      city: 'Ahmedabad',
      address: 'Navrangpura, Ahmedabad',
      bio: '6+ years certified electrician',
      experienceBand: '5_plus',
      yearsOfExperience: 6,
      profileCompleted: true,
      isApprovedWorker: true,
      qrToken: 'SCQR-1002-RAMESH',
      qrActive: true,
    },
  });

  if (electricianSkill) {
    const rameshApp = await prisma.workerSkillApplication.upsert({
      where: { workerProfileId_skillId: { workerProfileId: rameshProfile.id, skillId: electricianSkill.id } },
      update: {},
      create: {
        applicationCode: 'APP-2026-1002',
        workerProfileId: rameshProfile.id,
        skillId: electricianSkill.id,
        experienceYears: 6,
        experienceNotes: 'Licensed wireman & residential panel specialist',
        status: ApplicationStatus.APPROVED,
        reviewedById: admin.id,
        reviewedAt: new Date(),
      },
    });

    const existingResult = await prisma.assessmentResult.findFirst({
      where: { applicationId: rameshApp.id },
    });

    if (!existingResult) {
      const result = await prisma.assessmentResult.create({
        data: {
          applicationId: rameshApp.id,
          workerProfileId: rameshProfile.id,
          skillId: electricianSkill.id,
          assessorId: admin.id,
          practicalObservations: 'Demonstrated safe MCB isolation, earthing check, and fault tracing.',
          safetyScore: 95,
          qualityScore: 92,
          technicalScore: 94,
          outcome: AssessmentOutcome.PASS,
          assignedLevel: WorkerLevel.SENIOR,
          approvalDecision: ApprovalDecision.APPROVED,
          attemptNumber: 1,
        },
      });

      await prisma.workerApprovedSkill.upsert({
        where: { workerProfileId_skillId: { workerProfileId: rameshProfile.id, skillId: electricianSkill.id } },
        update: {},
        create: {
          workerProfileId: rameshProfile.id,
          skillId: electricianSkill.id,
          applicationId: rameshApp.id,
          currentLevel: WorkerLevel.SENIOR,
          approvalStatus: SkillApprovalStatus.ACTIVE,
          supervisedJobsRequired: 0,
          supervisedJobsCompleted: 0,
          trainingCompleted: true,
          approvedById: admin.id,
        },
      });

      await prisma.workerLevelHistory.create({
        data: {
          workerProfileId: rameshProfile.id,
          skillId: electricianSkill.id,
          previousLevel: null,
          newLevel: WorkerLevel.SENIOR,
          reason: 'Initial practical assessment passed with Senior competence',
          changedById: admin.id,
          assessmentResultId: result.id,
        },
      });
    }
  }

  // Ensure Ramesh has Ahmedabad coordinates for location-based matching demos
  await prisma.workerProfile.update({
    where: { id: rameshProfile.id },
    data: {
      latitude: rameshProfile.latitude ?? 23.0365,
      longitude: rameshProfile.longitude ?? 72.5611,
      locationUpdatedAt: rameshProfile.locationUpdatedAt ?? new Date(),
    },
  });

  // 5. Seed Booking Catalog, Subscription Plans, Plan Entitlements & PlatformConfig
  const { serviceCount, plans } = await seedBookingAndSubscriptionSystem(prisma);
  console.log(`Seeded ${serviceCount} service catalog items and 4 subscription plans.`);

  // 6. Ensure seeded customer has an active FREE subscription & seed an ULTRA demo customer
  const mainCustomer = await prisma.user.findUnique({ where: { email: 'customer@servecircle.in' } });
  if (mainCustomer) {
    const existingActiveSub = await prisma.customerSubscription.findFirst({
      where: { userId: mainCustomer.id, status: SubscriptionStatus.ACTIVE },
    });
    if (!existingActiveSub) {
      const freePlan = plans.get(SubscriptionTier.FREE)!;
      await prisma.customerSubscription.create({
        data: {
          userId: mainCustomer.id,
          planId: freePlan.id,
          status: SubscriptionStatus.ACTIVE,
          expiresAt: new Date(Date.now() + 3650 * 24 * 60 * 60 * 1000),
          isDemo: true,
          switchReason: 'Initial seeded FREE plan',
        },
      });
    }
  }

  const ultraCustomer = await prisma.user.upsert({
    where: { email: 'ultra.customer@servecircle.in' },
    update: {},
    create: {
      fullName: 'Diya Deshmukh (Ultra)',
      email: 'ultra.customer@servecircle.in',
      phone: '9999900005',
      passwordHash: userHash,
      role: UserRole.CUSTOMER,
      city: 'Ahmedabad',
      address: 'Sindhu Bhavan Road, Ahmedabad',
    },
  });
  const ultraActive = await prisma.customerSubscription.findFirst({
    where: { userId: ultraCustomer.id, status: SubscriptionStatus.ACTIVE },
  });
  if (!ultraActive) {
    const ultraPlan = plans.get(SubscriptionTier.ULTRA)!;
    await prisma.customerSubscription.create({
      data: {
        userId: ultraCustomer.id,
        planId: ultraPlan.id,
        status: SubscriptionStatus.ACTIVE,
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        isDemo: true,
        switchReason: 'Seeded ULTRA demo subscription',
      },
    });
  }

  // 7. Seed an approved Senior AC Technician + Plumber worker (Suresh) and a Junior Electrician (Vijay)
  const acSkill = await prisma.serviceSkill.findFirst({ where: { slug: 'home-repairs--ac-technician' } });
  const sureshUser = await prisma.user.upsert({
    where: { email: 'suresh.worker@servecircle.in' },
    update: {},
    create: {
      fullName: 'Suresh Solanki',
      email: 'suresh.worker@servecircle.in',
      phone: '9876500012',
      passwordHash: workerHash,
      role: UserRole.WORKER,
      city: 'Ahmedabad',
      address: 'Prahlad Nagar, Ahmedabad',
    },
  });
  const sureshProfile = await prisma.workerProfile.upsert({
    where: { userId: sureshUser.id },
    update: {},
    create: {
      userId: sureshUser.id,
      workerCode: 'SC-W-1003',
      city: 'Ahmedabad',
      address: 'Prahlad Nagar, Ahmedabad',
      bio: 'Senior AC & Plumbing specialist',
      experienceBand: '5_plus',
      yearsOfExperience: 7,
      profileCompleted: true,
      isApprovedWorker: true,
      latitude: 23.0125,
      longitude: 72.5078,
      locationUpdatedAt: new Date(),
      qrToken: 'SCQR-1003-SURESH',
      qrActive: true,
    },
  });
  for (const sk of [acSkill, plumberSkill].filter(Boolean)) {
    if (!sk) continue;
    const app = await prisma.workerSkillApplication.upsert({
      where: { workerProfileId_skillId: { workerProfileId: sureshProfile.id, skillId: sk.id } },
      update: {},
      create: {
        applicationCode: `APP-2026-1003-${sk.name.slice(0, 3).toUpperCase()}`,
        workerProfileId: sureshProfile.id,
        skillId: sk.id,
        experienceYears: 7,
        experienceNotes: 'Verified senior field technician',
        status: ApplicationStatus.APPROVED,
        reviewedById: admin.id,
        reviewedAt: new Date(),
      },
    });
    await prisma.workerApprovedSkill.upsert({
      where: { workerProfileId_skillId: { workerProfileId: sureshProfile.id, skillId: sk.id } },
      update: {},
      create: {
        workerProfileId: sureshProfile.id,
        skillId: sk.id,
        applicationId: app.id,
        currentLevel: WorkerLevel.SENIOR,
        approvalStatus: SkillApprovalStatus.ACTIVE,
        supervisedJobsRequired: 0,
        supervisedJobsCompleted: 0,
        trainingCompleted: true,
        approvedById: admin.id,
      },
    });
  }

  // Junior Electrician (Vijay) — requires supervised jobs alongside a Senior before independent access
  const vijayUser = await prisma.user.upsert({
    where: { email: 'vijay.worker@servecircle.in' },
    update: {},
    create: {
      fullName: 'Vijay Chauhan',
      email: 'vijay.worker@servecircle.in',
      phone: '9876500013',
      passwordHash: workerHash,
      role: UserRole.WORKER,
      city: 'Ahmedabad',
      address: 'Vastrapur, Ahmedabad',
    },
  });
  const vijayProfile = await prisma.workerProfile.upsert({
    where: { userId: vijayUser.id },
    update: {},
    create: {
      userId: vijayUser.id,
      workerCode: 'SC-W-1004',
      city: 'Ahmedabad',
      address: 'Vastrapur, Ahmedabad',
      bio: 'Junior electrician completing supervised field jobs',
      experienceBand: '1_2_years',
      yearsOfExperience: 2,
      profileCompleted: true,
      isApprovedWorker: true,
      latitude: 23.0396,
      longitude: 72.5290,
      locationUpdatedAt: new Date(),
      qrToken: 'SCQR-1004-VIJAY',
      qrActive: true,
    },
  });
  if (electricianSkill) {
    const vijayApp = await prisma.workerSkillApplication.upsert({
      where: { workerProfileId_skillId: { workerProfileId: vijayProfile.id, skillId: electricianSkill.id } },
      update: {},
      create: {
        applicationCode: 'APP-2026-1004-ELE',
        workerProfileId: vijayProfile.id,
        skillId: electricianSkill.id,
        experienceYears: 2,
        experienceNotes: 'ITI wireman apprentice',
        status: ApplicationStatus.APPROVED,
        reviewedById: admin.id,
        reviewedAt: new Date(),
      },
    });
    await prisma.workerApprovedSkill.upsert({
      where: { workerProfileId_skillId: { workerProfileId: vijayProfile.id, skillId: electricianSkill.id } },
      update: { supervisedJobsRequired: 20 },
      create: {
        workerProfileId: vijayProfile.id,
        skillId: electricianSkill.id,
        applicationId: vijayApp.id,
        currentLevel: WorkerLevel.JUNIOR,
        approvalStatus: SkillApprovalStatus.ACTIVE,
        supervisedJobsRequired: 20,
        supervisedJobsCompleted: 1,
        trainingCompleted: true,
        approvedById: admin.id,
      },
    });
    await prisma.workerApprovedSkill.updateMany({
      where: { currentLevel: WorkerLevel.JUNIOR, supervisedJobsRequired: { lt: 20 } },
      data: { supervisedJobsRequired: 20 },
    });
  }

  // 8. Seed all 26 portal accounts (Admin, B2B, 5 Customers, 19 Category Workers)
  const portalAdminHash = await bcrypt.hash('Admin@123', 10);
  const portalB2bHash = await bcrypt.hash('B2B@123', 10);
  const portalCustomerHash = await bcrypt.hash('customer123', 10);
  const portalWorkerHash = await bcrypt.hash('worker123', 10);

  await prisma.user.upsert({
    where: { email: 'admin2@gmail.com' },
    update: { fullName: 'Admin System', passwordHash: portalAdminHash, role: UserRole.ADMIN, accountStatus: AccountStatus.ACTIVE },
    create: {
      fullName: 'Admin System',
      email: 'admin2@gmail.com',
      phone: '9876501000',
      passwordHash: portalAdminHash,
      role: UserRole.ADMIN,
      city: 'Ahmedabad',
    },
  });

  await prisma.user.upsert({
    where: { email: 'b2b@gmail.com' },
    update: { fullName: 'Green Valley Manager', passwordHash: portalB2bHash, role: UserRole.B2B, accountStatus: AccountStatus.ACTIVE },
    create: {
      fullName: 'Green Valley Manager',
      email: 'b2b@gmail.com',
      phone: '9876501099',
      passwordHash: portalB2bHash,
      role: UserRole.B2B,
      city: 'Ahmedabad',
      address: 'Green Valley Residency, Ahmedabad',
    },
  });

  // 8b. Seed City / Assessment Centre Managers
  const portalManagerHash = await bcrypt.hash('Manager@123', 10);
  const seededCentres = await prisma.assessmentCentre.findMany({ where: { isActive: true } });
  const managerSeeds = [
    { fullName: 'Vikram Patel', email: 'manager@gmail.com', phone: '9876501100', city: 'Ahmedabad', centreName: 'ServeCircle Ahmedabad Hub' },
    { fullName: 'Kiran Desai', email: 'manager.surat@gmail.com', phone: '9876501101', city: 'Surat', centreName: 'ServeCircle Surat Hub' },
    { fullName: 'Meera Shah', email: 'manager.vadodara@gmail.com', phone: '9876501102', city: 'Vadodara', centreName: 'ServeCircle Vadodara Hub' },
    { fullName: 'Rohan Kulkarni', email: 'manager.mumbai@gmail.com', phone: '9876501103', city: 'Mumbai', centreName: 'ServeCircle Mumbai Hub' },
  ];
  for (const mgr of managerSeeds) {
    const centre = seededCentres.find((c) => c.city === mgr.city && c.name === mgr.centreName) ||
      seededCentres.find((c) => c.city === mgr.city) || null;
    await prisma.user.upsert({
      where: { email: mgr.email },
      update: {
        fullName: mgr.fullName,
        passwordHash: portalManagerHash,
        role: UserRole.MANAGER,
        accountStatus: AccountStatus.ACTIVE,
        city: mgr.city,
        managedCentreId: centre?.id ?? null,
      },
      create: {
        fullName: mgr.fullName,
        email: mgr.email,
        phone: mgr.phone,
        passwordHash: portalManagerHash,
        role: UserRole.MANAGER,
        accountStatus: AccountStatus.ACTIVE,
        city: mgr.city,
        managedCentreId: centre?.id ?? null,
        address: centre?.address || `${mgr.city} City Operations Hub`,
      },
    });
  }

  const portalCustomers = [
    { fullName: 'Rahul Shah', email: 'rahul.shah@gmail.com', phone: '9876501001', balance: 2450, points: 320 },
    { fullName: 'Priya Patel', email: 'priya.patel@gmail.com', phone: '9876501002', balance: 1800, points: 210 },
    { fullName: 'Amit Mehta', email: 'amit.mehta@gmail.com', phone: '9876501003', balance: 3200, points: 450 },
    { fullName: 'Neha Desai', email: 'neha.desai@gmail.com', phone: '9876501004', balance: 950, points: 120 },
    { fullName: 'Krunal Joshi', email: 'krunal.joshi@gmail.com', phone: '9876501005', balance: 4100, points: 620 },
  ];

  const freePlanForPortal = plans.get(SubscriptionTier.FREE);
  for (const cust of portalCustomers) {
    const savedCust = await prisma.user.upsert({
      where: { email: cust.email },
      update: { fullName: cust.fullName, passwordHash: portalCustomerHash, role: UserRole.CUSTOMER, accountStatus: AccountStatus.ACTIVE },
      create: {
        fullName: cust.fullName,
        email: cust.email,
        phone: cust.phone,
        passwordHash: portalCustomerHash,
        role: UserRole.CUSTOMER,
        city: 'Ahmedabad',
        address: 'Satellite, Ahmedabad',
      },
    });
    const existingWallet = await prisma.customerWallet.findUnique({ where: { userId: savedCust.id } });
    if (!existingWallet) {
      await prisma.customerWallet.create({
        data: {
          userId: savedCust.id,
          balance: cust.balance,
          pendingDue: 0,
          servePoints: cust.points,
          transactions: {
            create: {
              type: 'BONUS',
              amount: cust.balance,
              balanceAfter: cust.balance,
              description: 'Initial ServeCircle Demo Wallet Balance',
              method: 'WALLET',
            },
          },
        },
      });
    }
    if (freePlanForPortal) {
      const existingSub = await prisma.customerSubscription.findFirst({
        where: { userId: savedCust.id, status: SubscriptionStatus.ACTIVE },
      });
      if (!existingSub) {
        await prisma.customerSubscription.create({
          data: {
            userId: savedCust.id,
            planId: freePlanForPortal.id,
            status: SubscriptionStatus.ACTIVE,
            expiresAt: new Date(Date.now() + 3650 * 24 * 60 * 60 * 1000),
            isDemo: true,
            switchReason: 'Seeded portal customer FREE plan',
          },
        });
      }
    }
  }

  const portalWorkers = [
    { categorySlug: 'home-repairs', fullName: 'Home Repairs Specialist', email: 'homerepairs.worker@gmail.com', phone: '9876502001', code: 'SC-W-2001' },
    { categorySlug: 'vehicle-services', fullName: 'Vehicle Services Specialist', email: 'vehicleservices.worker@gmail.com', phone: '9876502002', code: 'SC-W-2002' },
    { categorySlug: 'cleaning-hygiene', fullName: 'Cleaning & Hygiene Specialist', email: 'cleaninghygiene.worker@gmail.com', phone: '9876502003', code: 'SC-W-2003' },
    { categorySlug: 'home-it-smart-devices', fullName: 'Home IT Specialist', email: 'homeit.worker@gmail.com', phone: '9876502004', code: 'SC-W-2004' },
    { categorySlug: 'care-family', fullName: 'Care & Family Specialist', email: 'carefamily.worker@gmail.com', phone: '9876502005', code: 'SC-W-2005' },
    { categorySlug: 'utility-daily-help', fullName: 'Utility & Daily Help Specialist', email: 'dailyhelp.worker@gmail.com', phone: '9876502006', code: 'SC-W-2006' },
    { categorySlug: 'learning-support', fullName: 'Learning & Support Specialist', email: 'learningsupport.worker@gmail.com', phone: '9876502007', code: 'SC-W-2007' },
    { categorySlug: 'property-society', fullName: 'Property & Society Specialist', email: 'propertysociety.worker@gmail.com', phone: '9876502008', code: 'SC-W-2008' },
    { categorySlug: 'seasonal-festive', fullName: 'Seasonal & Festive Specialist', email: 'seasonalworker@gmail.com', phone: '9876502009', code: 'SC-W-2009' },
    { categorySlug: 'furniture-decor', fullName: 'Furniture & Decor Specialist', email: 'furnituredecor.worker@gmail.com', phone: '9876502010', code: 'SC-W-2010' },
    { categorySlug: 'garden-outdoor', fullName: 'Garden & Outdoor Specialist', email: 'gardenoutdoor.worker@gmail.com', phone: '9876502011', code: 'SC-W-2011' },
    { categorySlug: 'packers-movers', fullName: 'Packers & Movers Specialist', email: 'packersmovers.worker@gmail.com', phone: '9876502012', code: 'SC-W-2012' },
    { categorySlug: 'health-wellness', fullName: 'Health & Wellness Specialist', email: 'healthwellness.worker@gmail.com', phone: '9876502013', code: 'SC-W-2013' },
    { categorySlug: 'kids-elderly-care', fullName: 'Kids & Elderly Care Specialist', email: 'familycare.worker@gmail.com', phone: '9876502014', code: 'SC-W-2014' },
    { categorySlug: 'pet-services', fullName: 'Pet Services Specialist', email: 'petservices.worker@gmail.com', phone: '9876502015', code: 'SC-W-2015' },
    { categorySlug: 'food-kitchen', fullName: 'Food Kitchen Specialist', email: 'foodkitchen.worker@gmail.com', phone: '9876502016', code: 'SC-W-2016' },
    { categorySlug: 'travel-commute', fullName: 'Travel & Commute Specialist', email: 'travelcommute.worker@gmail.com', phone: '9876502017', code: 'SC-W-2017' },
    { categorySlug: 'society-management', fullName: 'Society Management Specialist', email: 'societymanagement.worker@gmail.com', phone: '9876502018', code: 'SC-W-2018' },
    { categorySlug: 'events-hub', fullName: 'Events Hub Specialist', email: 'eventshub.worker@gmail.com', phone: '9876502019', code: 'SC-W-2019' },
  ];

  for (let i = 0; i < portalWorkers.length; i++) {
    const pw = portalWorkers[i];
    const workerUser = await prisma.user.upsert({
      where: { email: pw.email },
      update: { fullName: pw.fullName, passwordHash: portalWorkerHash, role: UserRole.WORKER, accountStatus: AccountStatus.ACTIVE },
      create: {
        fullName: pw.fullName,
        email: pw.email,
        phone: pw.phone,
        passwordHash: portalWorkerHash,
        role: UserRole.WORKER,
        city: 'Ahmedabad',
        address: 'Navrangpura, Ahmedabad',
      },
    });

    const workerProf = await prisma.workerProfile.upsert({
      where: { userId: workerUser.id },
      update: { isApprovedWorker: true, profileCompleted: true, qrActive: true },
      create: {
        userId: workerUser.id,
        workerCode: pw.code,
        city: 'Ahmedabad',
        address: 'Navrangpura, Ahmedabad',
        bio: `${pw.fullName} — Verified Senior Professional`,
        experienceBand: '5_plus',
        yearsOfExperience: 5,
        profileCompleted: true,
        isApprovedWorker: true,
        latitude: 23.0225 + (i % 5) * 0.004,
        longitude: 72.5714 + (i % 4) * 0.004,
        locationUpdatedAt: new Date(),
        qrToken: `SCQR-${pw.code}`,
        qrActive: true,
      },
    });

    const catWithSkills = await prisma.serviceCategory.findUnique({
      where: { slug: pw.categorySlug },
      include: { skills: true },
    });
    if (catWithSkills) {
      for (let skillIdx = 0; skillIdx < catWithSkills.skills.length; skillIdx++) {
        const sk = catWithSkills.skills[skillIdx];
        const app = await prisma.workerSkillApplication.upsert({
          where: { workerProfileId_skillId: { workerProfileId: workerProf.id, skillId: sk.id } },
          update: { status: ApplicationStatus.APPROVED },
          create: {
            applicationCode: `APP-2026-${pw.code.slice(-4)}-${String(skillIdx + 1).padStart(2, '0')}`,
            workerProfileId: workerProf.id,
            skillId: sk.id,
            experienceYears: 5,
            experienceNotes: `Seeded verified ${catWithSkills.name} specialist`,
            status: ApplicationStatus.APPROVED,
            reviewedById: admin.id,
            reviewedAt: new Date(),
          },
        });
        await prisma.workerApprovedSkill.upsert({
          where: { workerProfileId_skillId: { workerProfileId: workerProf.id, skillId: sk.id } },
          update: { approvalStatus: SkillApprovalStatus.ACTIVE, currentLevel: WorkerLevel.SENIOR, trainingCompleted: true },
          create: {
            workerProfileId: workerProf.id,
            skillId: sk.id,
            applicationId: app.id,
            currentLevel: WorkerLevel.SENIOR,
            approvalStatus: SkillApprovalStatus.ACTIVE,
            supervisedJobsRequired: 0,
            supervisedJobsCompleted: 0,
            trainingCompleted: true,
            approvedById: admin.id,
          },
        });
      }
    }
  }

  // 9. Seed 2 Junior worker accounts per skill across ALL 19 categories (82 skills x 2 = 164 Juniors)
  const homeRepairsJuniors = [
    { skillSlug: 'home-repairs--plumber', fullName: 'Rohan Parmar (Jr. Plumber 1)', email: 'plumber.jr1@gmail.com', phone: '9876503101', code: 'SC-W-2101', area: 'Satellite, Ahmedabad' },
    { skillSlug: 'home-repairs--plumber', fullName: 'Deepak Makwana (Jr. Plumber 2)', email: 'plumber.jr2@gmail.com', phone: '9876503102', code: 'SC-W-2102', area: 'Bopal, Ahmedabad' },
    { skillSlug: 'home-repairs--electrician', fullName: 'Kishan Prajapati (Jr. Electrician 1)', email: 'electrician.jr1@gmail.com', phone: '9876503103', code: 'SC-W-2103', area: 'Vastrapur, Ahmedabad' },
    { skillSlug: 'home-repairs--electrician', fullName: 'Harshil Rathod (Jr. Electrician 2)', email: 'electrician.jr2@gmail.com', phone: '9876503104', code: 'SC-W-2104', area: 'Navrangpura, Ahmedabad' },
    { skillSlug: 'home-repairs--ac-technician', fullName: 'Nikhil Gohil (Jr. AC Tech 1)', email: 'ac.jr1@gmail.com', phone: '9876503105', code: 'SC-W-2105', area: 'Prahlad Nagar, Ahmedabad' },
    { skillSlug: 'home-repairs--ac-technician', fullName: 'Chirag Jadeja (Jr. AC Tech 2)', email: 'ac.jr2@gmail.com', phone: '9876503106', code: 'SC-W-2106', area: 'Thaltej, Ahmedabad' },
    { skillSlug: 'home-repairs--carpenter', fullName: 'Mahesh Panchal (Jr. Carpenter 1)', email: 'carpenter.jr1@gmail.com', phone: '9876503107', code: 'SC-W-2107', area: 'Gota, Ahmedabad' },
    { skillSlug: 'home-repairs--carpenter', fullName: 'Prakash Suthar (Jr. Carpenter 2)', email: 'carpenter.jr2@gmail.com', phone: '9876503108', code: 'SC-W-2108', area: 'Bodakdev, Ahmedabad' },
    { skillSlug: 'home-repairs--painter', fullName: 'Sanjay Vaghela (Jr. Painter 1)', email: 'painter.jr1@gmail.com', phone: '9876503109', code: 'SC-W-2109', area: 'Maninagar, Ahmedabad' },
    { skillSlug: 'home-repairs--painter', fullName: 'Rakesh Baria (Jr. Painter 2)', email: 'painter.jr2@gmail.com', phone: '9876503110', code: 'SC-W-2110', area: 'Chandkheda, Ahmedabad' },
    { skillSlug: 'home-repairs--mason-construction', fullName: 'Bhavesh Solanki (Jr. Mason 1)', email: 'mason.jr1@gmail.com', phone: '9876503111', code: 'SC-W-2111', area: 'Nikol, Ahmedabad' },
    { skillSlug: 'home-repairs--mason-construction', fullName: 'Jignesh Thakor (Jr. Mason 2)', email: 'mason.jr2@gmail.com', phone: '9876503112', code: 'SC-W-2112', area: 'Naroda, Ahmedabad' },
  ];

  const allSkills = await prisma.serviceSkill.findMany({
    include: { category: true },
    orderBy: [{ category: { sortOrder: 'asc' } }, { slug: 'asc' }],
  });
  const skillBySlug = new Map(allSkills.map((s) => [s.slug, s]));

  const firstNames = [
    'Aarav', 'Vivaan', 'Karan', 'Darshan', 'Mehul', 'Yash', 'Parth', 'Hardik', 'Kunal', 'Manav',
    'Sagar', 'Ankit', 'Nilesh', 'Tarun', 'Gaurav', 'Dev', 'Jay', 'Ronak', 'Hiren', 'Pratik',
    'Amit', 'Ravi', 'Sumit', 'Pankaj', 'Neeraj', 'Vikas', 'Tushar', 'Mihir', 'Dharmesh', 'Krunal',
  ];
  const lastNames = [
    'Patel', 'Shah', 'Desai', 'Mehta', 'Trivedi', 'Joshi', 'Chauhan', 'Raval', 'Modi', 'Bhatt',
    'Zala', 'Vyas', 'Pandya', 'Soni', 'Gajjar', 'Mistry', 'Chavda', 'Dabhi', 'Bhatia',
  ];
  const ahmedabadAreas = [
    'Satellite, Ahmedabad', 'Bopal, Ahmedabad', 'Vastrapur, Ahmedabad', 'Navrangpura, Ahmedabad',
    'Prahlad Nagar, Ahmedabad', 'Thaltej, Ahmedabad', 'Gota, Ahmedabad', 'Bodakdev, Ahmedabad',
    'Maninagar, Ahmedabad', 'Chandkheda, Ahmedabad', 'Nikol, Ahmedabad', 'Naroda, Ahmedabad',
  ];

  const usedEmailPrefixes = new Set(homeRepairsJuniors.map((j) => j.email.split('.jr')[0]));
  const otherJuniors: Array<{ skillSlug: string; fullName: string; email: string; phone: string; code: string; area: string }> = [];
  let seqNum = 2113;
  let phoneSeq = 9876503113;

  for (const sk of allSkills) {
    if (sk.category.slug === 'home-repairs') continue;
    const rawPart = (sk.slug.split('--')[1] || sk.slug).replace(/[^a-z0-9]/g, '');
    let prefix = rawPart;
    if (usedEmailPrefixes.has(prefix)) {
      const catTag = sk.category.slug.replace(/[^a-z0-9]/g, '').slice(0, 6);
      prefix = `${catTag}.${rawPart}`;
    }
    usedEmailPrefixes.add(prefix);

    for (const num of [1, 2]) {
      const idx = seqNum - 2113;
      const fn = firstNames[(idx * 7 + num) % firstNames.length];
      const ln = lastNames[(idx * 5 + num * 3) % lastNames.length];
      const area = ahmedabadAreas[idx % ahmedabadAreas.length];
      const code = `SC-W-${seqNum}`;
      const phone = String(phoneSeq);
      otherJuniors.push({
        skillSlug: sk.slug,
        fullName: `${fn} ${ln} (Jr. ${sk.name} ${num})`,
        email: `${prefix}.jr${num}@gmail.com`,
        phone,
        code,
        area,
      });
      seqNum++;
      phoneSeq++;
    }
  }

  const allJuniors = [...homeRepairsJuniors, ...otherJuniors];

  for (let i = 0; i < allJuniors.length; i++) {
    const jw = allJuniors[i];
    const skill = skillBySlug.get(jw.skillSlug);
    const jrUser = await prisma.user.upsert({
      where: { email: jw.email },
      update: { fullName: jw.fullName, passwordHash: portalWorkerHash, role: UserRole.WORKER, accountStatus: AccountStatus.ACTIVE },
      create: {
        fullName: jw.fullName,
        email: jw.email,
        phone: jw.phone,
        passwordHash: portalWorkerHash,
        role: UserRole.WORKER,
        city: 'Ahmedabad',
        address: jw.area,
      },
    });

    const jrProfile = await prisma.workerProfile.upsert({
      where: { userId: jrUser.id },
      update: { isApprovedWorker: true, profileCompleted: true, qrActive: true },
      create: {
        userId: jrUser.id,
        workerCode: jw.code,
        city: 'Ahmedabad',
        address: jw.area,
        bio: `${jw.fullName} — Junior ${skill?.category?.name || ''} Apprentice`,
        experienceBand: '1_2_years',
        yearsOfExperience: 2,
        profileCompleted: true,
        isApprovedWorker: true,
        latitude: 23.012 + (i % 9) * 0.0042,
        longitude: 72.515 + (i % 7) * 0.0052,
        locationUpdatedAt: new Date(),
        qrToken: `SCQR-${jw.code}`,
        qrActive: true,
      },
    });

    if (skill) {
      const jrApp = await prisma.workerSkillApplication.upsert({
        where: { workerProfileId_skillId: { workerProfileId: jrProfile.id, skillId: skill.id } },
        update: { status: ApplicationStatus.APPROVED },
        create: {
          applicationCode: `APP-2026-${jw.code.slice(-4)}`,
          workerProfileId: jrProfile.id,
          skillId: skill.id,
          experienceYears: 2,
          experienceNotes: `Seeded Junior apprentice for ${skill.name}`,
          status: ApplicationStatus.APPROVED,
          reviewedById: admin.id,
          reviewedAt: new Date(),
        },
      });
      await prisma.workerApprovedSkill.upsert({
        where: { workerProfileId_skillId: { workerProfileId: jrProfile.id, skillId: skill.id } },
        update: {
          approvalStatus: SkillApprovalStatus.ACTIVE,
          currentLevel: WorkerLevel.JUNIOR,
          supervisedJobsRequired: 20,
          trainingCompleted: true,
        },
        create: {
          workerProfileId: jrProfile.id,
          skillId: skill.id,
          applicationId: jrApp.id,
          currentLevel: WorkerLevel.JUNIOR,
          approvalStatus: SkillApprovalStatus.ACTIVE,
          supervisedJobsRequired: 20,
          supervisedJobsCompleted: 0,
          trainingCompleted: true,
          approvedById: admin.id,
        },
      });
    }
  }

  // 9. Seed default B2B Organization, Towers, Team & Active AMC for b2b@gmail.com
  const b2bPortalUser = await prisma.user.findUnique({ where: { email: 'b2b@gmail.com' } });
  if (b2bPortalUser) {
    let org = await prisma.b2BOrganization.findFirst({ where: { ownerId: b2bPortalUser.id } });
    if (!org) {
      org = await prisma.b2BOrganization.create({
        data: {
          ownerId: b2bPortalUser.id,
          name: 'Green Valley Cooperative Housing Society',
          orgType: 'Residential Society',
          gstin: '24AABCG1234F1Z5',
          contactName: 'Rajesh Mehta',
          contactPhone: '9876543210',
          contactEmail: 'b2b@gmail.com',
          address: 'Green Valley Residency, Satellite Road, Ahmedabad',
          city: 'Ahmedabad',
          pincode: '380015',
          status: 'ACTIVE',
        },
      });
      await prisma.b2BLocation.createMany({
        data: [
          { organizationId: org.id, name: 'Tower A - Residential Wing', blockType: 'Residential Tower', unitsCount: 48, floorInfo: '12 Floors', supervisorName: 'Ramesh Patel', supervisorPhone: '9825011223', address: 'North Gate, Green Valley Residency' },
          { organizationId: org.id, name: 'Tower B - Residential Wing', blockType: 'Residential Tower', unitsCount: 48, floorInfo: '12 Floors', supervisorName: 'Suresh Desai', supervisorPhone: '9825011224', address: 'East Wing, Green Valley Residency' },
          { organizationId: org.id, name: 'Tower C & D - Commercial & Club', blockType: 'Clubhouse & Amenity', unitsCount: 96, floorInfo: 'Ground + 8 Floors', supervisorName: 'Kiran Shah', supervisorPhone: '9825011225', address: 'Central Courtyard, Green Valley Residency' },
          { organizationId: org.id, name: 'Basement Parking & STP Plant', blockType: 'Utility & Parking', unitsCount: 1, floorInfo: 'B1 & B2', supervisorName: 'Vikram Solanki', supervisorPhone: '9825011226', address: 'Basement Gate 2' },
        ],
      });
      await prisma.b2BTeamMember.createMany({
        data: [
          { organizationId: org.id, name: 'Rajesh Mehta', role: 'Manager', phone: '9876543210', email: 'b2b@gmail.com', assignedArea: 'All Towers' },
          { organizationId: org.id, name: 'Ramesh Patel', role: 'Supervisor', phone: '9825011223', email: 'ramesh.gv@gmail.com', assignedArea: 'Tower A & B' },
        ],
      });
      await prisma.b2BContract.create({
        data: {
          contractCode: 'AMC-2026-1001',
          organizationId: org.id,
          title: 'Campus Daily Housekeeping & STP Upkeep',
          categoryName: 'Cleaning & Hygiene',
          engagementType: 'MONTHLY_AMC',
          frequency: 'Daily 2 Shifts',
          workersAllocated: 4,
          monthlyValueInr: 42000,
          gstPct: 18,
          startDate: '2026-01-01',
          endDate: '2026-12-31',
          slaTerms: '4-hour response SLA, daily bio-metric attendance, weekly supervisor audit.',
          contactName: 'Rajesh Mehta',
          contactPhone: '9876543210',
          locationSummary: 'All Towers & Common Campus',
          status: 'ACTIVE',
          adminNote: 'Approved annual society maintenance contract.',
        },
      });
    }
  }

  await seedRookieTrainingSystem(prisma, admin.id);

  console.log('Seed completed successfully.');
}

main()
  .catch((err) => {
    console.error('Seed error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
