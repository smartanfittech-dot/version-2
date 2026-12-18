/**
 * Who the sign-in page is talking to.
 *
 * There is one sign-in form and no role picker on it - the role that matters
 * comes from the account, not from anything the visitor chooses. But the proxy
 * already knows where an unauthenticated visitor was headed: it puts that path
 * in `?redirect=` before bouncing them here. An admin who typed /dashboard/admin
 * should not then be told about managing programs, so the page reads that param
 * and changes its copy. Nothing about authentication depends on this - it is
 * presentation only, and a wrong guess costs a paragraph of wording.
 *
 * The admin role was called "doctor" in version 1. The old paths are still
 * matched because they live on in bookmarks and invite emails.
 */

export type SignInAudience = 'admin' | 'physio';

/** Route prefixes that only an admin would be heading for. */
const ADMIN_PATHS = ['/sign-in/admin', '/admin', '/dashboard/admin', '/doctor', '/dashboard/doctor'];

/**
 * `redirect` is the value as `useSearchParams().get('redirect')` returns it -
 * already percent-decoded. Do not decode it again; that throws on a stray `%`.
 */
export function audienceFromRedirect(redirect: string | null | undefined): SignInAudience {
  if (!redirect) return 'physio';

  // Exact match or a child path, so `/doctorate` is not mistaken for `/doctor`.
  const isAdmin = ADMIN_PATHS.some(
    (path) => redirect === path || redirect.startsWith(`${path}/`)
  );

  return isAdmin ? 'admin' : 'physio';
}

/**
 * The audience for a sign-in page at `pathname`. The admin's own sign-in page,
 * /sign-in/admin, decides it outright; otherwise `?redirect=` does.
 */
export function audienceFor(
  pathname: string | null | undefined,
  redirect: string | null | undefined
): SignInAudience {
  return audienceFromRedirect(pathname) === 'admin' ? 'admin' : audienceFromRedirect(redirect);
}
