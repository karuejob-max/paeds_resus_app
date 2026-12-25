import type { LucideIcon } from "lucide-react";
import {
  Home,
  Zap,
  BookOpen,
  GraduationCap,
  Stethoscope,
  HeartPulse,
  Gamepad2,
  Compass,
  Library,
  ShieldAlert,
  Activity,
  FolderOpen,
  Award,
  Building2,
  UserRound,
  Users,
  LayoutDashboard,
  LifeBuoy,
  Info,
  Baby,
  Landmark,
  Presentation,
} from "lucide-react";

/**
 * One definition of the platform menus.
 *
 * Desktop header, mobile bottom tab bar, and the mobile "More" sheet all read
 * from here, so a destination is added (or renamed) in exactly one place and the
 * three surfaces cannot drift apart. `navigation.test.ts` checks that every
 * href points at a real route.
 *
 * Routing facts (PSOT §5, AGENTS.md §6): ResusGPS is the bedside tool at
 * `/resus`; Care Signal and Code Signal are provider reporting and sit side by
 * side so they are never confused with Safe-Truth (the family-facing product).
 */

export type NavItem = {
  id: string;
  label: string;
  href: string;
  icon: LucideIcon;
  /** One line shown under the label in menus. Keep it concrete. */
  description?: string;
  /** Extra path prefixes that should light this item up as active. */
  also?: string[];
  /**
   * When set on a bottom-bar tab, tapping it opens a chooser listing these
   * items instead of navigating (Report offers both Care Signal and Code Signal).
   */
  menu?: NavItem[];
  /** Render as the high-emphasis emergency action. */
  emergency?: boolean;
  /** Warm the AHA hub chunk on hover/focus (existing perf optimisation). */
  prefetchAha?: boolean;
};

export type NavGroup = {
  id: string;
  label: string;
  items: NavItem[];
};

export type NavAudience = "public" | "provider" | "institution";

export type NavModel = {
  audience: NavAudience;
  /** Always-visible links in the desktop bar (left to right). */
  primary: NavItem[];
  /** Dropdown groups in the desktop bar, after `primary`. */
  groups: NavGroup[];
  /** Mobile bottom bar. The emergency item is rendered in the centre. */
  tabs: NavItem[];
  /** True when the audience gets a bottom tab bar on small screens. */
  hasBottomBar: boolean;
};

export const RESUS_ITEM: NavItem = {
  id: "resus",
  label: "ResusGPS",
  href: "/resus",
  icon: Zap,
  description: "Bedside emergency guidance, drug doses and CPR clock",
  emergency: true,
};

const TODAY: NavItem = {
  id: "today",
  label: "Today",
  href: "/home",
  icon: Home,
  description: "Your shift, tasks and next steps",
};

const LEARN_HOME: NavItem = {
  id: "learn-home",
  label: "Learn",
  href: "/learn",
  icon: BookOpen,
  description: "Everything you are enrolled in, in one place",
  // Anywhere inside the learning area keeps the Learn tab lit (the tab bar has
  // no room for the whole Learn menu, so it stands for all of it).
  also: ["/fellowship", "/programs", "/aha-courses", "/simulation-hub", "/learning", "/micro-course", "/courses"],
};

const CARE_SIGNAL: NavItem = {
  id: "care-signal",
  label: "Care Signal",
  href: "/care-signal",
  icon: ShieldAlert,
  description: "Report an incident or near miss",
};

const CODE_SIGNAL: NavItem = {
  id: "code-signal",
  label: "Code Signal",
  href: "/code-signal",
  icon: Activity,
  description: "Record a resuscitation event",
};

const SAFE_TRUTH: NavItem = {
  id: "safe-truth",
  label: "Refer a family to Safe-Truth",
  href: "/safe-truth",
  icon: Baby,
  description: "For parents and caregivers. No account needed. Not your Care Signal report.",
};

export const HELP_ITEM: NavItem = {
  id: "help",
  label: "Help centre",
  href: "/help",
  icon: LifeBuoy,
};

function providerLearnItems(): NavItem[] {
  return [
    LEARN_HOME,
    {
      id: "code-ready",
      label: "Code Ready",
      href: "/code-ready/home",
      icon: Stethoscope,
      description: "BLS and ACLS with your ward team",
    },
    {
      id: "fellowship",
      label: "Fellowship",
      href: "/fellowship",
      icon: Award,
      description: "Micro-courses, ResusGPS cases and Care Signal",
    },
    {
      id: "aha",
      label: "Life Support",
      href: "/aha-courses",
      icon: HeartPulse,
      description: "BLS, ACLS and PALS",
      prefetchAha: true,
    },
    {
      id: "sim",
      label: "Simulation Hub",
      href: "/simulation-hub",
      icon: Gamepad2,
      description: "Practise team scenarios",
    },
    {
      id: "learn-guide",
      label: "Learning guide",
      href: "/learning/guide",
      icon: Compass,
      description: "Which course to take next",
    },
    {
      id: "fellowship-guide",
      label: "Fellowship guide",
      href: "/fellowship/about",
      icon: Library,
      description: "How the Fellowship works",
    },
  ];
}

function providerRecordItems(): NavItem[] {
  return [
    {
      id: "portfolio",
      label: "Professional portfolio",
      href: "/my-progress",
      icon: FolderOpen,
      description: "Progress, certificates and reports",
    },
    {
      id: "cpd",
      label: "My CPD",
      href: "/my-cpd",
      icon: Award,
      description: "Attendance and certificates",
    },
    {
      id: "workplaces",
      label: "Workplaces & access",
      href: "/workplaces",
      icon: Building2,
      description: "Where you work and what you can access",
    },
    {
      id: "profile",
      label: "Professional profile",
      href: "/provider-profile",
      icon: UserRound,
      description: "Role, cadre and licence",
    },
  ];
}

export function getNavModel(opts: {
  isAuthenticated: boolean;
  workspace: "provider" | "institution" | null;
  instructorUnlocked?: boolean;
}): NavModel {
  const { isAuthenticated, workspace, instructorUnlocked } = opts;

  if (isAuthenticated && workspace === "provider") {
    const primary: NavItem[] = [TODAY, RESUS_ITEM];
    if (instructorUnlocked) {
      primary.push({
        id: "instructor",
        label: "Instructor",
        href: "/instructor-portal",
        icon: Presentation,
        description: "Your sessions and mentees",
      });
    }
    return {
      audience: "provider",
      primary,
      groups: [
        { id: "learn", label: "Learn", items: providerLearnItems() },
        { id: "report", label: "Report", items: [CARE_SIGNAL, CODE_SIGNAL] },
        { id: "records", label: "My records", items: providerRecordItems() },
      ],
      tabs: [
        TODAY,
        LEARN_HOME,
        RESUS_ITEM,
        {
          ...CARE_SIGNAL,
          id: "report",
          label: "Report",
          description: "Care Signal and Code Signal",
          also: ["/code-signal"],
          menu: [CARE_SIGNAL, CODE_SIGNAL],
        },
      ],
      hasBottomBar: true,
    };
  }

  if (isAuthenticated && workspace === "institution") {
    return {
      audience: "institution",
      primary: [
        {
          id: "workspace",
          label: "Workspace",
          href: "/institution",
          icon: LayoutDashboard,
          description: "Readiness, learning and administration",
        },
        {
          id: "inst-guide",
          label: "Learning guide",
          href: "/learning/guide",
          icon: Compass,
        },
      ],
      groups: [],
      tabs: [],
      // The institution workspace has its own section navigation (AGENTS.md,
      // "Mobile portal navigation standard"); a second bottom bar would fight it.
      hasBottomBar: false,
    };
  }

  return {
    audience: "public",
    primary: [
      RESUS_ITEM,
      { id: "preparedness", label: "Preparedness", href: "/hospital-preparedness", icon: Landmark },
      { id: "code-ready-sessions", label: "Free Code Ready sessions", href: "/code-ready-community", icon: Users, description: "BLS and ACLS readiness for individuals and hospital teams" },
      { id: "training", label: "Training", href: "/training", icon: GraduationCap },
      { id: "for-providers", label: "Providers", href: "/for-providers", icon: Stethoscope },
      { id: "for-parents", label: "Parents", href: "/for-parents", icon: Baby },
      { id: "for-institutions", label: "Institutions", href: "/for-institutions", icon: Landmark },
      { id: "about", label: "About", href: "/about", icon: Info },
      { id: "help", label: "Help", href: "/help", icon: LifeBuoy },
    ],
    groups: [],
    tabs: [],
    hasBottomBar: false,
  };
}

/** Items the "More" sheet / hamburger shows below the main groups. */
export function getExploreItems(): NavItem[] {
  return [SAFE_TRUTH, HELP_ITEM];
}

export const ACCOUNT_ITEMS: NavItem[] = [
  { id: "account", label: "Account & security", href: "/account", icon: UserRound },
  {
    id: "notifications",
    label: "Notification preferences",
    href: "/account/notifications",
    icon: Users,
  },
];

/** Strip query/hash so "/my-progress?section=records" still matches "/my-progress". */
function pathOf(value: string): string {
  const cut = value.search(/[?#]/);
  return cut === -1 ? value : value.slice(0, cut);
}

/**
 * Active-state rule shared by every menu.
 *  - "/" only matches exactly.
 *  - Otherwise a path matches itself and anything beneath it ("/fellowship"
 *    stays lit on "/fellowship/course/3"), but never a sibling that merely
 *    shares a prefix ("/learn" is not active on "/learning/guide").
 *  - `also` lets a tab claim related routes (Report covers Code Signal).
 */
export function isNavActive(item: Pick<NavItem, "href" | "also">, location: string): boolean {
  const here = pathOf(location);
  const candidates = [item.href, ...(item.also ?? [])].map(pathOf);
  return candidates.some((p) => {
    if (p === "/") return here === "/";
    const base = p.endsWith("/") ? p.slice(0, -1) : p;
    return here === base || here.startsWith(base + "/");
  });
}

/**
 * When several items in a group could match (e.g. "/fellowship" and
 * "/fellowship/about"), only the most specific one should be marked current.
 */
export function activeItemId(items: NavItem[], location: string): string | null {
  let best: { id: string; len: number } | null = null;
  for (const item of items) {
    if (!isNavActive(item, location)) continue;
    const len = pathOf(item.href).length;
    if (!best || len > best.len) best = { id: item.id, len };
  }
  return best?.id ?? null;
}

/** Every item in a model, flattened — used by tests and the More sheet. */
export function flattenNav(model: NavModel): NavItem[] {
  return [...model.primary, ...model.groups.flatMap((g) => g.items), ...model.tabs];
}
