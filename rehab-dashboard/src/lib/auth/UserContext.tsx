/**
 * Smartan Rehab - Current user, for client components
 *
 * The signed-in user is resolved on the server (verified session cookie ->
 * Firestore role) and handed down through this context. Client components read
 * it from here instead of from localStorage.
 *
 * That difference matters. Storing auth state in localStorage gives the app a
 * second, independent notion of "signed in" that drifts from the cookie the
 * server actually trusts - and when the two disagree, the client redirects to
 * sign-in while the proxy redirects straight back, which is a loop rather than
 * a login. There is now one source of truth, and it is the one the server
 * verified.
 */

'use client';

import React, { createContext, useContext } from 'react';
import type { Role } from '@/config/rbac';

export interface CurrentUser {
  uid: string;
  email: string;
  role: Role;
  /** Display name, falling back to the local part of the email. */
  name: string;
}

const CurrentUserContext = createContext<CurrentUser | null>(null);

export function CurrentUserProvider({
  user,
  children,
}: {
  user: CurrentUser;
  children: React.ReactNode;
}) {
  return <CurrentUserContext.Provider value={user}>{children}</CurrentUserContext.Provider>;
}

/**
 * The signed-in user. Throws outside the provider rather than returning null,
 * because every caller is inside the dashboard, where a server component has
 * already guaranteed there is one - a null here would mean a wiring mistake,
 * and silently rendering a signed-out UI would hide it.
 */
export function useCurrentUser(): CurrentUser {
  const user = useContext(CurrentUserContext);
  if (!user) {
    throw new Error('useCurrentUser must be used inside CurrentUserProvider.');
  }
  return user;
}
