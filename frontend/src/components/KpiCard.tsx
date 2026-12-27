import type { ReactNode } from 'react';

interface KpiCardProps {
  label: string;
  value: string;
  subtext: string;
  icon?: ReactNode;
  accent?: 'default' | 'cyan' | 'success' | 'warning' | 'danger';
  compact?: boolean;
}

const ACCENT_MAP = {
  default: 'text-slate-900',
  cyan: 'text-[#0F4C81]',
  success: 'text-emerald-700',
  warning: 'text-amber-700',
  danger: 'text-rose-700',
};

export function KpiCard({
  label,
  value,
  subtext,
  icon,
  accent = 'default',
  compact = false,
}: KpiCardProps) {
  return (
    <div
      className={`rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors hover:border-slate-300 ${
        compact ? 'px-3.5 py-2.5' : 'p-4'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          {label}
        </span>
        {icon && <span className="text-slate-400">{icon}</span>}
      </div>
      <div
        className={`font-semibold tracking-tight tabular-nums ${ACCENT_MAP[accent]} ${
          compact ? 'mt-1 text-xl' : 'mt-2 text-2xl'
        }`}
      >
        {value}
      </div>
      <div className={`text-xs text-slate-500 ${compact ? 'mt-0.5 truncate text-[11px]' : 'mt-1'}`}>
        {subtext}
      </div>
    </div>
  );
}
