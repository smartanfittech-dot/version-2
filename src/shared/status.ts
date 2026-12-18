/**
 * Status vocabularies.
 *
 * The `status` inside `users.physios[]` and `users.doctors[]`, and
 * `join_requests.status`, keep the mobile app's NUMERIC codes, because the app
 * writes those documents and we do not get to rename its values. Everything the dashboard owns uses strings, which are
 * readable in the console and cannot be confused with each other.
 */

/** App-owned. Do not change without the app team - see docs/MOBILE_CONTRACT.md. */
export const JOIN_STATUS = {
  approved: 0,
  pending: 2,
  rejected: -1,
} as const;

export type JoinStatus = (typeof JOIN_STATUS)[keyof typeof JOIN_STATUS];

/** Dashboard-owned. A link is never deleted, so history survives. */
export const LINK_STATUS = ['active', 'removed'] as const;
export type LinkStatus = (typeof LINK_STATUS)[number];

export const INVITATION_STATUS = ['pending', 'accepted', 'revoked', 'expired'] as const;
export type InvitationStatus = (typeof INVITATION_STATUS)[number];

export const PATIENT_INVITE_STATUS = ['pending', 'accepted', 'expired', 'revoked'] as const;
export type PatientInviteStatus = (typeof PATIENT_INVITE_STATUS)[number];

export const CARE_TEAM_STATUS = ['active', 'removed'] as const;
export type CareTeamStatus = (typeof CARE_TEAM_STATUS)[number];

/** How a patient came to be linked to a workspace. */
export const JOINED_VIA = ['join_code', 'invite', 'migration'] as const;
export type JoinedVia = (typeof JOINED_VIA)[number];
