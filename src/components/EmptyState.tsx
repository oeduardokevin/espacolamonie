import type { LucideIcon } from "lucide-react";

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: { label: string; onClick: () => void; icon?: LucideIcon };
  className?: string;
}

/** Standardized empty state: icon + title + optional description + optional action button. */
export default function EmptyState({ icon: Icon, title, description, action, className = "" }: EmptyStateProps) {
  const ActionIcon = action?.icon;
  return (
    <div className={`flex flex-col items-center justify-center text-center py-14 px-6 ${className}`}>
      <div
        className="flex h-16 w-16 items-center justify-center rounded-2xl mb-4"
        style={{ background: "var(--fc-bg)", color: "var(--fc-text-300)" }}
      >
        <Icon size={30} strokeWidth={1.6} />
      </div>
      <p className="text-sm font-semibold" style={{ color: "var(--fc-text-700)" }}>{title}</p>
      {description && (
        <p className="text-xs mt-1 max-w-[260px]" style={{ color: "var(--fc-text-400)" }}>{description}</p>
      )}
      {action && (
        <button
          onClick={action.onClick}
          className="mt-4 inline-flex items-center gap-2 rounded-lg px-4 h-10 text-sm font-semibold text-white transition-colors"
          style={{ background: "var(--fc-primary)" }}
        >
          {ActionIcon && <ActionIcon size={15} />}
          {action.label}
        </button>
      )}
    </div>
  );
}
