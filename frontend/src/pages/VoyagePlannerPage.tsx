import type { CSSProperties } from 'react';
import {
  Anchor,
  ArrowRight,
  Compass,
  Gauge,
  Loader2,
  RotateCcw,
  Route,
  Ship,
  Waves,
  Wind,
} from 'lucide-react';
import {
  getRouteDistanceNm,
  INPUT_DEFAULTS,
  INPUT_RANGES,
  PORTS,
  VESSEL_TYPES,
} from '../config/contract';
import type {
  PlannerFormState,
  PortName,
  VesselType,
  WeatherRoutingConfig,
} from '../types/voyage';
import {
  formatDistance,
  formatSpeed,
  formatWaveHeight,
  type UnitPreferences,
} from '../utils/units';

interface VoyagePlannerPageProps {
  form: PlannerFormState;
  onChangeForm: (next: PlannerFormState) => void;
  weatherRouting: WeatherRoutingConfig;
  onChangeWeatherRouting: (next: WeatherRoutingConfig) => void;
  onResetForm: () => void;
  onSubmitPrediction: () => Promise<void>;
  submitting: boolean;
  error: string | null;
  units: UnitPreferences;
}

function sliderTrackStyle(value: number, min: number, max: number): CSSProperties {
  const ratio = Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100));
  return {
    background: `linear-gradient(to right, #0F4C81 0%, #0F4C81 ${ratio}%, #E2E8F0 ${ratio}%, #E2E8F0 100%)`,
  };
}

export function VoyagePlannerPage({
  form,
  onChangeForm,
  weatherRouting,
  onChangeWeatherRouting,
  onResetForm,
  onSubmitPrediction,
  submitting,
  error,
  units,
}: VoyagePlannerPageProps) {
  const destOptions = PORTS.filter((p) => p !== form.origin);
  const distanceNm = getRouteDistanceNm(form.origin, form.destination);
  const theoreticalSailing =
    form.vessel_speed_knots > 0 ? distanceNm / form.vessel_speed_knots : 0;

  const isValid =
    form.origin !== form.destination &&
    distanceNm > 0 &&
    form.vessel_speed_knots >= INPUT_RANGES.vessel_speed_knots.min &&
    form.vessel_speed_knots <= INPUT_RANGES.vessel_speed_knots.max;

  const handleOriginChange = (nextOrigin: PortName) => {
    const validDest =
      form.destination === nextOrigin
        ? PORTS.find((p) => p !== nextOrigin) ?? INPUT_DEFAULTS.destination
        : form.destination;
    onChangeForm({ ...form, origin: nextOrigin, destination: validDest });
  };

  return (
    <div className="space-y-5 pb-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* SECTION A — VOYAGE INFORMATION */}
        <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="mb-4 flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#0F4C81]">
              <Compass className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Section A — Voyage Information
              </h2>
              <p className="text-xs text-slate-500">
                Corridor ports and vessel class supported by the model
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="origin-port"
                className="mb-1.5 block text-xs font-medium text-slate-600"
                title="Departure port within the Tanger Med - Casablanca - Dakar network"
              >
                Origin Port
              </label>
              <select
                id="origin-port"
                value={form.origin}
                onChange={(e) => handleOriginChange(e.target.value as PortName)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F4C81] focus:outline-none"
              >
                {PORTS.map((port) => (
                  <option key={port} value={port}>
                    {port}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="destination-port"
                className="mb-1.5 block text-xs font-medium text-slate-600"
                title="Destination port (must differ from Origin Port)"
              >
                Destination Port
              </label>
              <select
                id="destination-port"
                value={form.destination}
                onChange={(e) =>
                  onChangeForm({ ...form, destination: e.target.value as PortName })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F4C81] focus:outline-none"
              >
                {destOptions.map((port) => (
                  <option key={port} value={port}>
                    {port}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="vessel-type"
                className="mb-1.5 block text-xs font-medium text-slate-600"
                title="Commercial vessel category used during XGBoost training"
              >
                Vessel Type
              </label>
              <select
                id="vessel-type"
                value={form.vessel_type}
                onChange={(e) =>
                  onChangeForm({ ...form, vessel_type: e.target.value as VesselType })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F4C81] focus:outline-none"
              >
                {VESSEL_TYPES.map((vt) => (
                  <option key={vt} value={vt}>
                    {vt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50/80 p-3 text-xs">
            <div>
              <span className="text-slate-500">Corridor Distance</span>
              <div className="mt-0.5 font-semibold tabular-nums text-slate-900">
                {formatDistance(distanceNm, units.distance)}
              </div>
            </div>
            <div>
              <span className="text-slate-500">Selected Corridor</span>
              <div className="mt-0.5 flex items-center gap-1 font-semibold text-[#0F4C81]">
                <span>{form.origin}</span>
                <ArrowRight className="h-3 w-3" />
                <span>{form.destination}</span>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION B — VESSEL PERFORMANCE */}
        <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="mb-4 flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
              <Gauge className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Section B — Vessel Performance
              </h2>
              <p className="text-xs text-slate-500">
                Cruising speed determining base sailing duration
              </p>
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <label
                htmlFor="vessel-speed"
                className="text-xs font-medium text-slate-600"
                title="Planned cruising speed (12.0 to 22.0 kn)"
              >
                Vessel Speed
              </label>
              <span className="rounded-md bg-[#EFF6FF] px-2.5 py-0.5 text-xs font-semibold tabular-nums text-[#0F4C81]">
                {formatSpeed(form.vessel_speed_knots, units.speed)}
              </span>
            </div>
            <input
              id="vessel-speed"
              type="range"
              min={INPUT_RANGES.vessel_speed_knots.min}
              max={INPUT_RANGES.vessel_speed_knots.max}
              step={INPUT_RANGES.vessel_speed_knots.step}
              value={form.vessel_speed_knots}
              style={sliderTrackStyle(
                form.vessel_speed_knots,
                INPUT_RANGES.vessel_speed_knots.min,
                INPUT_RANGES.vessel_speed_knots.max,
              )}
              onChange={(e) =>
                onChangeForm({ ...form, vessel_speed_knots: Number(e.target.value) })
              }
              className="od-slider"
            />
            <div className="mt-1 flex justify-between text-[11px] tabular-nums text-slate-500">
              <span>{formatSpeed(12.0, units.speed)}</span>
              <span>{formatSpeed(17.0, units.speed)}</span>
              <span>{formatSpeed(22.0, units.speed)}</span>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50/80 p-3 text-xs">
            <div>
              <span className="text-slate-500">Theoretical Sailing Time</span>
              <div className="mt-0.5 font-semibold tabular-nums text-slate-900">
                {theoreticalSailing.toFixed(2)} hours
              </div>
            </div>
            <div>
              <span className="text-slate-500">ETA Formula</span>
              <div className="mt-0.5 font-mono text-[11px] text-slate-600">
                distance_nm / speed
              </div>
            </div>
          </div>
        </section>

        {/* SECTION C — ENVIRONMENTAL CONDITIONS */}
        <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="mb-4 flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#0F4C81]">
              <Wind className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Section C — Environmental Conditions
              </h2>
              <p className="text-xs text-slate-500">
                Forecasted marine wind and wave conditions along the route
              </p>
            </div>
          </div>

          <div className="space-y-5">
            <div>
              <div className="mb-2 flex items-center justify-between">
                <label
                  htmlFor="wind-speed"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600"
                  title="Sustained marine wind speed (0.0 to 50.0 kn)"
                >
                  <Wind className="h-3.5 w-3.5 text-slate-400" />
                  Wind Speed
                </label>
                <span className="rounded-md bg-slate-100 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-slate-900">
                  {formatSpeed(form.wind_speed_knots, units.speed)}
                </span>
              </div>
              <input
                id="wind-speed"
                type="range"
                min={INPUT_RANGES.wind_speed_knots.min}
                max={INPUT_RANGES.wind_speed_knots.max}
                step={INPUT_RANGES.wind_speed_knots.step}
                value={form.wind_speed_knots}
                style={sliderTrackStyle(
                  form.wind_speed_knots,
                  INPUT_RANGES.wind_speed_knots.min,
                  INPUT_RANGES.wind_speed_knots.max,
                )}
                onChange={(e) =>
                  onChangeForm({ ...form, wind_speed_knots: Number(e.target.value) })
                }
                className="od-slider"
              />
              <div className="mt-1 flex justify-between text-[11px] tabular-nums text-slate-500">
                <span>{formatSpeed(0.0, units.speed)}</span>
                <span>{formatSpeed(25.0, units.speed)}</span>
                <span>{formatSpeed(50.0, units.speed)}</span>
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <label
                  htmlFor="wave-height"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600"
                  title="Significant wave height (0.1 to 5.0 m)"
                >
                  <Waves className="h-3.5 w-3.5 text-slate-400" />
                  Wave Height
                </label>
                <span className="rounded-md bg-slate-100 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-slate-900">
                  {formatWaveHeight(form.wave_height_m, units.wave)}
                </span>
              </div>
              <input
                id="wave-height"
                type="range"
                min={INPUT_RANGES.wave_height_m.min}
                max={INPUT_RANGES.wave_height_m.max}
                step={INPUT_RANGES.wave_height_m.step}
                value={form.wave_height_m}
                style={sliderTrackStyle(
                  form.wave_height_m,
                  INPUT_RANGES.wave_height_m.min,
                  INPUT_RANGES.wave_height_m.max,
                )}
                onChange={(e) =>
                  onChangeForm({ ...form, wave_height_m: Number(e.target.value) })
                }
                className="od-slider"
              />
              <div className="mt-1 flex justify-between text-[11px] tabular-nums text-slate-500">
                <span>{formatWaveHeight(0.1, units.wave)}</span>
                <span>{formatWaveHeight(2.5, units.wave)}</span>
                <span>{formatWaveHeight(5.0, units.wave)}</span>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION D — PORT CONDITIONS */}
        <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="mb-4 flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
              <Anchor className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Section D — Port Conditions
              </h2>
              <p className="text-xs text-slate-500">
                Expected berth & terminal congestion at {form.destination}
              </p>
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <label
                htmlFor="port-congestion"
                className="text-xs font-medium text-slate-600"
                title="Normalized port congestion index from 0.00 (clear) to 1.00 (congested)"
              >
                Port Congestion
              </label>
              <span className="rounded-md bg-slate-100 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-slate-900">
                {form.port_congestion_level.toFixed(2)} ({Math.round(form.port_congestion_level * 100)}%)
              </span>
            </div>
            <input
              id="port-congestion"
              type="range"
              min={INPUT_RANGES.port_congestion_level.min}
              max={INPUT_RANGES.port_congestion_level.max}
              step={INPUT_RANGES.port_congestion_level.step}
              value={form.port_congestion_level}
              style={sliderTrackStyle(
                form.port_congestion_level,
                INPUT_RANGES.port_congestion_level.min,
                INPUT_RANGES.port_congestion_level.max,
              )}
              onChange={(e) =>
                onChangeForm({ ...form, port_congestion_level: Number(e.target.value) })
              }
              className="od-slider"
            />
            <div className="mt-1 flex justify-between text-[11px] tabular-nums text-slate-500">
              <span>0.00 (Clear)</span>
              <span>0.50 (Moderate)</span>
              <span>1.00 (Severe)</span>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50/80 p-3 text-xs">
            <div>
              <span className="text-slate-500">Congestion Tier</span>
              <div className="mt-0.5 font-semibold text-slate-900">
                {form.port_congestion_level < 0.35
                  ? 'Low'
                  : form.port_congestion_level < 0.7
                    ? 'Moderate'
                    : 'High'}
              </div>
            </div>
            <div>
              <span className="text-slate-500">Selected Vessel</span>
              <div className="mt-0.5 inline-flex items-center gap-1.5 font-semibold text-slate-900">
                <Ship className="h-3.5 w-3.5 text-[#0F4C81]" />
                {form.vessel_type}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Weather Routing Scenario Toggle */}
      <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
              <Route className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Weather Routing Comparison (What-If)
              </h2>
              <p className="text-xs text-slate-500">
                Compare your standard conditions against a weather-avoidance sea-state profile
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={weatherRouting.enabled}
            onClick={() =>
              onChangeWeatherRouting({
                ...weatherRouting,
                enabled: !weatherRouting.enabled,
              })
            }
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
              weatherRouting.enabled ? 'bg-[#0F4C81]' : 'bg-slate-200 ring-1 ring-slate-300'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                weatherRouting.enabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {weatherRouting.enabled && (
          <div className="mt-4 space-y-4 border-t border-slate-200 pt-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
              <div>
                <div className="mb-1.5 flex justify-between text-xs">
                  <span className="text-slate-600">Detour Distance Uplift</span>
                  <span className="font-semibold tabular-nums text-emerald-700">
                    +{weatherRouting.detour_percent}% ({formatDistance(distanceNm * (1 + weatherRouting.detour_percent / 100), units.distance)})
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={25}
                  step={1}
                  value={weatherRouting.detour_percent}
                  style={sliderTrackStyle(weatherRouting.detour_percent, 0, 25)}
                  onChange={(e) =>
                    onChangeWeatherRouting({
                      ...weatherRouting,
                      detour_percent: Number(e.target.value),
                    })
                  }
                  className="od-slider"
                />
                <div className="mt-1 flex justify-between text-[11px] tabular-nums text-slate-500">
                  <span>0% (Direct)</span>
                  <span>+12%</span>
                  <span>+25% (Detour)</span>
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex justify-between text-xs">
                  <span className="text-slate-600">Routed Cruising Speed</span>
                  <span className="font-semibold tabular-nums text-[#0F4C81]">
                    {formatSpeed(weatherRouting.vessel_speed_knots, units.speed)}
                  </span>
                </div>
                <input
                  type="range"
                  min={INPUT_RANGES.vessel_speed_knots.min}
                  max={INPUT_RANGES.vessel_speed_knots.max}
                  step={INPUT_RANGES.vessel_speed_knots.step}
                  value={weatherRouting.vessel_speed_knots}
                  style={sliderTrackStyle(
                    weatherRouting.vessel_speed_knots,
                    INPUT_RANGES.vessel_speed_knots.min,
                    INPUT_RANGES.vessel_speed_knots.max,
                  )}
                  onChange={(e) =>
                    onChangeWeatherRouting({
                      ...weatherRouting,
                      vessel_speed_knots: Number(e.target.value),
                    })
                  }
                  className="od-slider"
                />
                <div className="mt-1 flex justify-between text-[11px] tabular-nums text-slate-500">
                  <span>{formatSpeed(12.0, units.speed)}</span>
                  <span>{formatSpeed(17.0, units.speed)}</span>
                  <span>{formatSpeed(22.0, units.speed)}</span>
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex justify-between text-xs">
                  <span className="text-slate-600">Mitigated Wind Speed</span>
                  <span className="font-semibold tabular-nums text-slate-900">
                    {formatSpeed(weatherRouting.wind_speed_knots, units.speed)}
                  </span>
                </div>
                <input
                  type="range"
                  min={INPUT_RANGES.wind_speed_knots.min}
                  max={INPUT_RANGES.wind_speed_knots.max}
                  step={INPUT_RANGES.wind_speed_knots.step}
                  value={weatherRouting.wind_speed_knots}
                  style={sliderTrackStyle(
                    weatherRouting.wind_speed_knots,
                    INPUT_RANGES.wind_speed_knots.min,
                    INPUT_RANGES.wind_speed_knots.max,
                  )}
                  onChange={(e) =>
                    onChangeWeatherRouting({
                      ...weatherRouting,
                      wind_speed_knots: Number(e.target.value),
                    })
                  }
                  className="od-slider"
                />
                <div className="mt-1 flex justify-between text-[11px] tabular-nums text-slate-500">
                  <span>{formatSpeed(0.0, units.speed)}</span>
                  <span>{formatSpeed(25.0, units.speed)}</span>
                  <span>{formatSpeed(50.0, units.speed)}</span>
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex justify-between text-xs">
                  <span className="text-slate-600">Mitigated Wave Height</span>
                  <span className="font-semibold tabular-nums text-slate-900">
                    {formatWaveHeight(weatherRouting.wave_height_m, units.wave)}
                  </span>
                </div>
                <input
                  type="range"
                  min={INPUT_RANGES.wave_height_m.min}
                  max={INPUT_RANGES.wave_height_m.max}
                  step={INPUT_RANGES.wave_height_m.step}
                  value={weatherRouting.wave_height_m}
                  style={sliderTrackStyle(
                    weatherRouting.wave_height_m,
                    INPUT_RANGES.wave_height_m.min,
                    INPUT_RANGES.wave_height_m.max,
                  )}
                  onChange={(e) =>
                    onChangeWeatherRouting({
                      ...weatherRouting,
                      wave_height_m: Number(e.target.value),
                    })
                  }
                  className="od-slider"
                />
                <div className="mt-1 flex justify-between text-[11px] tabular-nums text-slate-500">
                  <span>{formatWaveHeight(0.1, units.wave)}</span>
                  <span>{formatWaveHeight(2.5, units.wave)}</span>
                  <span>{formatWaveHeight(5.0, units.wave)}</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50/80 p-3 text-xs sm:grid-cols-2">
              <div>
                <span className="text-slate-500">Standard Route</span>
                <div className="mt-0.5 font-semibold tabular-nums text-slate-900">
                  {formatDistance(distanceNm, units.distance)} · {theoreticalSailing.toFixed(2)} h base transit ·{' '}
                  {formatSpeed(form.wind_speed_knots, units.speed)} wind
                </div>
              </div>
              <div>
                <span className="text-slate-500">Weather-Avoidance Detour</span>
                <div className="mt-0.5 font-semibold tabular-nums text-emerald-700">
                  {formatDistance(distanceNm * (1 + weatherRouting.detour_percent / 100), units.distance)} ·{' '}
                  {((distanceNm * (1 + weatherRouting.detour_percent / 100)) / weatherRouting.vessel_speed_knots).toFixed(2)} h base transit ·{' '}
                  {formatSpeed(weatherRouting.wind_speed_knots, units.speed)} wind
                </div>
              </div>
            </div>

            <p className="text-[11px] text-slate-500">
              When you click <strong className="text-slate-900">Generate AI Prediction</strong>, both the standard route and weather-avoidance scenario are evaluated (using corridor distance {formatDistance(distanceNm, units.distance)} for model inference, then adjusting transit duration for the +{weatherRouting.detour_percent}% detour) so you can compare total arrival times side-by-side.
            </p>
          </div>
        )}
      </section>

      {/* Sticky Bottom Action Bar */}
      <div className="sticky bottom-0 z-10 rounded-xl border border-slate-200 bg-white/95 p-4 shadow-lg backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-600">
            <span className="font-semibold text-slate-900">
              {form.origin} → {form.destination}
            </span>{' '}
            · {form.vessel_type} · {formatSpeed(form.vessel_speed_knots, units.speed)}
            {weatherRouting.enabled && (
              <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-600/20">
                + Weather Routing Compare
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onResetForm}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5 text-slate-500" />
              <span>Reset Configuration</span>
            </button>

            <button
              type="button"
              onClick={onSubmitPrediction}
              disabled={!isValid || submitting}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0F4C81] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#163A5F] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Compass className="h-4 w-4" />
              )}
              <span>{submitting ? 'Predicting...' : 'Generate AI Prediction'}</span>
            </button>
          </div>
        </div>

        {error && (
          <div className="mt-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-700">
            {error}
          </div>
        )}
      </div>
    </div>
  );
}
