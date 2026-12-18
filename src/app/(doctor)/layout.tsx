/**
 * Doctor Dashboard Layout
 * Shared layout for all doctor-facing pages
 */

import React from 'react';

export default function DoctorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-brand-background">
      {/* Sidebar */}
      <aside className="fixed left-0 top-0 h-full w-64 bg-brand-deep-teal text-brand-white p-6">
        <div className="mb-8">
          <h1 className="headline-small">Smartan Rehab</h1>
          <p className="caption mt-1">Doctor Dashboard</p>
        </div>

        <nav className="space-y-2">
          <a
            href="/doctor/dashboard"
            className="block px-4 py-2 rounded-lg hover:bg-brand-mint hover:text-brand-deep-teal transition-colors"
          >
            Dashboard
          </a>
          <a
            href="/doctor/referrals"
            className="block px-4 py-2 rounded-lg hover:bg-brand-mint hover:text-brand-deep-teal transition-colors"
          >
            Referrals
          </a>
          <a
            href="/doctor/outcomes"
            className="block px-4 py-2 rounded-lg hover:bg-brand-mint hover:text-brand-deep-teal transition-colors"
          >
            Outcomes
          </a>
          <a
            href="/doctor/settings"
            className="block px-4 py-2 rounded-lg hover:bg-brand-mint hover:text-brand-deep-teal transition-colors"
          >
            Settings
          </a>
        </nav>
      </aside>

      {/* Main content */}
      <main className="ml-64 p-8">{children}</main>
    </div>
  );
}
