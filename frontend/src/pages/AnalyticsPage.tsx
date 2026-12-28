import { useMemo, useState } from 'react';
import { Download, Loader2, Play } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptyState } from '../components/EmptyState';
import { KpiCard } from '../components/KpiCard';
import type {
  EvaluatedSampleRow,
  EvaluationReport,
  HistoricalVoyageRow,
  ModelMetadata,
} from '../types/voyage';

interface AnalyticsPageProps {
  dataset: HistoricalVoyageRow[];
  evaluatedSample: EvaluatedSampleRow[];
  evaluatingSample: boolean;
  onRunSampleEvaluation: () => Promise<void>;
  evaluationReport: EvaluationReport | null;
  modelMetadata: ModelMetadata | null;
}

const TOOLTIP_STYLE = {
  backgroundColor: '#FFFFFF',
  border: '1px solid #E2E8F0',
  borderRadius: '8px',
  fontSize: '12px',
  color: '#0F172A',
  boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
};

function escapeCsvCell(val: string | number): string {
  const s = String(val);
  if (/[",\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function downloadCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number>>,
): void {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob([`${lines.join('\n')}\n`], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function AnalyticsPage({
  dataset,
  evaluatedSample,
  evaluatingSample,
  onRunSampleEvaluation,
  evaluationReport,
  modelMetadata,
}: AnalyticsPageProps) {
  const [routeFilter, setRouteFilter] = useState<string>('All Routes');
  const [vesselFilter, setVesselFilter] = useState<string>('All Vessel Types');
  const [congestionFilter, setCongestionFilter] = useState<string>('All Levels');
  const [congestionTab, setCongestionTab] = useState<'bands' | 'scatter'>('bands');

  const routes = useMemo(
    () => ['All Routes', ...Array.from(new Set(dataset.map((r) => r.route))).sort()],
    [dataset],
  );
  const vessels = useMemo(
    () => ['All Vessel Types', ...Array.from(new Set(dataset.map((r) => r.vessel_type))).sort()],
    [dataset],
  );

  const filtered = useMemo(
    () =>
      dataset.filter((r) => {
        const matchRoute = routeFilter === 'All Routes' || r.route === routeFilter;
        const matchVessel =
          vesselFilter === 'All Vessel Types' || r.vessel_type === vesselFilter;
        const matchCongestion =
          congestionFilter === 'All Levels' ||
          (congestionFilter === 'Low (< 0.35)' && r.port_congestion_level < 0.35) ||
          (congestionFilter === 'Moderate (0.35 - 0.70)' &&
            r.port_congestion_level >= 0.35 &&
            r.port_congestion_level < 0.7) ||
          (congestionFilter === 'High (>= 0.70)' && r.port_congestion_level >= 0.7);
        return matchRoute && matchVessel && matchCongestion;
      }),
    [dataset, routeFilter, vesselFilter, congestionFilter],
  );

  const analytics = useMemo(() => {
    const routeMap = new Map<string, { sum: number; count: number }>();
    const vesselMap = new Map<string, number[]>();
    const congBands = [
      { band: '0.0-0.2', min: 0, max: 0.2, sum: 0, count: 0, color: '#059669' },
      { band: '0.2-0.4', min: 0.2, max: 0.4, sum: 0, count: 0, color: '#0D9488' },
      { band: '0.4-0.6', min: 0.4, max: 0.6, sum: 0, count: 0, color: '#0F4C81' },
      { band: '0.6-0.8', min: 0.6, max: 0.8, sum: 0, count: 0, color: '#D97706' },
      { band: '0.8-1.0', min: 0.8, max: 1.01, sum: 0, count: 0, color: '#DC2626' },
    ];

    for (const r of filtered) {
      const rt = routeMap.get(r.route) ?? { sum: 0, count: 0 };
      rt.sum += r.actual_delay_hours;
      rt.count += 1;
      routeMap.set(r.route, rt);

      const vt = vesselMap.get(r.vessel_type) ?? [];
      vt.push(r.actual_delay_hours);
      vesselMap.set(r.vessel_type, vt);

      const band = congBands.find(
        (b) => r.port_congestion_level >= b.min && r.port_congestion_level < b.max,
      );
      if (band) {
        band.sum += r.actual_delay_hours;
        band.count += 1;
      }
    }

    const byRoute = Array.from(routeMap.entries())
      .map(([route, v]) => ({
        route,
        avgDelay: Number((v.sum / v.count).toFixed(2)),
        count: v.count,
      }))
      .sort((a, b) => a.avgDelay - b.avgDelay);

    const byVessel = Array.from(vesselMap.entries()).map(([vessel, vals]) => {
      const sorted = [...vals].sort((a, b) => a - b);
      const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
      const p50 = sorted[Math.floor(sorted.length * 0.5)] ?? 0;
      const p90 = sorted[Math.floor(sorted.length * 0.9)] ?? 0;
      return {
        vessel,
        mean: Number(mean.toFixed(2)),
        median: Number(p50.toFixed(2)),
        p90: Number(p90.toFixed(2)),
        count: vals.length,
      };
    });

    const byCongestion = congBands.map((b) => ({
      band: b.band,
      avgDelay: b.count > 0 ? Number((b.sum / b.count).toFixed(2)) : 0,
      count: b.count,
      color: b.color,
    }));

    const scatterSample = filtered
      .filter((_, i) => i % Math.max(1, Math.floor(filtered.length / 300)) === 0)
      .map((r) => ({
        congestion: r.port_congestion_level,
        delay: r.actual_delay_hours,
      }));

    return { byRoute, byVessel, byCongestion, scatterSample };
  }, [filtered]);

  const evalMetrics = useMemo(() => {
    if (evaluatedSample.length === 0) return null;
    const n = evaluatedSample.length;
    const mae = evaluatedSample.reduce((s, r) => s + r.abs_error_hours, 0) / n;
    const rmse = Math.sqrt(
      evaluatedSample.reduce(
        (s, r) => s + (r.predicted_delay_hours - r.actual_delay_hours) ** 2,
        0,
      ) / n,
    );
    const maxErr = Math.max(...evaluatedSample.map((r) => r.abs_error_hours));
    return { mae, rmse, maxErr };
  }, [evaluatedSample]);

  if (dataset.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <EmptyState
          title="No Historical Dataset Found"
          description="data.csv was not found in the workspace root. Run simulator.py to generate voyage records."
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Dataset Quality & Provenance Summary */}
      <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Dataset Quality &amp; Provenance Summary
            </h2>
            <p className="text-xs text-slate-500">
              Verified schema and integrity metrics for the loaded training/evaluation dataset
            </p>
          </div>
          <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-600/20">
            {modelMetadata?.is_synthetic_data !== false
              ? 'Synthetic Dataset (simulator.py)'
              : 'Historical Dataset'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {[
            ['Total Records', dataset.length.toLocaleString()],
            ['Input Features', String(modelMetadata?.num_raw_features ?? 8)],
            ['Target Variable', modelMetadata?.target_column ?? 'actual_delay_hours'],
            ['Missing Values', String(modelMetadata?.missing_values ?? 0)],
            ['Duplicate Rows', String(modelMetadata?.duplicate_records ?? 0)],
            [
              'Quality Status',
              (modelMetadata?.missing_values ?? 0) === 0 &&
              (modelMetadata?.duplicate_records ?? 0) === 0
                ? 'Clean (Verified)'
                : 'Needs Review',
            ],
            ['Timestamps', 'None (Synthetic)'],
          ].map(([k, v]) => (
            <div
              key={k}
              className="rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2"
            >
              <div className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
                {k}
              </div>
              <div className="mt-0.5 truncate text-xs font-semibold tabular-nums text-slate-900">
                {v}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Filter Bar */}
      <section className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600">
              Route Filter
            </label>
            <select
              value={routeFilter}
              onChange={(e) => setRouteFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#0F4C81] focus:outline-none"
            >
              {routes.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600">
              Vessel Type Filter
            </label>
            <select
              value={vesselFilter}
              onChange={(e) => setVesselFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#0F4C81] focus:outline-none"
            >
              {vessels.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600">
              Congestion Level Filter
            </label>
            <select
              value={congestionFilter}
              onChange={(e) => setCongestionFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#0F4C81] focus:outline-none"
            >
              {['All Levels', 'Low (< 0.35)', 'Moderate (0.35 - 0.70)', 'High (>= 0.70)'].map(
                (c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ),
              )}
            </select>
          </div>
        </div>
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums text-slate-500">
          <span>
            Showing {filtered.length.toLocaleString()} of {dataset.length.toLocaleString()} historical voyage records
          </span>
          <span>
            Monthly &amp; seasonal time-series trends are omitted because synthetic records do not carry sailing dates.
          </span>
        </div>
      </section>

      {/* Row 1: Average Delay by Route */}
      <div className="grid grid-cols-1 gap-4">

        <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="mb-4 flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Average Delay by Route</h2>
              <p className="text-xs text-slate-500">Mean actual_delay_hours per maritime corridor</p>
            </div>
            <button
              type="button"
              onClick={() =>
                downloadCsv(
                  'oceandelay_delay_by_route.csv',
                  ['route', 'avg_delay_hours', 'voyage_count'],
                  analytics.byRoute.map((r) => [r.route, r.avgDelay, r.count]),
                )
              }
              title="Download chart data as CSV"
              aria-label="Download Average Delay by Route CSV"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-500 transition hover:border-[#0F4C81]/40 hover:bg-[#EFF6FF] hover:text-[#0F4C81]"
            >
              <Download className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={analytics.byRoute}
                layout="vertical"
                margin={{ top: 4, right: 24, bottom: 4, left: 20 }}
              >
                <CartesianGrid stroke="#E2E8F0" horizontal={false} />
                <XAxis type="number" tick={{ fill: '#64748B', fontSize: 11 }} unit="h" stroke="#CBD5E1" />
                <YAxis
                  type="category"
                  dataKey="route"
                  width={150}
                  tick={{ fill: '#0F172A', fontSize: 11 }}
                  stroke="#CBD5E1"
                />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  formatter={(value: number, _name: string, item) => [
                    `${Number(value).toFixed(2)} hours (${item?.payload?.count ?? 0} voyages)`,
                    'Mean Delay',
                  ]}
                />
                <Bar dataKey="avgDelay" name="Mean Delay" fill="#0F4C81" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Row 2: Vessel Type Comparison & Port Congestion */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="mb-4 flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Vessel Type Comparison</h2>
              <p className="text-xs text-slate-500">Mean, median, and 90th-percentile delay by vessel class</p>
            </div>
            <button
              type="button"
              onClick={() =>
                downloadCsv(
                  'oceandelay_delay_by_vessel_type.csv',
                  ['vessel_type', 'mean_hours', 'median_hours', 'p90_hours', 'voyage_count'],
                  analytics.byVessel.map((v) => [
                    v.vessel,
                    v.mean,
                    v.median,
                    v.p90,
                    v.count,
                  ]),
                )
              }
              title="Download chart data as CSV"
              aria-label="Download Vessel Type Comparison CSV"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-500 transition hover:border-[#0F4C81]/40 hover:bg-[#EFF6FF] hover:text-[#0F4C81]"
            >
              <Download className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="h-[245px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.byVessel} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
                <CartesianGrid stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="vessel" tick={{ fill: '#64748B', fontSize: 11 }} stroke="#CBD5E1" />
                <YAxis tick={{ fill: '#64748B', fontSize: 11 }} unit="h" stroke="#CBD5E1" />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  formatter={(value: number, name: string) => [
                    `${Number(value).toFixed(2)} hours`,
                    name.replace(' (h)', ''),
                  ]}
                />
                <Legend wrapperStyle={{ fontSize: '11px', color: '#475569' }} />
                <Bar dataKey="mean" name="Mean" fill="#0F4C81" radius={[4, 4, 0, 0]} />
                <Bar dataKey="median" name="Median" fill="#0D9488" radius={[4, 4, 0, 0]} />
                <Bar dataKey="p90" name="P90" fill="#D97706" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Port Congestion Analysis</h2>
              <p className="text-xs text-slate-500">Impact of congestion index on observed delay</p>
            </div>
            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100/80 p-0.5 text-[11px]">
                {(['bands', 'scatter'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setCongestionTab(tab)}
                    className={`rounded-md px-2.5 py-1 font-medium capitalize transition ${
                      congestionTab === tab
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab === 'bands' ? 'Bands' : 'Scatter'}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  if (congestionTab === 'bands') {
                    downloadCsv(
                      'oceandelay_congestion_bands.csv',
                      ['congestion_band', 'mean_delay_hours', 'voyage_count'],
                      analytics.byCongestion.map((b) => [b.band, b.avgDelay, b.count]),
                    );
                  } else {
                    downloadCsv(
                      'oceandelay_congestion_scatter.csv',
                      ['port_congestion_level', 'actual_delay_hours'],
                      analytics.scatterSample.map((s) => [s.congestion, s.delay]),
                    );
                  }
                }}
                title="Download chart data as CSV"
                aria-label="Download Port Congestion Analysis CSV"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-500 transition hover:border-[#0F4C81]/40 hover:bg-[#EFF6FF] hover:text-[#0F4C81]"
              >
                <Download className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {congestionTab === 'bands' && (
            <div className="h-[245px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.byCongestion} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
                  <CartesianGrid stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="band" tick={{ fill: '#64748B', fontSize: 11 }} stroke="#CBD5E1" />
                  <YAxis tick={{ fill: '#64748B', fontSize: 11 }} unit="h" stroke="#CBD5E1" />
                  <Tooltip
                    contentStyle={TOOLTIP_STYLE}
                    formatter={(value: number, _name: string, item) => [
                      `${Number(value).toFixed(2)} hours (${item?.payload?.count ?? 0} voyages)`,
                      'Mean Delay',
                    ]}
                  />
                  <Bar dataKey="avgDelay" name="Mean Delay" radius={[4, 4, 0, 0]}>
                    {analytics.byCongestion.map((b) => (
                      <Cell key={b.band} fill={b.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {congestionTab === 'scatter' && (
            <div className="h-[245px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 8, right: 12, bottom: 4, left: -12 }}>
                  <CartesianGrid stroke="#E2E8F0" />
                  <XAxis
                    type="number"
                    dataKey="congestion"
                    name="Congestion"
                    domain={[0, 1]}
                    tick={{ fill: '#64748B', fontSize: 11 }}
                    stroke="#CBD5E1"
                  />
                  <YAxis
                    type="number"
                    dataKey="delay"
                    name="Delay"
                    unit="h"
                    tick={{ fill: '#64748B', fontSize: 11 }}
                    stroke="#CBD5E1"
                  />
                  <Tooltip
                    contentStyle={TOOLTIP_STYLE}
                    formatter={(value: number, name: string) => [
                      name === 'Delay' ? `${Number(value).toFixed(2)} hours` : Number(value).toFixed(2),
                      name,
                    ]}
                  />
                  <Scatter data={analytics.scatterSample} fill="#0F4C81" fillOpacity={0.65} />
                </ScatterChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* Row 3: Held-Out Model Evaluation & Residual Analysis */}
      {evaluationReport && (
        <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Held-Out Model Evaluation ({evaluationReport.sample_count} Test Voyages)
              </h2>
              <p className="text-xs text-slate-500">
                Model v{evaluationReport.model_version} · {evaluationReport.split} · Evaluated{' '}
                {evaluationReport.evaluated_at.replace('T', ' ').replace('Z', ' UTC')}
              </p>
            </div>
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-600/20">
              P10–P90 Coverage: {(evaluationReport.prediction_interval.empirical_coverage * 100).toFixed(1)}%
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <KpiCard
              label="MAE (Test Set)"
              value={`${evaluationReport.metrics.mae_hours.toFixed(3)} h`}
              subtext="Mean Absolute Error"
              accent="cyan"
            />
            <KpiCard
              label="RMSE (Test Set)"
              value={`${evaluationReport.metrics.rmse_hours.toFixed(3)} h`}
              subtext="Root Mean Squared Error"
            />
            <KpiCard
              label="MAPE (Test Set)"
              value={
                evaluationReport.metrics.mape_pct !== null
                  ? `${evaluationReport.metrics.mape_pct.toFixed(2)}%`
                  : 'N/A'
              }
              subtext={`Excludes ${evaluationReport.metrics.mape_details.excluded_near_zero} rows < ${evaluationReport.metrics.mape_details.threshold_hours}h`}
            />
            <KpiCard
              label="R² Score"
              value={evaluationReport.metrics.r2_score.toFixed(4)}
              subtext="Coefficient of Determination"
              accent="success"
            />
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="h-[270px] rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600">
                  Predicted vs Actual Delay (400 Held-Out Samples)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    downloadCsv(
                      'oceandelay_heldout_eval.csv',
                      ['route', 'vessel_type', 'actual_delay_hours', 'predicted_delay_hours', 'residual_hours', 'p10_delay_hours', 'p90_delay_hours'],
                      evaluationReport.held_out_points.map((r) => [
                        r.route,
                        r.vessel_type,
                        r.actual_delay_hours,
                        r.predicted_delay_hours,
                        r.residual_hours,
                        r.p10_delay_hours,
                        r.p90_delay_hours,
                      ]),
                    )
                  }
                  title="Download held-out evaluation CSV"
                  className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-200 bg-white text-slate-500 transition hover:border-[#0F4C81]/40 hover:text-[#0F4C81]"
                >
                  <Download className="h-3 w-3" />
                </button>
              </div>
              <ResponsiveContainer width="100%" height="88%">
                <ScatterChart margin={{ top: 8, right: 16, bottom: 8, left: -10 }}>
                  <CartesianGrid stroke="#E2E8F0" />
                  <XAxis
                    type="number"
                    dataKey="actual_delay_hours"
                    name="Actual Delay"
                    unit="h"
                    tick={{ fill: '#64748B', fontSize: 11 }}
                    stroke="#CBD5E1"
                  />
                  <YAxis
                    type="number"
                    dataKey="predicted_delay_hours"
                    name="Predicted Delay"
                    unit="h"
                    tick={{ fill: '#64748B', fontSize: 11 }}
                    stroke="#CBD5E1"
                  />
                  <Tooltip
                    contentStyle={TOOLTIP_STYLE}
                    formatter={(value: number, name: string) => [`${Number(value).toFixed(2)} hours`, name]}
                  />
                  <ReferenceLine
                    segment={[
                      { x: 0, y: 0 },
                      { x: 15, y: 15 },
                    ]}
                    stroke="#94A3B8"
                    strokeDasharray="4 4"
                  />
                  <Scatter data={evaluationReport.held_out_points} fill="#0F4C81" fillOpacity={0.65} />
                </ScatterChart>
              </ResponsiveContainer>
            </div>

            <div className="h-[270px] rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600">
                  Residual Distribution (Actual − Predicted, σ = {evaluationReport.residual_summary.std_hours.toFixed(3)} h)
                </span>
              </div>
              <ResponsiveContainer width="100%" height="88%">
                <BarChart
                  data={evaluationReport.residual_summary.histogram}
                  margin={{ top: 8, right: 12, bottom: 8, left: -12 }}
                >
                  <CartesianGrid stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: '#64748B', fontSize: 9.5 }} stroke="#CBD5E1" />
                  <YAxis tick={{ fill: '#64748B', fontSize: 11 }} stroke="#CBD5E1" />
                  <Tooltip
                    contentStyle={TOOLTIP_STYLE}
                    formatter={(value: number) => [`${value} voyages`, 'Count']}
                  />
                  <Bar dataKey="count" name="Voyages" fill="#0D9488" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Feature Importance & Correlation Audit Table */}
          <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-semibold">Feature</th>
                  <th className="px-3 py-2 text-right font-semibold">Permutation Importance</th>
                  <th className="px-3 py-2 text-right font-semibold">XGBoost Gain</th>
                  <th className="px-3 py-2 text-right font-semibold">Target Pearson r</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {evaluationReport.feature_analysis.slice(0, 8).map((fa) => (
                  <tr key={fa.feature}>
                    <td className="px-3 py-2 font-medium text-slate-900">{fa.feature}</td>
                    <td className="px-3 py-2 text-right font-semibold text-[#0F4C81]">
                      {fa.permutation_importance_mean.toFixed(4)} ± {fa.permutation_importance_std.toFixed(4)}
                    </td>
                    <td className="px-3 py-2 text-right text-slate-700">
                      {fa.gain_importance.toFixed(4)}
                    </td>
                    <td className="px-3 py-2 text-right text-slate-700">
                      {fa.target_pearson_corr !== null ? fa.target_pearson_corr.toFixed(4) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Row 4: Interactive Live 40-Sample API Benchmark */}
      <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Prediction Performance & Predicted vs Actual Arrival Times
            </h2>
            <p className="text-xs text-slate-500">
              Evaluate model accuracy across 40 deterministic samples from the historical voyage dataset
            </p>
          </div>
          <button
            type="button"
            onClick={onRunSampleEvaluation}
            disabled={evaluatingSample}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F4C81] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#163A5F] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {evaluatingSample ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
            <span>
              {evaluatingSample
                ? 'Evaluating model...'
                : evaluatedSample.length > 0
                  ? 'Re-run Evaluation (40 samples)'
                  : 'Run Evaluation (40 samples)'}
            </span>
          </button>
        </div>

        {evalMetrics ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <KpiCard
                label="Sample MAE"
                value={`${evalMetrics.mae.toFixed(3)} h`}
                subtext={`Across ${evaluatedSample.length} evaluated voyages`}
                accent="cyan"
              />
              <KpiCard
                label="Sample RMSE"
                value={`${evalMetrics.rmse.toFixed(3)} h`}
                subtext="Root mean squared error"
              />
              <KpiCard
                label="Max Absolute Error"
                value={`${evalMetrics.maxErr.toFixed(3)} h`}
                subtext="Largest single-voyage deviation"
                accent="warning"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="h-[270px] rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-600">
                    Predicted vs Actual ETA (hours)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      downloadCsv(
                        'oceandelay_eval_eta.csv',
                        ['route', 'vessel_type', 'actual_eta_hours', 'predicted_eta_hours', 'abs_error_hours'],
                        evaluatedSample.map((r) => [
                          r.route,
                          r.vessel_type,
                          r.actual_eta_hours,
                          r.predicted_eta_hours,
                          r.abs_error_hours,
                        ]),
                      )
                    }
                    title="Download chart data as CSV"
                    aria-label="Download Predicted vs Actual ETA CSV"
                    className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-200 bg-white text-slate-500 transition hover:border-[#0F4C81]/40 hover:text-[#0F4C81]"
                  >
                    <Download className="h-3 w-3" />
                  </button>
                </div>
                <ResponsiveContainer width="100%" height="88%">
                  <ScatterChart margin={{ top: 8, right: 16, bottom: 8, left: -10 }}>
                    <CartesianGrid stroke="#E2E8F0" />
                    <XAxis
                      type="number"
                      dataKey="actual_eta_hours"
                      name="Actual ETA"
                      unit="h"
                      tick={{ fill: '#64748B', fontSize: 11 }}
                      stroke="#CBD5E1"
                    />
                    <YAxis
                      type="number"
                      dataKey="predicted_eta_hours"
                      name="Predicted ETA"
                      unit="h"
                      tick={{ fill: '#64748B', fontSize: 11 }}
                      stroke="#CBD5E1"
                    />
                    <Tooltip
                      contentStyle={TOOLTIP_STYLE}
                      formatter={(value: number, name: string) => [`${Number(value).toFixed(2)} hours`, name]}
                    />
                    <ReferenceLine
                      segment={[
                        { x: 0, y: 0 },
                        { x: 130, y: 130 },
                      ]}
                      stroke="#94A3B8"
                      strokeDasharray="4 4"
                    />
                    <Scatter data={evaluatedSample} fill="#0F4C81" fillOpacity={0.85} />
                  </ScatterChart>
                </ResponsiveContainer>
              </div>

              <div className="h-[270px] rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-600">
                    Predicted vs Actual Delay (hours)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      downloadCsv(
                        'oceandelay_eval_delay.csv',
                        ['route', 'vessel_type', 'actual_delay_hours', 'predicted_delay_hours', 'abs_error_hours'],
                        evaluatedSample.map((r) => [
                          r.route,
                          r.vessel_type,
                          r.actual_delay_hours,
                          r.predicted_delay_hours,
                          r.abs_error_hours,
                        ]),
                      )
                    }
                    title="Download chart data as CSV"
                    aria-label="Download Predicted vs Actual Delay CSV"
                    className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-200 bg-white text-slate-500 transition hover:border-[#0F4C81]/40 hover:text-[#0F4C81]"
                  >
                    <Download className="h-3 w-3" />
                  </button>
                </div>
                <ResponsiveContainer width="100%" height="88%">
                  <ScatterChart margin={{ top: 8, right: 16, bottom: 8, left: -10 }}>
                    <CartesianGrid stroke="#E2E8F0" />
                    <XAxis
                      type="number"
                      dataKey="actual_delay_hours"
                      name="Actual Delay"
                      unit="h"
                      tick={{ fill: '#64748B', fontSize: 11 }}
                      stroke="#CBD5E1"
                    />
                    <YAxis
                      type="number"
                      dataKey="predicted_delay_hours"
                      name="Predicted Delay"
                      unit="h"
                      tick={{ fill: '#64748B', fontSize: 11 }}
                      stroke="#CBD5E1"
                    />
                    <Tooltip
                      contentStyle={TOOLTIP_STYLE}
                      formatter={(value: number, name: string) => [`${Number(value).toFixed(2)} hours`, name]}
                    />
                    <ReferenceLine
                      segment={[
                        { x: 0, y: 0 },
                        { x: 16, y: 16 },
                      ]}
                      stroke="#94A3B8"
                      strokeDasharray="4 4"
                    />
                    <Scatter data={evaluatedSample} fill="#0D9488" fillOpacity={0.85} />
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        ) : (
          <EmptyState
            title="No Model Evaluation Run Yet"
            description="Click 'Run Evaluation (40 samples)' to benchmark XGBoost predictions against actual delay and ETA values."
          />
        )}
      </section>
    </div>
  );
}
