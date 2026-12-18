'use client';

/**
 * The viewer panel's two tabs: this session's analytics, and the exercise's
 * progress over every session. Without a progress view (an assessment) the
 * panel is the analytics alone, with no tabs.
 */

import type { ReactNode } from 'react';

export type PanelTab = 'analytics' | 'progress';

export default function PanelTabs({
  tab,
  onTab,
  progress,
  children,
}: {
  tab: PanelTab;
  onTab: (tab: PanelTab) => void;
  progress: ReactNode | null;
  children: ReactNode;
}) {
  if (!progress) return <div className="m-scroll">{children}</div>;
  return (
    <>
      <div className="m-panel-tabs" role="tablist" aria-label="Panel">
        {(['analytics', 'progress'] as const).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => onTab(t)}>
            {t === 'analytics' ? 'Session analytics' : 'Progress'}
          </button>
        ))}
      </div>
      <div className="m-scroll">{tab === 'progress' ? progress : children}</div>
    </>
  );
}
