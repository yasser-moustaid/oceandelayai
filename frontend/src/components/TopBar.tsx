import { useEffect, useState } from 'react';
import { Calendar, Compass, Settings } from 'lucide-react';
import type { PageId } from '../types/voyage';

interface TopBarProps {
  title: string;
  activePage: PageId;
  onNavigate: (page: PageId) => void;
}

export function TopBar({
  title,
  activePage,
  onNavigate,
}: TopBarProps) {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const today = now.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-6">
      <div className="flex min-w-0 items-center gap-3">
        <h1 className="truncate text-[15px] font-semibold tracking-tight text-slate-900">
          {title}
        </h1>
      </div>

      <div className="flex items-center gap-2">
        <span
          className="hidden items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 sm:inline-flex"
          title={`Local system date: ${now.toLocaleString()}`}
        >
          <Calendar className="h-3.5 w-3.5 text-slate-400" />
          {today}
        </span>

        <button
          type="button"
          onClick={() => onNavigate('settings')}
          className={`inline-flex items-center justify-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition ${
            activePage === 'settings'
              ? 'border-[#0F4C81]/30 bg-[#EFF6FF] text-[#0F4C81]'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
          }`}
          title="Open Settings & Units"
          aria-label="Open Settings"
        >
          <Settings className="h-3.5 w-3.5" />
          <span className="hidden md:inline">Settings</span>
        </button>

        {activePage !== 'planner' && (
          <button
            type="button"
            onClick={() => onNavigate('planner')}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#0F4C81] px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#163A5F]"
          >
            <Compass className="h-3.5 w-3.5" />
            <span>Plan Voyage</span>
          </button>
        )}
      </div>
    </header>
  );
}
