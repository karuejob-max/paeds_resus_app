import { INDEPENDENT_AHA_PRICES_KES } from "@shared/aha-pathways";
/**
 * Centralized Pricing Configuration
 * All course pricing in KES (Kenyan Shillings)
 */

import { formatAhaRecommendedDuration } from "./aha-course-metadata";
import type { AhaProgramType } from "@/lib/providerCourseRoutes";

export interface CoursePrice {
  id: string;
  name: string;
  description: string;
  price: number;
  category: "individual" | "institutional" | "parent";
  providerTrack?: "aha_certification" | "paeds_resus";
  duration?: string;
  level?: string;
}

// Individual Provider Courses
export const individualCourses: CoursePrice[] = [
  {
    id: "bls",
    name: "BLS (Basic Life Support)",
    description: "Essential life support techniques for healthcare providers",
    price: INDEPENDENT_AHA_PRICES_KES.bls,
    category: "individual",
    providerTrack: "aha_certification",
    duration: formatAhaRecommendedDuration("bls" as AhaProgramType),
    level: "Beginner",
  },
  {
    id: "acls",
    name: "ACLS (Advanced Cardiovascular Life Support)",
    description: "Advanced cardiac care and emergency protocols",
    price: INDEPENDENT_AHA_PRICES_KES.acls,
    category: "individual",
    providerTrack: "aha_certification",
    duration: formatAhaRecommendedDuration("acls" as AhaProgramType),
    level: "Intermediate",
  },
  {
    id: "pals",
    name: "PALS (Pediatric Advanced Life Support)",
    description:
      "Advanced pediatric emergency assessment and stabilization for critically ill children.",
    price: INDEPENDENT_AHA_PRICES_KES.pals,
    category: "individual",
    providerTrack: "aha_certification",
    duration: formatAhaRecommendedDuration("pals" as AhaProgramType),
    level: "Advanced",
  },
  {
    id: "heartsaver",
    name: "Heartsaver CPR AED",
    description:
      "CPR and AED skills for lay rescuers and non-clinical healthcare workers. Covers adult, child, and infant CPR.",
    price: 5000,
    category: "individual",
    providerTrack: "aha_certification",
    duration: formatAhaRecommendedDuration("heartsaver" as AhaProgramType),
    level: "Beginner",
  },
  {
    id: "nrp",
    name: "NRP (Neonatal Resuscitation Program)",
    description:
      "AHA/AAP 2025-aligned neonatal resuscitation — Newborn Chain of Care, ventilation, MR SOPA, compressions, and post-resuscitation stabilisation.",
    price: INDEPENDENT_AHA_PRICES_KES.nrp,
    category: "individual",
    providerTrack: "aha_certification",
    duration: formatAhaRecommendedDuration("nrp" as AhaProgramType),
    level: "Advanced",
  },
  {
    id: "instructor",
    name: "Paeds Resus Instructor Course",
    description:
      "Train-the-trainer path: complete to receive your Paeds Resus instructor number; platform approval unlocks B2B teaching assignments.",
    price: 25000,
    category: "individual",
    providerTrack: "paeds_resus",
    duration: "Self-paced + assessment",
    level: "Advanced",
  },
];

// Institutional Pricing (per seat/learner)
export const institutionalPricing = {
  bls: {
    name: "BLS - Institutional",
    basePricePerSeat: 8000, // 20% discount from individual
    minimumSeats: 10,
    bulkDiscounts: [
      { seats: 10, discount: 20 },
      { seats: 25, discount: 30 },
      { seats: 50, discount: 40 },
      { seats: 100, discount: 50 },
    ],
  },
  acls: {
    name: "ACLS - Institutional",
    basePricePerSeat: 16000, // 20% discount from individual
    minimumSeats: 10,
    bulkDiscounts: [
      { seats: 10, discount: 20 },
      { seats: 25, discount: 30 },
      { seats: 50, discount: 40 },
      { seats: 100, discount: 50 },
    ],
  },
  pals: {
    name: "PALS - Institutional",
    basePricePerSeat: 16000, // 20% discount from individual
    minimumSeats: 10,
    bulkDiscounts: [
      { seats: 10, discount: 20 },
      { seats: 25, discount: 30 },
      { seats: 50, discount: 40 },
      { seats: 100, discount: 50 },
    ],
  },
  nrp: {
    name: "NRP - Institutional",
    basePricePerSeat: 8000, // 20% discount from individual
    minimumSeats: 10,
    bulkDiscounts: [
      { seats: 10, discount: 20 },
      { seats: 25, discount: 30 },
      { seats: 50, discount: 40 },
      { seats: 100, discount: 50 },
    ],
  },
  fellowship: {
    name: "Fellowship Programs - Institutional",
    basePricePerSeat: 60000, // Bronze base
    minimumSeats: 5,
    bulkDiscounts: [
      { seats: 5, discount: 15 },
      { seats: 10, discount: 25 },
      { seats: 20, discount: 35 },
      { seats: 50, discount: 45 },
    ],
  },
};

// Parent/Caregiver Courses
export const parentCourses: CoursePrice[] = [
  {
    id: "first-aid-basics",
    name: "First Aid Basics for Parents",
    description: "Essential first aid skills every parent should know",
    price: 5000,
    category: "parent",
    duration: "1 day",
    level: "Beginner",
  },
  {
    id: "cpr-kids",
    name: "CPR for Kids",
    description: "Learn CPR techniques specifically for children",
    price: 6000,
    category: "parent",
    duration: "1 day",
    level: "Beginner",
  },
  {
    id: "emergency-response",
    name: "Emergency Response for Caregivers",
    description: "How to respond effectively in pediatric emergencies",
    price: 7000,
    category: "parent",
    duration: "2 days",
    level: "Intermediate",
  },
  {
    id: "child-safety",
    name: "Child Safety & Injury Prevention",
    description: "Comprehensive guide to preventing common childhood injuries",
    price: 4000,
    category: "parent",
    duration: "1 day",
    level: "Beginner",
  },
];

// Utility functions
export function getIndividualCoursePrice(courseId: string): number | null {
  const course = individualCourses.find((c) => c.id === courseId);
  return course?.price ?? null;
}

export function getIndividualCoursesByTrack(track: "aha_certification" | "paeds_resus"): CoursePrice[] {
  return individualCourses.filter((course) => course.providerTrack === track);
}

export function getInstitutionalPrice(
  courseId: string,
  numberOfSeats: number
): { pricePerSeat: number; totalPrice: number; discountPercentage: number } | null {
  const course = institutionalPricing[courseId as keyof typeof institutionalPricing];
  if (!course) return null;

  let discountPercentage = 0;
  for (const tier of course.bulkDiscounts) {
    if (numberOfSeats >= tier.seats) {
      discountPercentage = tier.discount;
    }
  }

  const pricePerSeat = course.basePricePerSeat * (1 - discountPercentage / 100);
  const totalPrice = pricePerSeat * numberOfSeats;

  return {
    pricePerSeat: Math.round(pricePerSeat),
    totalPrice: Math.round(totalPrice),
    discountPercentage,
  };
}

export function getParentCoursePrice(courseId: string): number | null {
  const course = parentCourses.find((c) => c.id === courseId);
  return course?.price ?? null;
}

// Format currency
export function formatPrice(price: number): string {
  return new Intl.NumberFormat("en-KE", {
    style: "currency",
    currency: "KES",
    minimumFractionDigits: 0,
  }).format(price);
}

// Get all courses by category
export function getCoursesByCategory(category: "individual" | "institutional" | "parent"): CoursePrice[] {
  if (category === "individual") return individualCourses;
  if (category === "parent") return parentCourses;
  return [];
}
