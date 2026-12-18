/**
 * Physio Dashboard Layout
 * Shared layout for all physio-facing pages
 */

import React from 'react';

export default function PhysioLayout({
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
          <p className="caption mt-1">Physio Dashboard</p>
        </div>

        <nav className="space-y-2">
          <a
            href="/physio/dashboard"
            className="block px-4 py-2 rounded-lg hover:bg-brand-mint hover:text-brand-deep-teal transition-colors"
          >
            Dashboard
          </a>
          <a
            href="/physio/patients"
            className="block px-4 py-2 rounded-lg hover:bg-brand-mint hover:text-brand-deep-teal transition-colors"
          >
            Patients
          </a>
          <a
            href="/physio/programs"
            className="block px-4 py-2 rounded-lg hover:bg-brand-mint hover:text-brand-deep-teal transition-colors"
          >
            Programs
          </a>
          <a
            href="/physio/exercises"
            className="block px-4 py-2 rounded-lg hover:bg-brand-mint hover:text-brand-deep-teal transition-colors"
          >
            Exercises
          </a>
          <a
            href="/physio/reports"
            className="block px-4 py-2 rounded-lg hover:bg-brand-mint hover:text-brand-deep-teal transition-colors"
          >
            Reports
          </a>
          <a
            href="/physio/alerts"
            className="block px-4 py-2 rounded-lg hover:bg-brand-mint hover:text-brand-deep-teal transition-colors"
          >
            Alerts
          </a>
          <a
            href="/physio/settings"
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
