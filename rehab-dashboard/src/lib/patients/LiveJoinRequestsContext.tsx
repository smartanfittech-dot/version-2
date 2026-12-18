/**
 * The live join-request list, as pushed by /api/join-requests/live.
 *
 * DashboardChrome owns the one EventSource connection and publishes each
 * update here; `null` means "no live update has arrived yet - show whatever
 * the server rendered". The Join requests page reads this instead of only
 * the sidebar badge, so a request that arrives while the page is open shows
 * up in the list itself, not just the count.
 */

'use client';

import { createContext, useContext } from 'react';
import type { PhysioJoinRequest } from '@/lib/patients/physioOnboarding';

export const LiveJoinRequestsContext = createContext<PhysioJoinRequest[] | null>(null);

export const useLiveJoinRequests = () => useContext(LiveJoinRequestsContext);
