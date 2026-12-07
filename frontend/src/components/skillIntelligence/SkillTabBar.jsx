import React, { useRef } from 'react';
import { SKILL_TABS, tabAfterKey } from '@/utils/skillTabs';

export const SKILL_PANEL_ID = 'skill-tab-panel';

export const skillTabId = (key) => `skill-tab-${key}`;

// Underline tabs with keyboard support. counts maps a tab key to a number shown next to its label.
export default function SkillTabBar({ active, onChange, counts = {} }) {
  const tabRefs = useRef({});

  const handleKeyDown = (e) => {
    const next = tabAfterKey(active, e.key);
    if (!next) return;
    e.preventDefault();
    onChange(next);
    tabRefs.current[next]?.focus();
  };

  return (
    <div className="relative">
      <div
        role="tablist"
        aria-label="Skill Intelligence sections"
        onKeyDown={handleKeyDown}
        className="flex gap-6 overflow-x-auto scrollbar-none border-b border-slate-200"
      >
        {SKILL_TABS.map((tab) => {
          const selected = tab.key === active;
          const count = counts[tab.key];
          return (
            <button
              key={tab.key}
              ref={(el) => {
                tabRefs.current[tab.key] = el;
              }}
              type="button"
              role="tab"
              id={skillTabId(tab.key)}
              aria-selected={selected}
              aria-controls={SKILL_PANEL_ID}
              tabIndex={selected ? 0 : -1}
              onClick={() => onChange(tab.key)}
              className={`-mb-px inline-flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-0.5 pb-3 pt-1 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40 rounded-t ${
                selected
                  ? 'border-brand-primary text-brand-primary'
                  : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'
              }`}
            >
              {tab.label}
              {count ? (
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">{count}</span>
              ) : null}
            </button>
          );
        })}
      </div>
      {/* Hints that the row scrolls on narrow screens. */}
      <div aria-hidden="true" className="pointer-events-none absolute right-0 top-0 bottom-px w-10 bg-gradient-to-l from-brand-bg to-transparent sm:hidden" />
    </div>
  );
}
