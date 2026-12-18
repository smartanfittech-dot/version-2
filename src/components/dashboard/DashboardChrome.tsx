/**
 * Smartan Rehab - Dashboard Layout
 *
 * The frame around every dashboard page, as the Smartan Rehab wireflow draws
 * it: a dark green sidebar grouped into "Workspace" and "Care", with the
 * signed-in person's card pinned to the bottom, and a pale page behind the
 * content. Each page draws its own white top bar (`PageHeader`), since the
 * title and the actions belong to the page.
 *
 * head_coach -> doctor, trainer -> physio.
 */

'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { ROLE_LABELS } from '@/config/rbac';
import { getReminderSidebar, getSidebarItems } from '@/config/sidebarConfig';
import { canUseReminder, homeFor, isReminderPath, physioMayOpen, type PhysioAccess } from '@/shared/physioAccess';
import { signOutUser } from '@/lib/auth/clientSession';
import { useFirestoreAuth } from '@/lib/auth/useFirestoreAuth';
import { CurrentUserProvider, type CurrentUser } from '@/lib/auth/UserContext';
import { LiveJoinRequestsContext } from '@/lib/patients/LiveJoinRequestsContext';
import type { PhysioJoinRequest } from '@/lib/patients/physioOnboarding';
import { iconMap, Home, Menu, X, LogOut, ChevronLeft, ChevronRight, Sliders, Settings } from '@/components/icons';
import { NotificationProvider, NotificationListener, NotificationBell, NotificationToastContainer } from '@/components/notifications';

/** "Arun Kumar" -> "AK". */
function initials(name: string) {
  return (
    name
      .split(/[\s@._-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase())
      .join('') || '?'
  );
}

/** The Today pages, which put the notification bell in their own header. */
const isTodayPage = (path: string | null) => path === '/dashboard/physio' || path === '/dashboard/admin';
/** A patient's own page, which also carries the bell in its header. */
const isPatientPage = (path: string | null) => !!path && /^\/dashboard\/physio\/patients\/[^/]+$/.test(path);

export default function DashboardChrome({
  children,
  user,
  workspaceName,
  workspaceLogoUrl,
  specialization,
  badges = {},
  physioAccess,
}: {
  children: React.ReactNode;
  /** Verified server-side; the client never decides who is signed in. */
  user: CurrentUser;
  /** The practice shown as the sidebar's brand name; empty when none is recorded. */
  workspaceName: string;
  /** The practice's uploaded logo; empty when none is set, which falls back to initials. */
  workspaceLogoUrl?: string;
  /** A physio's specialization, shown under the brand name; empty when none is recorded. */
  specialization?: string;
  /** Counts for sidebar items marked `badge`, keyed by item id. */
  badges?: Record<string, number>;
  /** The app(s) an admin gave this physio; ignored for other roles. */
  physioAccess?: PhysioAccess;
}) {
  const router = useRouter();
  const pathname = usePathname();

  // Firestore listeners (notifications, messaging, ...) need the client SDK
  // itself signed in, which a reload otherwise leaves it without. Gate them
  // behind this rather than opening them against an unauthenticated client.
  const firestoreReady = useFirestoreAuth(user.uid);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  /*
   * Join requests, live: the server pushes the waiting count AND the list
   * itself whenever either changes (/api/join-requests/live), so the badge
   * and the Join requests page both update the moment a patient asks - no
   * reload. Until the stream answers, what the layout rendered with stands.
   * Physiotherapists only; they are who patients ask.
   */
  const [liveWaiting, setLiveWaiting] = useState<number | null>(null);
  const [liveRequests, setLiveRequests] = useState<PhysioJoinRequest[] | null>(null);
  useEffect(() => {
    if (user.role !== 'physio' || typeof EventSource === 'undefined') return;
    const source = new EventSource('/api/join-requests/live');
    source.onmessage = (event) => {
      try {
        const { count, requests } = JSON.parse(event.data) as { count: number; requests?: PhysioJoinRequest[] };
        setLiveWaiting(count);
        if (requests) setLiveRequests(requests);
      } catch {
        /* a malformed message changes nothing */
      }
    };
    // EventSource reconnects by itself after a dropped connection.
    return () => source.close();
  }, [user.role]);

  /*
   * Messages patients send from the phone land only in their own copy of the
   * conversation; while this stream is open the server copies each into the
   * physio's inbox (lib/messaging/mirror), where the Messages tab sees it live.
   * Nothing to do with the events here - the copy is the point.
   */
  useEffect(() => {
    if (user.role !== 'physio' || typeof EventSource === 'undefined') return;
    const source = new EventSource('/api/messages/live');
    return () => source.close();
  }, [user.role]);
  /*
   * `badges['reminder-join-requests']` already has the practice-code queue's
   * count folded in server-side (see layout.tsx) because the Reminder page
   * shows that queue too. When the live stream updates the practice count,
   * the Reminder badge has to move by the same delta, or it falls back out
   * of step with what the Reminder page is actually showing.
   */
  const liveBadges =
    liveWaiting === null
      ? badges
      : {
          ...badges,
          'join-requests': liveWaiting,
          'reminder-join-requests':
            (badges['reminder-join-requests'] ?? 0) + (liveWaiting - (badges['join-requests'] ?? 0)),
        };

  const handleLogout = async () => {
    // Clears the httpOnly session cookie and revokes refresh tokens server-side,
    // so signing out here also ends the session on other devices.
    await signOutUser();
    router.push('/sign-in/physio');
  };

  const role = user.role;
  /*
   * A physio's sidebar follows the app(s) an admin gave them: Reminder only
   * shows just the Reminder pages; full access hides the Reminder entry; both
   * shows the full sidebar, and inside Reminder its pages plus the way back.
   */
  const isPhysio = role === 'physio';
  const access: PhysioAccess = physioAccess ?? 'full';
  const allowed = !isPhysio || physioMayOpen(access, pathname ?? '');
  const sidebarItems = !isPhysio
    ? getSidebarItems(role)
    : access === 'reminder' || isReminderPath(pathname)
      ? getReminderSidebar(access === 'both')
      : getSidebarItems(role).filter((i) => canUseReminder(access) || (i.id !== 'reminder' && i.id !== 'section-reminder'));

  // A page outside the physio's app(s): send them home rather than show it.
  useEffect(() => {
    if (!allowed) router.replace(homeFor(access));
  }, [allowed, access, router]);
  const settingsPath = `/dashboard/${role}/settings`;

  // Only the most specific match highlights. A plain prefix test would light up
  // "Today" (/dashboard/admin) on every child route such as
  // /dashboard/admin/patients, so pick the longest matching path instead.
  const activePath = sidebarItems
    .filter((i) => i.type !== 'section')
    .map((i) => ('path' in i ? i.path : ''))
    .filter((p) => pathname === p || pathname.startsWith(p + '/'))
    .sort((a, b) => b.length - a.length)[0];

  const collapsed = sidebarCollapsed;

  return (
    <NotificationProvider>
      {firestoreReady && <NotificationListener userId={user.uid} />}
      <NotificationToastContainer />

      <div className="sr-dash flex h-screen bg-sr-page">
        {/* Mobile overlay */}
        {sidebarOpen && (
          <div className="fixed inset-0 z-40 bg-sr-sidebar/50 lg:hidden" onClick={() => setSidebarOpen(false)} />
        )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex flex-col bg-sr-sidebar text-sr-sidebar-text transition-transform duration-300 lg:static ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        } ${collapsed ? 'w-[4.5rem]' : 'w-[236px]'}`}
      >
        {/* Brand: the physio's own practice, not the product - its logo if one
            is set (Settings), otherwise initials from its name, falling back
            to "Smartan Rehab" and "SR" for a practice with neither set. */}
        <div className={`flex items-center gap-2.5 px-4 pb-3 pt-5 ${collapsed ? 'justify-center px-2' : ''}`}>
          {workspaceLogoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={workspaceLogoUrl}
              alt=""
              className="h-9 w-9 flex-shrink-0 rounded-lg object-cover"
            />
          ) : (
            <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-sr-primary text-sm font-bold text-white">
              {initials(workspaceName || 'Smartan Rehab')}
            </span>
          )}
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-semibold leading-tight text-white">
                {workspaceName || 'Smartan Rehab'}
              </p>
              <p className="truncate text-xs text-sr-sidebar-label">{specialization || ROLE_LABELS[role]}</p>
            </div>
          )}
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="rounded-md p-1 text-sr-sidebar-label hover:text-white lg:hidden"
            aria-label="Close sidebar"
          >
            <X size={18} />
          </button>
        </div>

        {/* Navigation. flex-1 keeps the account card pinned to the bottom. */}
        <nav className="flex-1 overflow-y-auto px-3 pb-3">
          <ul className="flex flex-col gap-0.5">
            {sidebarItems.map((item) => {
              if (item.type === 'section') {
                return collapsed ? (
                  <li key={`${role}-${item.id}`} className="py-2">
                    <div className="border-t border-white/10" />
                  </li>
                ) : (
                  <li key={`${role}-${item.id}`} className="px-3 pb-1.5 pt-5 text-xs font-medium text-sr-sidebar-label">
                    {item.label}
                  </li>
                );
              }

              const Icon = iconMap[item.icon] || Home;
              const isActive = item.path === activePath;
              const count = item.badge ? liveBadges[item.id] ?? 0 : 0;

              return (
                <li key={`${role}-${item.id}`}>
                  {/* A Link rather than a button: Next prefetches the route's
                      loading skeleton, so a click paints it at once instead of
                      waiting on the server first. */}
                  <Link
                    href={item.path}
                    onClick={() => setSidebarOpen(false)}
                    title={collapsed ? item.label : undefined}
                    aria-current={isActive ? 'page' : undefined}
                    className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-[15px] transition-colors ${
                      collapsed ? 'justify-center px-0' : ''
                    } ${
                      isActive
                        ? 'bg-sr-sidebar-active font-semibold text-white'
                        : 'text-sr-sidebar-text hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <span className="relative">
                      <Icon size={19} />
                      {collapsed && count > 0 && (
                        <span className="absolute -right-1.5 -top-1.5 h-2.5 w-2.5 rounded-full bg-[#E5534B]" />
                      )}
                    </span>
                    {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
                    {!collapsed && count > 0 && (
                      <span className="min-w-5 rounded-full bg-[#E5534B] px-1.5 text-center text-xs font-semibold leading-5 text-white">
                        {count}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Collapse toggle, desktop only */}
        <button
          type="button"
          onClick={() => setSidebarCollapsed(!collapsed)}
          className="mx-3 mb-2 hidden items-center gap-2 rounded-lg px-3 py-1.5 text-xs text-sr-sidebar-label hover:text-white lg:flex"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          {!collapsed && 'Collapse'}
        </button>

        {/* The signed-in person. The sliders open a small menu, so the card
            keeps the wireflow's single control and the name has room. */}
        <div className={`relative m-3 mt-0 rounded-xl bg-sr-sidebar-card p-3 ${collapsed ? 'px-1.5' : ''}`}>
          {menuOpen && (
            <div className="absolute bottom-full left-0 right-0 mb-2 overflow-hidden rounded-lg border border-white/10 bg-sr-sidebar-card py-1 shadow-lg">
              <Link
                href={settingsPath}
                onClick={() => {
                  setMenuOpen(false);
                  setSidebarOpen(false);
                }}
                className="flex items-center gap-2 px-3 py-2 text-sm text-sr-sidebar-text hover:bg-white/10 hover:text-white"
              >
                <Settings size={16} /> Settings
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-sr-sidebar-text hover:bg-white/10 hover:text-white"
              >
                <LogOut size={16} /> Sign out
              </button>
            </div>
          )}

          <div className={`flex items-center gap-2.5 ${collapsed ? 'flex-col' : ''}`}>
            <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-sr-primary text-xs font-bold text-white">
              {initials(user.name)}
            </span>
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-white">{user.name}</p>
              </div>
            )}
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="Account menu"
              aria-expanded={menuOpen}
              className="rounded-md p-1 text-sr-sidebar-text hover:bg-white/10 hover:text-white"
            >
              <Sliders size={17} />
            </button>
          </div>
        </div>
      </aside>

      {/* Main */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Mobile header */}
        <div className="flex items-center justify-between gap-3 border-b border-sr-line bg-white px-4 py-2.5 lg:hidden">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open sidebar"
              className="rounded-md p-1 text-sr-muted"
            >
              <Menu size={20} />
            </button>
            <span className="text-sm font-semibold text-sr-ink">{workspaceName || 'Smartan Rehab'}</span>
          </div>
          <NotificationBell />
        </div>

        {/* Desktop header with notifications. The Today pages and a patient's
            page carry the bell in their own header, as the wireflow draws it,
            so the strip is left out. */}
        {!isTodayPage(pathname) && !isPatientPage(pathname) && (
          <div className="hidden items-center justify-end border-b border-sr-line bg-white px-6 py-3 lg:flex">
            <NotificationBell />
          </div>
        )}

        {/* Each page's PageHeader pulls itself up into this padding to sit
            flush with the top, as the wireflow's white top bar. */}
        <main className="flex-1 overflow-auto px-4 pb-8 pt-6 sm:px-6">
          {firestoreReady ? (
            <CurrentUserProvider user={user}>
              <LiveJoinRequestsContext.Provider value={liveRequests}>
                {allowed ? children : null}
              </LiveJoinRequestsContext.Provider>
            </CurrentUserProvider>
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-sr-muted">Loading…</div>
          )}
        </main>
      </div>
    </div>
    </NotificationProvider>
  );
}
