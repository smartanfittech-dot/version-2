import { NextResponse, type NextRequest } from 'next/server';
import { ROLES, toRole, type Role } from '@/config/rbac';

/**
 * Next.js Proxy for Route Protection
 *
 * Ported from the admin portal's `src/middleware.js`. Next 16 deprecated the
 * `middleware` file convention in favour of `proxy` (function must be named
 * `proxy`, runtime is always nodejs) — see
 * node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/proxy.md
 *
 * Role mapping: head_coach -> doctor, trainer -> physio. The doctor role is
 * shown to users as "Admin" and its pages live under /dashboard/admin.
 *
 * Note: full auth validation happens in the app (session cookie is validated by
 * `src/lib/auth/session.ts`); this only handles initial routing.
 */

// Public routes that don't require authentication
const PUBLIC_ROUTES = [
  '/sign-in',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
  '/invite',
  // Where a QR scan lands. The visitor is a patient with no dashboard account.
  '/join',
  '/download',
  '/privacy',
];

// Routes that require specific roles.
// An admin (doctor role) outranks a physio, so admins may open physio routes (the portal
// let head coaches into trainer routes the same way).
const ROLE_ROUTES: Record<string, Role[]> = {
  '/dashboard/admin': [ROLES.DOCTOR],
  '/dashboard/physio': [ROLES.DOCTOR, ROLES.PHYSIO],
  '/dashboard/patient': [ROLES.DOCTOR, ROLES.PHYSIO, ROLES.PATIENT],
};

/*
 * Where each role lands after signing in.
 *
 * Physiotherapists go to /w, not to a workspace id: this proxy has no way to
 * look one up. /w resolves the physio's practice and forwards, and falls back
 * to the version 1 dashboard for accounts that predate workspaces.
 *
 * Admins (the doctor role) go to /dashboard/admin, where they invite
 * physiotherapists.
 */
const ROLE_DASHBOARDS: Record<Role, string> = {
  [ROLES.DOCTOR]: '/dashboard/admin',
  [ROLES.PHYSIO]: '/dashboard/physio',
  [ROLES.PATIENT]: '/dashboard/patient',
};

const SIGN_IN_URL = '/sign-in/physio';
// Signed-out visitors to admin pages sign in on the admin's own page instead.
const ADMIN_SIGN_IN_URL = '/sign-in/admin';

/**
 * Check if path matches any of the given routes
 */
function matchesRoute(pathname: string, routes: string[]): boolean {
  return routes.some((route) => {
    if (route.endsWith('*')) {
      return pathname.startsWith(route.slice(0, -1));
    }
    return pathname === route || pathname.startsWith(route + '/');
  });
}

/**
 * Get role from the role cookie (basic check). Full validation is server-side.
 */
function getRoleFromCookie(request: NextRequest): Role | null {
  return toRole(request.cookies.get('user_role')?.value);
}

/**
 * Check if user has a session cookie
 */
function hasSession(request: NextRequest): boolean {
  return !!request.cookies.get('smartan_session')?.value;
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Skip API routes and static files
  if (
    pathname.startsWith('/api') ||
    pathname.startsWith('/_next') ||
    pathname.startsWith('/static') ||
    pathname.includes('.')
  ) {
    return NextResponse.next();
  }

  const isPublicRoute = matchesRoute(pathname, PUBLIC_ROUTES);
  const hasValidSession = hasSession(request);
  const userRole = getRoleFromCookie(request);

  /*
   * A session the server has REJECTED, whose cookie the browser still holds.
   *
   * This proxy can only see that a cookie exists - verifying it needs the Admin
   * SDK, which cannot run here. So when a page verifies the cookie and finds it
   * expired or revoked, it redirects with ?expired=1 and we clear the cookies.
   *
   * Without this the two layers disagree forever: the page says "not signed in,
   * go to sign-in", the proxy says "cookie present, go to the dashboard", and
   * the browser loops between them.
   */
  if (request.nextUrl.searchParams.has('expired')) {
    const response = NextResponse.next();
    response.cookies.delete('smartan_session');
    response.cookies.delete('user_role');
    return response;
  }

  // Signed in and browsing a public route - send them to their dashboard
  if (isPublicRoute && hasValidSession && userRole) {
    return NextResponse.redirect(new URL(ROLE_DASHBOARDS[userRole], request.url));
  }

  // Root path
  if (pathname === '/') {
    if (hasValidSession && userRole) {
      return NextResponse.redirect(new URL(ROLE_DASHBOARDS[userRole], request.url));
    }
    return NextResponse.redirect(new URL(SIGN_IN_URL, request.url));
  }

  // Protected route without a session - back to sign-in, remembering where they were headed
  if (!isPublicRoute && !hasValidSession) {
    const signInPath = matchesRoute(pathname, ['/dashboard/admin']) ? ADMIN_SIGN_IN_URL : SIGN_IN_URL;
    const signInUrl = new URL(signInPath, request.url);
    signInUrl.searchParams.set('redirect', pathname);
    return NextResponse.redirect(signInUrl);
  }

  // Dashboard root - redirect to the role-specific dashboard
  if (pathname === '/dashboard') {
    if (userRole) {
      return NextResponse.redirect(new URL(ROLE_DASHBOARDS[userRole], request.url));
    }
    // No role yet - let the client handle it after auth
    return NextResponse.next();
  }

  // Role-based route protection
  for (const [routePrefix, allowedRoles] of Object.entries(ROLE_ROUTES)) {
    if (pathname.startsWith(routePrefix)) {
      if (!userRole || !allowedRoles.includes(userRole)) {
        if (userRole) {
          return NextResponse.redirect(new URL(ROLE_DASHBOARDS[userRole], request.url));
        }
        return NextResponse.redirect(new URL(SIGN_IN_URL, request.url));
      }
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public files (public folder)
     */
    '/((?!_next/static|_next/image|favicon.ico|images|public).*)',
  ],
};
