import type { ElementType } from "react";

export interface TabBarItem {
  id: string;
  label: string;
  Icon?: ElementType;
}

interface TabBarProps {
  tabs: TabBarItem[];
  active: string;
  onChange: (id: string) => void;
  /** Extra classes on the scroll container */
  className?: string;
}

/**
 * Pill-style tab bar — matches Marketing page pattern.
 * Active pill: fc-primary bg + white text + shadow.
 * Inactive pill: fc-surface bg + fc-border border.
 */
export function TabBar({ tabs, active, onChange, className = "" }: TabBarProps) {
  return (
    <div className={`flex gap-2 overflow-x-auto px-0.5 py-2.5 ${className}`}>
      {tabs.map(({ id, label, Icon }) => {
        const isActive = active === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onChange(id)}
            className="shrink-0 flex items-center gap-2 px-4 py-2 rounded-full text-sm font-semibold transition-all whitespace-nowrap active:scale-95"
            style={{
              background: isActive ? "var(--fc-primary)" : "var(--fc-surface)",
              color: isActive ? "#fff" : "var(--fc-text-500)",
              border: `1px solid ${isActive ? "var(--fc-primary)" : "var(--fc-border)"}`,
              boxShadow: isActive ? "0 2px 7px color-mix(in srgb, var(--fc-primary) 26%, transparent)" : "none",
            }}
          >
            {Icon && <Icon size={14} />}
            {label}
          </button>
        );
      })}
    </div>
  );
}
