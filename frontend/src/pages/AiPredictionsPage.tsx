import { useEffect, useState, type CSSProperties } from 'react';
import {
  Clock,
  Download,
  FileText,
  Loader2,
  Route,
  ShieldAlert,
  Sliders,
  Sparkles,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptyState } from '../components/EmptyState';
import { KpiCard } from '../components/KpiCard';
import { StatusBadge } from '../components/StatusBadge';
import {
  buildVoyagePayload,
  classifyDelay,
  FEATURE_LABELS,
  INPUT_RANGES,
  VESSEL_TYPES,
} from '../config/contract';
import type {
  PageId,
  PlannerFormState,
  PredictionRecord,
  VesselType,
  WhatIfResult,
} from '../types/voyage';
import {
  formatDistance,
  formatSpeed,
  formatWaveHeight,
  type UnitPreferences,
} from '../utils/units';

interface AiPredictionsPageProps {
  prediction: PredictionRecord | null;
  whatIfResult: WhatIfResult | null;
  runningWhatIf: boolean;
  whatIfError: string | null;
  onRunWhatIf: (form: PlannerFormState) => Promise<void>;
  units: UnitPreferences;
  onNavigate: (page: PageId) => void;
}

function sliderTrackStyle(value: number, min: number, max: number): CSSProperties {
  const ratio = Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100));
  return {
    background: `linear-gradient(to right, #0F4C81 0%, #0F4C81 ${ratio}%, #E2E8F0 ${ratio}%, #E2E8F0 100%)`,
  };
}

const TOOLTIP_STYLE = {
  backgroundColor: '#FFFFFF',
  border: '1px solid #E2E8F0',
  borderRadius: '8px',
  fontSize: '12px',
  color: '#0F172A',
  boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
};

function triggerDownload(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function AiPredictionsPage({
  prediction,
  whatIfResult,
  runningWhatIf,
  whatIfError,
  onRunWhatIf,
  units,
  onNavigate,
}: AiPredictionsPageProps) {
  const [simForm, setSimForm] = useState<PlannerFormState | null>(null);

  useEffect(() => {
    if (prediction) {
      setSimForm({
        origin: prediction.payload.origin,
        destination: prediction.payload.destination,
        vessel_type: prediction.payload.vessel_type,
        vessel_speed_knots: prediction.payload.vessel_speed_knots,
        wind_speed_knots: prediction.payload.wind_speed_knots,
        wave_height_m: prediction.payload.wave_height_m,
        port_congestion_level: prediction.payload.port_congestion_level,
      });
    }
  }, [prediction?.runId]);

  if (!prediction || !simForm) {
    return (
      <div className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <EmptyState
          title="No AI Prediction Generated Yet"
          description="Configure a voyage in Voyage Planner and click 'Generate AI Prediction' to inspect model outputs, factor weights, explanations, and What-If simulations."
          action={
            <button
              type="button"
              onClick={() => onNavigate('planner')}
              className="rounded-lg bg-[#0F4C81] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#163A5F]"
            >
              Go to Voyage Planner
            </button>
          }
        />
      </div>
    );
  }

  const { payload } = prediction;
  const status = classifyDelay(prediction.predictedDelayHours);
  const factorChartData = [...prediction.factors]
    .sort((a, b) => Math.abs(b.contribution_hours ?? b.importance) - Math.abs(a.contribution_hours ?? a.importance))
    .reverse()
    .map((f) => ({
      name: FEATURE_LABELS[f.feature] ?? f.feature,
      contribution: Number((f.contribution_hours ?? 0).toFixed(3)),
      importance: Number(f.importance.toFixed(4)),
      value: f.value,
      direction: f.direction ?? 'neutral',
    }));

  const hasShap = prediction.factors.some((f) => typeof f.contribution_hours === 'number');

  const topFactorLabels = prediction.factors
    .slice(0, 3)
    .map((f) => FEATURE_LABELS[f.feature] ?? f.feature);

  const exportJson = () => {
    triggerDownload(
      `oceandelay_${prediction.runId}.json`,
      JSON.stringify(prediction, null, 2),
      'application/json',
    );
  };

  const exportCsv = () => {
    const header = [
      'run_id',
      'timestamp',
      'origin',
      'destination',
      'distance_nm',
      'vessel_type',
      'vessel_speed_knots',
      'wind_speed_knots',
      'wave_height_m',
      'port_congestion_level',
      'sailing_hours',
      'predicted_delay_hours',
      'eta_hours',
      'explanation',
    ].join(',');
    const values = [
      prediction.runId,
      `"${prediction.timestamp}"`,
      `"${payload.origin}"`,
      `"${payload.destination}"`,
      payload.distance_nm,
      `"${payload.vessel_type}"`,
      payload.vessel_speed_knots,
      payload.wind_speed_knots,
      payload.wave_height_m,
      payload.port_congestion_level,
      prediction.sailingHours,
      prediction.predictedDelayHours,
      prediction.etaHours,
      `"${prediction.explanation.replace(/"/g, '""')}"`,
    ].join(',');
    triggerDownload(`oceandelay_${prediction.runId}.csv`, `${header}\n${values}\n`, 'text/csv');
  };

  const activeWhatIf =
    whatIfResult && whatIfResult.baselineRunId === prediction.runId ? whatIfResult : null;

  const comparisonChartData = activeWhatIf
    ? [
        {
          metric: 'Predicted Delay (h)',
          Baseline: Number(prediction.predictedDelayHours.toFixed(2)),
          Scenario: Number(activeWhatIf.predictedDelayHours.toFixed(2)),
        },
        {
          metric: 'Total ETA (h)',
          Baseline: Number(prediction.etaHours.toFixed(2)),
          Scenario: Number(activeWhatIf.etaHours.toFixed(2)),
        },
      ]
    : [];

  return (
    <div className="space-y-5">
      {/* A. PREDICTION SUMMARY */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              A. Prediction Summary ({prediction.runId})
            </h2>
            <p className="text-xs text-slate-500">
              Generated at {prediction.timestamp}
            </p>
          </div>
          <StatusBadge delayHours={prediction.predictedDelayHours} />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard
            label="Predicted Delay"
            value={`${prediction.predictedDelayHours.toFixed(2)} h`}
            subtext={`~${Math.round(prediction.predictedDelayHours * 60)} min above base transit`}
            accent={status.tone}
            icon={<Clock className="h-4 w-4" />}
          />
          <KpiCard
            label="Total ETA"
            value={`${prediction.etaHours.toFixed(2)} h`}
            subtext={`Sailing ${prediction.sailingHours.toFixed(2)}h + Delay ${prediction.predictedDelayHours.toFixed(2)}h`}
            accent="cyan"
          />
          <KpiCard
            label="Prediction Status"
            value={status.label}
            subtext="Operational tier (<2h / 2-6h / >6h)"
            accent={status.tone}
          />
          <KpiCard
            label="Prediction Interval (P10–P90)"
            value={
              prediction.predictionInterval
                ? `${prediction.predictionInterval.p10_delay_hours.toFixed(2)} – ${prediction.predictionInterval.p90_delay_hours.toFixed(2)} h`
                : 'Unavailable'
            }
            subtext={
              prediction.predictionInterval
                ? `Median P50: ${prediction.predictionInterval.p50_delay_hours.toFixed(2)} h · ${(prediction.predictionInterval.empirical_coverage * 100).toFixed(1)}% held-out coverage (80% nominal)`
                : 'Quantile models not loaded'
            }
            accent="cyan"
            icon={<ShieldAlert className="h-4 w-4" />}
          />
        </div>
      </section>

      {/* B. ROUTE SUMMARY */}
      <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="mb-3">
          <h2 className="text-sm font-semibold text-slate-900">B. Route & Input Summary</h2>
          <p className="text-xs text-slate-500">
            Verified VoyageInput parameters sent to the prediction pipeline
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
          {[
            ['Origin', payload.origin],
            ['Destination', payload.destination],
            ['Distance', formatDistance(payload.distance_nm, units.distance)],
            ['Vessel Type', payload.vessel_type],
            ['Speed', formatSpeed(payload.vessel_speed_knots, units.speed)],
            ['Wind Speed', formatSpeed(payload.wind_speed_knots, units.speed)],
            ['Wave Height', formatWaveHeight(payload.wave_height_m, units.wave)],
            ['Congestion', payload.port_congestion_level.toFixed(2)],
          ].map(([k, v]) => (
            <div
              key={k}
              className="rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2.5"
            >
              <div className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
                {k}
              </div>
              <div className="mt-1 truncate text-sm font-semibold tabular-nums text-slate-900">
                {v}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* C. DELAY FACTOR ANALYSIS & D. AI EXPLANATION */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] lg:col-span-7">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-slate-900">
              C. Local Delay Drivers ({prediction.xaiMethod ?? 'XGBoost TreeSHAP'})
            </h2>
            <p className="text-xs text-slate-500">
              {hasShap
                ? `Per-prediction TreeSHAP contributions in hours relative to baseline (${(prediction.baseValueHours ?? 0).toFixed(2)} h)`
                : 'Top non-zero XGBoost feature importances paired with voyage values'}
            </p>
          </div>

          {factorChartData.length > 0 ? (
            <div className="space-y-4">
              <div className="h-[210px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={factorChartData}
                    layout="vertical"
                    margin={{ top: 4, right: 24, bottom: 4, left: 20 }}
                  >
                    <CartesianGrid stroke="#E2E8F0" horizontal={false} />
                    <XAxis
                      type="number"
                      tick={{ fill: '#64748B', fontSize: 11 }}
                      unit={hasShap ? 'h' : ''}
                      stroke="#CBD5E1"
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={155}
                      tick={{ fill: '#0F172A', fontSize: 11 }}
                      stroke="#CBD5E1"
                    />
                    <Tooltip
                      contentStyle={TOOLTIP_STYLE}
                      formatter={(val: number) => [
                        hasShap ? `${val >= 0 ? '+' : ''}${Number(val).toFixed(3)} hours` : Number(val).toFixed(4),
                        hasShap ? 'TreeSHAP Contribution' : 'Model Importance',
                      ]}
                    />
                    <Bar
                      dataKey={hasShap ? 'contribution' : 'importance'}
                      name={hasShap ? 'Contribution (h)' : 'Model Importance'}
                      fill="#0F4C81"
                      radius={[0, 4, 4, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="space-y-2">
                {prediction.factors.slice(0, 3).map((f, idx) => {
                  const label = FEATURE_LABELS[f.feature] ?? f.feature;
                  const contrib = f.contribution_hours;
                  const dir = f.direction ?? 'neutral';
                  const dirText =
                    dir === 'increases'
                      ? 'Increases predicted delay'
                      : dir === 'decreases'
                        ? 'Decreases predicted delay'
                        : 'Minimal impact on delay';
                  return (
                    <div
                      key={f.feature}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-semibold text-slate-900">
                          Driver {idx + 1} — {label}
                        </span>
                        <div className="text-[11px] text-slate-500">
                          Input Value: <strong className="text-slate-700">{f.value.toFixed(3)}</strong> · {dirText}
                        </div>
                      </div>
                      <div className="text-right tabular-nums">
                        {typeof contrib === 'number' && (
                          <div
                            className={`font-semibold ${
                              contrib > 0.02
                                ? 'text-rose-700'
                                : contrib < -0.02
                                  ? 'text-emerald-700'
                                  : 'text-slate-700'
                            }`}
                          >
                            {contrib >= 0 ? '+' : ''}
                            {contrib.toFixed(3)} h
                          </div>
                        )}
                        <div className="text-[10.5px] text-slate-500">
                          Global gain: {f.importance.toFixed(4)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="py-2 pr-3 font-semibold">Rank</th>
                      <th className="py-2 pr-3 font-semibold">Feature</th>
                      <th className="py-2 pr-3 text-right font-semibold">TreeSHAP (h)</th>
                      <th className="py-2 pr-3 text-right font-semibold">Global Gain</th>
                      <th className="py-2 text-right font-semibold">Input Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {prediction.factors.map((f, idx) => (
                      <tr key={f.feature}>
                        <td className="py-2 pr-3 text-slate-500">#{idx + 1}</td>
                        <td className="py-2 pr-3 font-medium text-slate-900">
                          {FEATURE_LABELS[f.feature] ?? f.feature}
                        </td>
                        <td className="py-2 pr-3 text-right font-semibold text-[#0F4C81]">
                          {typeof f.contribution_hours === 'number'
                            ? `${f.contribution_hours >= 0 ? '+' : ''}${f.contribution_hours.toFixed(3)} h`
                            : '—'}
                        </td>
                        <td className="py-2 pr-3 text-right text-slate-600">
                          {f.importance.toFixed(4)}
                        </td>
                        <td className="py-2 text-right text-slate-800">
                          {f.value.toFixed(3)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <EmptyState
              title="No Factor Weights Returned"
              description="The /explain endpoint did not return non-zero feature importances for this run."
            />
          )}
        </section>

        <section className="flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] lg:col-span-5">
          <div>
            <div className="mb-4 flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#0F4C81]" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900">D. AI Explanation</h2>
                <p className="text-xs text-slate-500">
                  {prediction.explanationEngine ?? 'Local Explainability Engine (TreeSHAP)'}
                </p>
              </div>
            </div>

            <div className="rounded-lg border-l-2 border-[#0F4C81] bg-[#EFF6FF]/60 p-4">
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#0F4C81]">
                Model Summary
              </div>
              <p className="text-sm leading-relaxed text-slate-800">
                {prediction.explanation || 'No explanation text returned.'}
              </p>
            </div>

            <div className="mt-4 space-y-2.5 text-xs leading-relaxed text-slate-600">
              <p>
                <strong className="text-slate-900">Predicted Delay Interpretation:</strong>{' '}
                The model projects{' '}
                <span className="font-semibold text-slate-900">
                  {prediction.predictedDelayHours.toFixed(2)} hours
                </span>{' '}
                of delay over the baseline transit of {prediction.sailingHours.toFixed(2)} hours.
              </p>
              <p>
                <strong className="text-slate-900">Influential Features:</strong>{' '}
                {topFactorLabels.length > 0 ? topFactorLabels.join(', ') : 'None reported'}.
              </p>
              <p>
                <strong className="text-slate-900">Total ETA Calculation:</strong>{' '}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-[#0F4C81]">
                  {payload.distance_nm} / {payload.vessel_speed_knots} +{' '}
                  {prediction.predictedDelayHours.toFixed(2)} = {prediction.etaHours.toFixed(2)} h
                </code>
              </p>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap gap-2 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={exportJson}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export JSON</span>
            </button>
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#0F4C81] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#163A5F]"
            >
              <FileText className="h-3.5 w-3.5" />
              <span>PDF Report</span>
            </button>
          </div>
        </section>
      </div>

      {/* WEATHER ROUTING COMPARISON (WHEN ENABLED IN VOYAGE PLANNER) */}
      {prediction.weatherRouting && (
        <section className="rounded-xl border border-emerald-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          {(() => {
            const wr = prediction.weatherRouting;
            const etaDelta = wr.etaHours - prediction.etaHours;
            const delayDelta = wr.predictedDelayHours - prediction.predictedDelayHours;
            const isFaster = etaDelta < 0;
            const wrChartData = [
              {
                metric: 'Sailing Time (h)',
                Standard: Number(prediction.sailingHours.toFixed(2)),
                'Weather-Routed': Number(wr.sailingHours.toFixed(2)),
              },
              {
                metric: 'Predicted Delay (h)',
                Standard: Number(prediction.predictedDelayHours.toFixed(2)),
                'Weather-Routed': Number(wr.predictedDelayHours.toFixed(2)),
              },
              {
                metric: 'Total ETA (h)',
                Standard: Number(prediction.etaHours.toFixed(2)),
                'Weather-Routed': Number(wr.etaHours.toFixed(2)),
              },
            ];
            return (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                      <Route className="h-4 w-4" />
                    </div>
                    <div>
                      <h2 className="text-sm font-semibold text-slate-900">
                        Weather Routing Comparison — Standard vs Avoidance Detour
                      </h2>
                      <p className="text-xs text-slate-500">
                        Comparing direct corridor vs +{wr.detourPercent}% weather-avoidance route ({formatSpeed(wr.windSpeedKnots, units.speed)} wind, {formatWaveHeight(wr.waveHeightM, units.wave)} wave)
                      </p>
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold ring-1 ${
                      isFaster
                        ? 'bg-emerald-50 text-emerald-700 ring-emerald-600/20'
                        : 'bg-amber-50 text-amber-700 ring-amber-600/20'
                    }`}
                  >
                    {isFaster
                      ? `Weather Route Faster by ${Math.abs(etaDelta).toFixed(2)} h`
                      : `Weather Route +${etaDelta.toFixed(2)} h Slower`}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-6">
                    <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-4 text-xs">
                      <div className="mb-2 font-semibold uppercase tracking-wider text-slate-500">
                        Standard Direct Route
                      </div>
                      <dl className="space-y-1.5 tabular-nums">
                        <div className="flex justify-between">
                          <dt className="text-slate-500">Distance</dt>
                          <dd className="font-medium text-slate-900">
                            {formatDistance(payload.distance_nm, units.distance)}
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-slate-500">Sailing Time</dt>
                          <dd className="font-medium text-slate-900">
                            {prediction.sailingHours.toFixed(2)} h
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-slate-500">Predicted Delay</dt>
                          <dd className="font-medium text-slate-900">
                            {prediction.predictedDelayHours.toFixed(2)} h
                          </dd>
                        </div>
                        <div className="flex justify-between border-t border-slate-200 pt-1.5">
                          <dt className="font-semibold text-slate-600">Total ETA</dt>
                          <dd className="font-semibold text-[#0F4C81]">
                            {prediction.etaHours.toFixed(2)} h
                          </dd>
                        </div>
                      </dl>
                    </div>

                    <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-4 text-xs">
                      <div className="mb-2 font-semibold uppercase tracking-wider text-emerald-700">
                        Weather-Routed (+{wr.detourPercent}% Distance)
                      </div>
                      <dl className="space-y-1.5 tabular-nums">
                        <div className="flex justify-between">
                          <dt className="text-slate-600">Distance</dt>
                          <dd className="font-medium text-slate-900">
                            {formatDistance(wr.routedDistanceNm, units.distance)}
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-slate-600">Sailing Time</dt>
                          <dd className="font-medium text-slate-900">
                            {wr.sailingHours.toFixed(2)} h
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-slate-600">Predicted Delay</dt>
                          <dd className="font-medium text-emerald-700">
                            {wr.predictedDelayHours.toFixed(2)} h ({delayDelta >= 0 ? '+' : ''}
                            {delayDelta.toFixed(2)} h)
                          </dd>
                        </div>
                        <div className="flex justify-between border-t border-emerald-200 pt-1.5">
                          <dt className="font-semibold text-slate-700">Total ETA</dt>
                          <dd className="font-semibold text-emerald-700">
                            {wr.etaHours.toFixed(2)} h ({etaDelta >= 0 ? '+' : ''}
                            {etaDelta.toFixed(2)} h)
                          </dd>
                        </div>
                      </dl>
                    </div>
                  </div>

                  <div className="h-[200px] rounded-lg border border-slate-200 bg-slate-50/60 p-3 lg:col-span-6">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={wrChartData} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
                        <CartesianGrid stroke="#E2E8F0" vertical={false} />
                        <XAxis dataKey="metric" tick={{ fill: '#64748B', fontSize: 11 }} stroke="#CBD5E1" />
                        <YAxis tick={{ fill: '#64748B', fontSize: 11 }} stroke="#CBD5E1" unit="h" />
                        <Tooltip
                          contentStyle={TOOLTIP_STYLE}
                          formatter={(value: number, name: string) => [`${Number(value).toFixed(2)} hours`, name]}
                        />
                        <Legend wrapperStyle={{ fontSize: '11px', color: '#475569' }} />
                        <Bar dataKey="Standard" fill="#0F4C81" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="Weather-Routed" fill="#059669" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            );
          })()}
        </section>
      )}

      {/* WHAT-IF SCENARIO ANALYSIS */}
      <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#0F4C81]">
              <Sliders className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                What-If Scenario Analysis
              </h2>
              <p className="text-xs text-slate-500">
                Test alternative speed, weather, or congestion conditions (baseline remains unchanged)
              </p>
            </div>
          </div>
          <span className="rounded-full bg-[#EFF6FF] px-2.5 py-0.5 text-[11px] font-medium text-[#0F4C81] ring-1 ring-[#BFDBFE]">
            Scenario Comparison
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-5">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600">
              Vessel Type
            </label>
            <select
              value={simForm.vessel_type}
              onChange={(e) =>
                setSimForm({ ...simForm, vessel_type: e.target.value as VesselType })
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#0F4C81] focus:outline-none"
            >
              {VESSEL_TYPES.map((vt) => (
                <option key={vt} value={vt}>
                  {vt}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="mb-1.5 flex justify-between text-xs">
              <span className="text-slate-600">Speed</span>
              <span className="font-semibold tabular-nums text-slate-900">
                {formatSpeed(simForm.vessel_speed_knots, units.speed)}
              </span>
            </div>
            <input
              type="range"
              min={INPUT_RANGES.vessel_speed_knots.min}
              max={INPUT_RANGES.vessel_speed_knots.max}
              step={INPUT_RANGES.vessel_speed_knots.step}
              value={simForm.vessel_speed_knots}
              style={sliderTrackStyle(
                simForm.vessel_speed_knots,
                INPUT_RANGES.vessel_speed_knots.min,
                INPUT_RANGES.vessel_speed_knots.max,
              )}
              onChange={(e) =>
                setSimForm({ ...simForm, vessel_speed_knots: Number(e.target.value) })
              }
              className="od-slider mt-1"
            />
          </div>

          <div>
            <div className="mb-1.5 flex justify-between text-xs">
              <span className="text-slate-600">Wind Speed</span>
              <span className="font-semibold tabular-nums text-slate-900">
                {formatSpeed(simForm.wind_speed_knots, units.speed)}
              </span>
            </div>
            <input
              type="range"
              min={INPUT_RANGES.wind_speed_knots.min}
              max={INPUT_RANGES.wind_speed_knots.max}
              step={INPUT_RANGES.wind_speed_knots.step}
              value={simForm.wind_speed_knots}
              style={sliderTrackStyle(
                simForm.wind_speed_knots,
                INPUT_RANGES.wind_speed_knots.min,
                INPUT_RANGES.wind_speed_knots.max,
              )}
              onChange={(e) =>
                setSimForm({ ...simForm, wind_speed_knots: Number(e.target.value) })
              }
              className="od-slider mt-1"
            />
          </div>

          <div>
            <div className="mb-1.5 flex justify-between text-xs">
              <span className="text-slate-600">Wave Height</span>
              <span className="font-semibold tabular-nums text-slate-900">
                {formatWaveHeight(simForm.wave_height_m, units.wave)}
              </span>
            </div>
            <input
              type="range"
              min={INPUT_RANGES.wave_height_m.min}
              max={INPUT_RANGES.wave_height_m.max}
              step={INPUT_RANGES.wave_height_m.step}
              value={simForm.wave_height_m}
              style={sliderTrackStyle(
                simForm.wave_height_m,
                INPUT_RANGES.wave_height_m.min,
                INPUT_RANGES.wave_height_m.max,
              )}
              onChange={(e) =>
                setSimForm({ ...simForm, wave_height_m: Number(e.target.value) })
              }
              className="od-slider mt-1"
            />
          </div>

          <div>
            <div className="mb-1.5 flex justify-between text-xs">
              <span className="text-slate-600">Port Congestion</span>
              <span className="font-semibold tabular-nums text-slate-900">
                {simForm.port_congestion_level.toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min={INPUT_RANGES.port_congestion_level.min}
              max={INPUT_RANGES.port_congestion_level.max}
              step={INPUT_RANGES.port_congestion_level.step}
              value={simForm.port_congestion_level}
              style={sliderTrackStyle(
                simForm.port_congestion_level,
                INPUT_RANGES.port_congestion_level.min,
                INPUT_RANGES.port_congestion_level.max,
              )}
              onChange={(e) =>
                setSimForm({ ...simForm, port_congestion_level: Number(e.target.value) })
              }
              className="od-slider mt-1"
            />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onRunWhatIf(simForm)}
            disabled={runningWhatIf}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0F4C81] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#163A5F] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {runningWhatIf ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sliders className="h-3.5 w-3.5" />
            )}
            <span>{runningWhatIf ? 'Simulating...' : 'Run What-If Scenario'}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setSimForm({
                origin: payload.origin,
                destination: payload.destination,
                vessel_type: payload.vessel_type,
                vessel_speed_knots: payload.vessel_speed_knots,
                wind_speed_knots: payload.wind_speed_knots,
                wave_height_m: payload.wave_height_m,
                port_congestion_level: payload.port_congestion_level,
              })
            }
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
          >
            Match Baseline
          </button>

          <span className="text-[11px] text-slate-500">
            Payload preview distance: {formatDistance(buildVoyagePayload(simForm).distance_nm, units.distance)}
          </span>
        </div>

        {whatIfError && (
          <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {whatIfError}
          </div>
        )}

        {activeWhatIf && (
          <div className="mt-5 grid grid-cols-1 gap-4 border-t border-slate-200 pt-5 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-5">
              <KpiCard
                label="Simulated Delay (vs Baseline)"
                value={`${activeWhatIf.predictedDelayHours.toFixed(2)} h`}
                subtext={`Delta: ${(activeWhatIf.predictedDelayHours - prediction.predictedDelayHours) >= 0 ? '+' : ''}${(activeWhatIf.predictedDelayHours - prediction.predictedDelayHours).toFixed(2)} h (Baseline: ${prediction.predictedDelayHours.toFixed(2)} h)`}
                accent={
                  activeWhatIf.predictedDelayHours <= prediction.predictedDelayHours
                    ? 'success'
                    : 'warning'
                }
              />
              <KpiCard
                label="Simulated Total ETA (vs Baseline)"
                value={`${activeWhatIf.etaHours.toFixed(2)} h`}
                subtext={`Delta: ${(activeWhatIf.etaHours - prediction.etaHours) >= 0 ? '+' : ''}${(activeWhatIf.etaHours - prediction.etaHours).toFixed(2)} h (Sailing: ${activeWhatIf.sailingHours.toFixed(2)} h)`}
                accent="cyan"
              />
              <p className="rounded-lg border border-slate-200 bg-slate-50/80 p-3 text-xs leading-relaxed text-slate-600">
                <strong className="text-slate-900">Scenario Explanation:</strong>{' '}
                {activeWhatIf.explanation}
              </p>
            </div>

            <div className="h-[260px] rounded-lg border border-slate-200 bg-slate-50/60 p-3 lg:col-span-7">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={comparisonChartData} margin={{ top: 12, right: 16, bottom: 4, left: 0 }}>
                  <CartesianGrid stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="metric" tick={{ fill: '#64748B', fontSize: 11 }} stroke="#CBD5E1" />
                  <YAxis tick={{ fill: '#64748B', fontSize: 11 }} stroke="#CBD5E1" unit="h" />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: '11px', color: '#475569' }} />
                  <Bar dataKey="Baseline" fill="#0F4C81" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Scenario" fill="#0D9488" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
