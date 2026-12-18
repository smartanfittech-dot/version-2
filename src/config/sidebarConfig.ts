/**
 * Smartan Rehab - Sidebar Configuration per Role
 *
 * Ported from the admin portal's `src/config/sidebarConfig.js`.
 * The doctor nav mirrors head_coach item-for-item; the physiotherapist nav
 * mirrors trainer item-for-item, with rehab nouns:
 *
 *   My Gyms            -> My Clinics
 *   Trainers           -> Physiotherapists
 *   Athletes           -> Patients
 *   Workout Planner    -> Program Planner
 *   Workout Templates  -> Program Templates
 *   Attendance         -> Adherence
 *   My Athletes        -> My Patients
 *
 * Items can be grouped into sections using the `section` property, and hidden
 * per clinic through the `feature` flag.
 */

import { ROLES, type Role } from './rbac';
import { REMINDER_ROOT } from '@/shared/physioAccess';

export type SidebarItem =
  | { id: string; type: 'section'; label: string }
  | {
      id: string;
      label: string;
      icon: string;
      path: string;
      feature?: string | null;
      section?: string;
      badge?: boolean;
      type?: undefined;
    };

export const sidebarConfig: Record<Role, SidebarItem[]> = {
  /*
   * Grouped as the Smartan Rehab wireflow groups them: "Workspace" for the
   * day's work, "Care" for patients and what they are prescribed. Ids and
   * paths are unchanged - only labels, icons and grouping follow the design.
   */
  [ROLES.DOCTOR]: [
    { id: 'section-workspace', type: 'section', label: 'Workspace' },
    {
      id: 'dashboard',
      label: 'Today',
      icon: 'Sun',
      path: '/dashboard/admin',
      feature: 'dashboard',
    },

    { id: 'section-care', type: 'section', label: 'Care' },
    {
      id: 'physiotherapists',
      label: 'Physiotherapists',
      icon: 'UserCog',
      path: '/dashboard/admin/physiotherapists',
      feature: 'physios',
      section: 'care',
    },
    {
      id: 'patients',
      label: 'Patients',
      icon: 'Users',
      path: '/dashboard/admin/patients',
      feature: 'patients',
      section: 'care',
    },
    {
      id: 'rehab-workouts',
      label: 'Exercise library',
      icon: 'Dumbbell',
      path: '/dashboard/admin/rehab-workouts',
      feature: 'exercises',
      section: 'care',
    },
  ],

  [ROLES.PHYSIO]: [
    { id: 'section-workspace', type: 'section', label: 'Workspace' },
    {
      id: 'dashboard',
      label: 'Today',
      icon: 'Sun',
      path: '/dashboard/physio',
      feature: 'dashboard',
    },
    {
      id: 'calendar',
      label: 'Calendar',
      icon: 'Calendar',
      path: '/dashboard/physio/calendar',
      feature: 'calendar',
    },
    {
      id: 'join-requests',
      label: 'Join requests',
      icon: 'UserPlus',
      path: '/dashboard/physio/join-requests',
      feature: 'patients',
      badge: true,
    },

    { id: 'section-care', type: 'section', label: 'Care' },
    {
      id: 'my-patients',
      label: 'Patients',
      icon: 'Users',
      path: '/dashboard/physio/patients',
      feature: 'patients',
      section: 'care',
    },
   
   
    
    {
      id: 'rehab-workouts',
      label: 'Exercise library',
      icon: 'Dumbbell',
      path: '/dashboard/physio/rehab-workouts',
      feature: 'exercises',
      section: 'care',
    },
    
    {
      id: 'messaging',
      label: 'Messages',
      icon: 'MessageCircle',
      path: '/dashboard/physio/messaging',
      feature: 'messaging',
      section: 'care',
    },

    /*
     * Rehab phase 1. One entry here; clicking it switches the whole sidebar to
     * REMINDER_SIDEBAR below until "Back to full access".
     */
    { id: 'section-reminder', type: 'section', label: 'Reminder' },
    {
      id: 'reminder',
      label: 'Reminder',
      icon: 'Bell',
      path: '/dashboard/physio/reminder',
      feature: 'patients',
      section: 'reminder',
    },
  ],

  [ROLES.PATIENT]: [
    {
      id: 'dashboard',
      label: 'Home',
      icon: 'Home',
      path: '/dashboard/patient',
      feature: 'dashboard',
    },
    {
      id: 'program',
      label: 'My Program',
      icon: 'Calendar',
      path: '/dashboard/patient/program',
      feature: 'programs',
    },
  ],
};

/**
 * Get sidebar items for a specific role, optionally filtered by the clinic's
 * enabled features.
 *
 * A section header is emitted exactly once — lazily, right before its first
 * visible item — so empty sections are dropped and headers are never duplicated.
 */
/**
 * The physio's sidebar while inside Reminder: only its own pages, on the
 * separate phase1_* collections. `withBack` adds the way to the full
 * dashboard, for a physio an admin gave both apps.
 */
const REMINDER_BACK: SidebarItem = {
  id: 'reminder-back',
  label: 'Back to full access',
  icon: 'ArrowLeft',
  path: '/dashboard/physio',
};

const REMINDER_ITEMS: SidebarItem[] = [
  { id: 'section-reminder', type: 'section', label: 'Reminder' },
  {
    id: 'reminder-patients',
    label: 'Patients',
    icon: 'Users',
    path: REMINDER_ROOT,
    section: 'reminder',
  },
  {
    id: 'reminder-join-requests',
    label: 'Join requests',
    icon: 'UserPlus',
    path: `${REMINDER_ROOT}/join-requests`,
    section: 'reminder',
    badge: true,
  },
  {
    id: 'reminder-library',
    label: 'Exercise library',
    icon: 'Dumbbell',
    path: `${REMINDER_ROOT}/library`,
    section: 'reminder',
  },
  {
    id: 'reminder-templates',
    label: 'Protocols',
    icon: 'Clipboard',
    path: `${REMINDER_ROOT}/templates`,
    section: 'reminder',
  },
];

export const getReminderSidebar = (withBack: boolean): SidebarItem[] =>
  withBack ? [REMINDER_BACK, ...REMINDER_ITEMS] : REMINDER_ITEMS;

export function getSidebarItems(
  role: Role | null | undefined,
  enabledFeatures: string[] | null = null
): SidebarItem[] {
  const items = (role && sidebarConfig[role]) || [];

  // If no feature filtering requested, return all items
  if (!enabledFeatures) {
    return items;
  }

  const filteredItems: SidebarItem[] = [];
  let pendingSection: SidebarItem | null = null; // header awaiting its first visible item

  for (const item of items) {
    if (item.type === 'section') {
      pendingSection = item;
      continue;
    }

    const isVisible =
      item.feature === null || item.feature === undefined || enabledFeatures.includes(item.feature);
    if (!isVisible) continue;

    if (pendingSection) {
      filteredItems.push(pendingSection);
      pendingSection = null;
    }
    filteredItems.push(item);
  }

  return filteredItems;
}

/**
 * Check if a menu item should be visible for a role
 */
export function isMenuItemVisible(role: Role, itemId: string): boolean {
  return getSidebarItems(role).some((item) => item.id === itemId);
}

/**
 * Get the dashboard path for a role, from its sidebar definition
 */
export function getDashboardPathForRole(role: Role): string {
  const dashboardItem = getSidebarItems(role).find((item) => item.id === 'dashboard');
  return (dashboardItem && 'path' in dashboardItem && dashboardItem.path) || '/dashboard';
}

export default sidebarConfig;
