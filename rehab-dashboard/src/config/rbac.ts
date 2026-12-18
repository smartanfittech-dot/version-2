/**
 * Smartan Rehab - Role-Based Access Control (RBAC) Configuration
 *
 * Ported from the admin portal's `src/lib/roles.js`, with the coaching roles
 * translated to the rehab domain:
 *
 *   head_coach  ->  doctor          (multi-clinic authority, manages physios)
 *   trainer     ->  physio          (works a single clinic, owns their caseload)
 *   gym         ->  clinic
 *   athlete     ->  patient
 *   workout     ->  program
 *   attendance  ->  adherence
 *   join request->  referral
 *
 * `src/config/roles.ts` holds the clinical permission map (nested
 * resource -> action). This file holds the portal RBAC used for navigation,
 * route guards and scope checks, in the flat `resource.action` form the admin
 * portal uses.
 */

// Role identifiers — values match the `type` query param and the user_role cookie.
export const ROLES = {
  DOCTOR: 'doctor',
  PHYSIO: 'physio',
  PATIENT: 'patient',
} as const;

export type Role = (typeof ROLES)[keyof typeof ROLES];

// Role display names
export const ROLE_LABELS: Record<Role, string> = {
  [ROLES.DOCTOR]: 'Admin',
  [ROLES.PHYSIO]: 'Physiotherapist',
  [ROLES.PATIENT]: 'Patient',
};

// Role colors for badges
export const ROLE_COLORS: Record<Role, { bg: string; text: string; border: string }> = {
  [ROLES.DOCTOR]: {
    bg: 'bg-blue-100',
    text: 'text-blue-800',
    border: 'border-blue-200',
  },
  [ROLES.PHYSIO]: {
    bg: 'bg-emerald-100',
    text: 'text-emerald-800',
    border: 'border-emerald-200',
  },
  [ROLES.PATIENT]: {
    bg: 'bg-amber-100',
    text: 'text-amber-800',
    border: 'border-amber-200',
  },
};

// Role hierarchy (higher index = higher authority)
export const ROLE_HIERARCHY: Role[] = [
  ROLES.PATIENT, // 0
  ROLES.PHYSIO,  // 1  (was: trainer)
  ROLES.DOCTOR,  // 2  (was: head_coach)
];

/**
 * Permission matrix defining what each role can do
 *
 * Format: resource.action
 * Actions: read, create, update, delete, manage
 */
export const PERMISSIONS: Record<Role, Record<string, boolean>> = {
  // Doctor — the head_coach permission set, rehab nouns.
  [ROLES.DOCTOR]: {
    // Clinics (only assigned clinics - scope checked separately)
    'clinics.read': true,
    'clinics.update': true,

    // Doctors (peers)
    'doctors.read': true,
    'doctors.invite': true,

    // Physiotherapists
    'physios.read': true,
    'physios.create': true,
    'physios.update': true,
    'physios.invite': true,

    // Patients
    'patients.read': true,
    'patients.create': true,
    'patients.update': true,
    'patients.delete': false,

    // Programs
    'programs.read': true,
    'programs.create': true,
    'programs.update': true,
    'programs.delete': true,

    // Adherence
    'adherence.read': true,
    'adherence.update': true,

    // Invitations (physios only)
    'invitations.read': true,
    'invitations.create': true,

    // Exercises
    'exercises.read': true,
    'exercises.create': true,
    'exercises.update': true,

    // Referrals (was: gym join requests)
    'referrals.read': true,
    'referrals.create': true,
    'referrals.approve': true,
    'referrals.reject': true,

    // Outcomes
    'outcomes.read': true,
    'outcomes.export': true,
  },

  // Physiotherapist — the trainer permission set, rehab nouns.
  [ROLES.PHYSIO]: {
    // Clinics
    'clinics.read': true,

    // Patients (assigned only)
    'patients.read': true,

    // Programs
    'programs.read': true,
    'programs.create': true,
    'programs.update': true,

    // Adherence
    'adherence.read': true,

    // Sessions
    'sessions.read': true,
    'sessions.create': true,
    'sessions.update': true,

    // Movement analysis (was: 3D analysis)
    'analysis.read': true,
    'analysis.create': true,

    // Exercises
    'exercises.read': true,

    // Referrals assigned to them
    'referrals.read': true,

    // Outcomes
    'outcomes.read': true,
    'outcomes.create': true,
    'outcomes.update': true,
  },

  // Patient — no analog in the admin portal; scoped to their own record.
  [ROLES.PATIENT]: {
    'programs.read': true,
    'sessions.read': true,
    'sessions.create': true,
    'sessions.update': true,
    'feedback.read': true,
    'feedback.create': true,
    'progress.read': true,
    'consent.read': true,
    'consent.create': true,
    'consent.update': true,
  },
};

/**
 * Check if a role has a specific permission
 */
export function hasPermission(role: Role | null | undefined, permission: string): boolean {
  if (!role || !PERMISSIONS[role]) return false;
  return PERMISSIONS[role][permission] === true;
}

/**
 * Get all permissions for a role
 */
export function getPermissionsForRole(role: Role | null | undefined): string[] {
  if (!role || !PERMISSIONS[role]) return [];
  return Object.entries(PERMISSIONS[role])
    .filter(([, allowed]) => allowed)
    .map(([permission]) => permission);
}

/**
 * Check if a role is at or above another role in hierarchy
 */
export function isRoleAtLeast(userRole: Role, requiredRole: Role): boolean {
  const userIndex = ROLE_HIERARCHY.indexOf(userRole);
  const requiredIndex = ROLE_HIERARCHY.indexOf(requiredRole);

  if (userIndex === -1 || requiredIndex === -1) return false;
  return userIndex >= requiredIndex;
}

/**
 * Get the dashboard path for a role
 */
export function getDashboardPath(role: Role | null | undefined): string {
  const paths: Record<Role, string> = {
    [ROLES.DOCTOR]: '/dashboard/admin',
    [ROLES.PHYSIO]: '/dashboard/physio',
    [ROLES.PATIENT]: '/dashboard/patient',
  };
  return (role && paths[role]) || '/dashboard';
}

/**
 * Get roles that can be invited by a given role
 * (head_coach could invite asst_coach + trainer; a doctor invites physios.)
 */
export function getInvitableRoles(role: Role): Role[] {
  switch (role) {
    case ROLES.DOCTOR:
      return [ROLES.PHYSIO, ROLES.PATIENT];
    case ROLES.PHYSIO:
      return [ROLES.PATIENT];
    default:
      return [];
  }
}

/**
 * Narrow an arbitrary string (cookie / query param) to a known role.
 */
export function toRole(value: string | null | undefined): Role | null {
  if (!value) return null;
  return (Object.values(ROLES) as string[]).includes(value) ? (value as Role) : null;
}

const rbac = {
  ROLES,
  ROLE_LABELS,
  ROLE_COLORS,
  ROLE_HIERARCHY,
  PERMISSIONS,
  hasPermission,
  getPermissionsForRole,
  isRoleAtLeast,
  getDashboardPath,
  getInvitableRoles,
  toRole,
};

export default rbac;
