import { Ruler, Trash2 } from 'lucide-react';
import {
  DEFAULT_UNITS,
  formatDistance,
  formatSpeed,
  formatWaveHeight,
  type DistanceUnit,
  type SpeedUnit,
  type UnitPreferences,
  type WaveUnit,
} from '../utils/units';

interface SettingsPageProps {
  units: UnitPreferences;
  onChangeUnits: (next: UnitPreferences) => void;
  predictionCount: number;
  evalCount: number;
  onClearSession: () => void;
}

export function SettingsPage({
  units,
  onChangeUnits,
  predictionCount,
  evalCount,
  onClearSession,
}: SettingsPageProps) {
  const renderUnitButtons = <T extends string>(
    options: { value: T; label: string; sub: string }[],
    current: T,
    onSelect: (val: T) => void,
  ) => (
    <div className="grid grid-cols-2 gap-2">
      {options.map((opt) => {
        const active = current === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onSelect(opt.value)}
            className={`rounded-lg border px-3 py-2 text-left transition ${
              active
                ? 'border-[#0F4C81] bg-[#EFF6FF] text-[#0F4C81]'
                : 'border-slate-200 bg-slate-50/70 text-slate-600 hover:border-slate-300 hover:text-slate-900'
            }`}
          >
            <div className="text-xs font-semibold">{opt.label}</div>
            <div className={`text-[11px] ${active ? 'text-[#0F4C81]/80' : 'text-slate-500'}`}>
              {opt.sub}
            </div>
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Units of Measurement */}
      <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#0F4C81]">
              <Ruler className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Units of Measurement</h2>
              <p className="text-xs text-slate-500">
                Configure maritime display units across Voyage Planner, Live Tracking, AI Predictions, and Reports.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onChangeUnits(DEFAULT_UNITS)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
          >
            Reset to Maritime Defaults
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <div className="mb-1.5 text-xs font-medium text-slate-600">Distance</div>
            {renderUnitButtons<DistanceUnit>(
              [
                { value: 'nm', label: 'Nautical Miles (NM)', sub: 'Standard maritime' },
                { value: 'km', label: 'Kilometers (km)', sub: '1 NM = 1.852 km' },
              ],
              units.distance,
              (distance) => onChangeUnits({ ...units, distance }),
            )}
          </div>

          <div>
            <div className="mb-1.5 text-xs font-medium text-slate-600">Speed (Vessel & Wind)</div>
            {renderUnitButtons<SpeedUnit>(
              [
                { value: 'kn', label: 'Knots (kn)', sub: 'Nautical miles / hour' },
                { value: 'kmh', label: 'km/h', sub: '1 kn = 1.852 km/h' },
              ],
              units.speed,
              (speed) => onChangeUnits({ ...units, speed }),
            )}
          </div>

          <div>
            <div className="mb-1.5 text-xs font-medium text-slate-600">Wave Height</div>
            {renderUnitButtons<WaveUnit>(
              [
                { value: 'm', label: 'Meters (m)', sub: 'Metric sea state' },
                { value: 'ft', label: 'Feet (ft)', sub: '1 m = 3.281 ft' },
              ],
              units.wave,
              (wave) => onChangeUnits({ ...units, wave }),
            )}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-4 rounded-lg border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 text-xs tabular-nums text-slate-600">
          <span className="font-semibold text-slate-900">Live Format Preview:</span>
          <span>Corridor: {formatDistance(280, units.distance)}</span>
          <span>Speed: {formatSpeed(18, units.speed)}</span>
          <span>Wave Height: {formatWaveHeight(1.8, units.wave)}</span>
        </div>
      </section>

      {/* Session State Management */}
      <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <h2 className="text-sm font-semibold text-slate-900">Session State Management</h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Clear locally stored prediction runs, What-If simulations, and evaluated samples.
        </p>

        <div className="mt-4 grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50/80 p-4 text-xs tabular-nums">
          <div>
            <span className="text-slate-500">Session Predictions</span>
            <div className="mt-1 text-xl font-semibold text-slate-900">
              {predictionCount}
            </div>
          </div>
          <div>
            <span className="text-slate-500">Evaluated Sample Rows</span>
            <div className="mt-1 text-xl font-semibold text-slate-900">{evalCount}</div>
          </div>
        </div>

        <button
          type="button"
          onClick={onClearSession}
          className="mt-4 inline-flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-medium text-rose-700 transition hover:bg-rose-100"
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span>Clear Session History & Cache</span>
        </button>
      </section>
    </div>
  );
}
