import {
  Anchor,
  BarChart3,
  Compass,
  FileText,
  LayoutDashboard,
  Map as MapIcon,
  Settings,
  Sparkles,
} from 'lucide-react';
import type { PageId } from '../types/voyage';

interface SidebarProps {
  activePage: PageId;
  onSelectPage: (page: PageId) => void;
  predictionCount: number;
}

const NAV_ITEMS: { id: PageId; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'planner', label: 'Voyage Planner', icon: Compass },
  { id: 'tracking', label: 'Live Tracking', icon: MapIcon },
  { id: 'predictions', label: 'AI Predictions', icon: Sparkles },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'reports', label: 'Reports', icon: FileText },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Sidebar({
  activePage,
  onSelectPage,
  predictionCount,
}: SidebarProps) {
  return (
    <aside className="flex h-screen w-[232px] shrink-0 flex-col border-r border-slate-200 bg-white">
      {/* Brand */}
      <div className="flex h-14 items-center gap-3 border-b border-slate-200 px-4">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0F4C81] text-white shadow-xs">
          <Anchor className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <div className="text-sm font-semibold tracking-tight text-slate-900">
            OceanDelay AI
          </div>
          <div className="truncate text-[11px] font-medium text-slate-500">
            Maritime Operations
          </div>
        </div>
      </div>

      {/* Primary Navigation */}
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-4" aria-label="Primary Navigation">
        <div className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Workspace
        </div>
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectPage(item.id)}
              className={`group flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium transition-colors ${
                active
                  ? 'bg-[#EFF6FF] text-[#0F4C81] ring-1 ring-[#BFDBFE]'
                  : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 transition-colors ${
                  active ? 'text-[#0F4C81]' : 'text-slate-400 group-hover:text-slate-700'
                }`}
              />
              <span className="truncate">{item.label}</span>
              {item.id === 'predictions' && predictionCount > 0 && (
                <span className="ml-auto rounded-full bg-[#0F4C81]/10 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-[#0F4C81]">
                  {predictionCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Corridor Scope Footer */}
      <div className="border-t border-slate-200 p-3">
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
          <div className="text-[11px] font-semibold text-slate-700">
            Atlantic Corridor
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Tanger Med · Casablanca · Dakar
          </div>
        </div>
      </div>
    </aside>
  );
}
