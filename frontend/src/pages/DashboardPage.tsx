import { useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Clock,
  Loader2,
  Play,
  Ship,
  TrendingUp,
} from 'lucide-react';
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
import { StatusBadge } from '../components/StatusBadge';
import type {
  EvaluatedSampleRow,
  HistoricalVoyageRow,
  PageId,
  PredictionRecord,
} from '../types/voyage';

interface DashboardPageProps {
  dataset: HistoricalVoyageRow[];
  datasetLoading: boolean;
  history: PredictionRecord[];
  evaluatedSample: EvaluatedSampleRow[];
  evaluatingSample: boolean;
  onRunSampleEvaluation: () => Promise<void>;
  onNavigate: (page: PageId) => void;
}

const TOOLTIP_STYLE = {
  backgroundColor: '#FFFFFF',
  border: '1px solid #E2E8F0',
  borderRadius: '8px',
  fontSize: '12px',
  color: '#0F172A',
  boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
};

export function DashboardPage({
  dataset,
  datasetLoading,
  history,
  evaluatedSample,
  evaluatingSample,
  onRunSampleEvaluation,
  onNavigate,
}: DashboardPageProps) {
  const [tableTab, setTableTab] = useState<'session' | 'dataset'>(
    history.length > 0 ? 'session' : 'dataset',
  );

  const stats = useMemo(() => {
    const total = dataset.length;
    const onTimeCount = dataset.filter((r) => r.actual_delay_hours < 2.0).length;
    const onTimeRate = total > 0 ? (onTimeCount / total) * 100 : null;
    const histAvgDelay =
      total > 0
        ? dataset.reduce((acc, r) => acc + r.actual_delay_hours, 0) / total
        : null;

    // Delay distribution histogram (2-hour bins from 0 to 16+)
    const bins = [
      { label: '0-2h', min: 0, max: 2, count: 0 },
      { label: '2-4h', min: 2, max: 4, count: 0 },
      { label: '4-6h', min: 4, max: 6, count: 0 },
      { label: '6-8h', min: 6, max: 8, count: 0 },
      { label: '8-10h', min: 8, max: 10, count: 0 },
      { label: '10-12h', min: 10, max: 12, count: 0 },
      { label: '12h+', min: 12, max: Infinity, count: 0 },
    ];
    for (const r of dataset) {
      const b = bins.find(
        (bin) => r.actual_delay_hours >= bin.min && r.actual_delay_hours < bin.max,
      );
      if (b) b.count += 1;
    }

    // Vessel type breakdown
    const vesselMap = new Map<string, number[]>();
    for (const r of dataset) {
      const arr = vesselMap.get(r.vessel_type) ?? [];
      arr.push(r.actual_delay_hours);
      vesselMap.set(r.vessel_type, arr);
    }
    const byVessel = Array.from(vesselMap.entries()).map(([vessel, vals]) => {
      const sorted = [...vals].sort((a, b) => a - b);
      const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
      const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
      return {
        vessel,
        mean: Number(mean.toFixed(2)),
        median: Number(median.toFixed(2)),
      };
    });

    // Congestion bands
    const congBands = [
      { band: '0.0-0.2', min: 0, max: 0.2, sum: 0, count: 0, color: '#059669' },
      { band: '0.2-0.4', min: 0.2, max: 0.4, sum: 0, count: 0, color: '#0D9488' },
      { band: '0.4-0.6', min: 0.4, max: 0.6, sum: 0, count: 0, color: '#0F4C81' },
      { band: '0.6-0.8', min: 0.6, max: 0.8, sum: 0, count: 0, color: '#D97706' },
      { band: '0.8-1.0', min: 0.8, max: 1.01, sum: 0, count: 0, color: '#DC2626' },
    ];
    for (const r of dataset) {
      const b = congBands.find(
        (band) =>
          r.port_congestion_level >= band.min && r.port_congestion_level < band.max,
      );
      if (b) {
        b.sum += r.actual_delay_hours;
        b.count += 1;
      }
    }
    const byCongestion = congBands.map((b) => ({
      band: b.band,
      avgDelay: b.count > 0 ? Number((b.sum / b.count).toFixed(2)) : 0,
      color: b.color,
    }));

    return { total, onTimeRate, histAvgDelay, bins, byVessel, byCongestion };
  }, [dataset]);

  const avgSessionDelay =
    history.length > 0
      ? history.reduce((sum, item) => sum + item.predictedDelayHours, 0) / history.length
      : null;

  const sampleMae =
    evaluatedSample.length > 0
      ? evaluatedSample.reduce((sum, r) => sum + r.abs_error_hours, 0) /
        evaluatedSample.length
      : null;

  return (
    <div className="flex flex-col gap-3 lg:h-full lg:overflow-hidden">
      {/* KPI Row */}
      <div className="grid shrink-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          compact
          label="Total Voyages"
          value={datasetLoading ? '...' : stats.total.toLocaleString()}
          subtext={`data.csv records · ${history.length} session run(s)`}
          icon={<Ship className="h-4 w-4" />}
        />
        <KpiCard
          compact
          label="Avg Predicted Delay"
          value={avgSessionDelay !== null ? `${avgSessionDelay.toFixed(2)} h` : '—'}
          subtext={
            avgSessionDelay !== null
              ? `Across ${history.length} live session prediction(s)`
              : stats.histAvgDelay !== null
                ? `Run Voyage Planner (data.csv avg: ${stats.histAvgDelay.toFixed(2)} h)`
                : 'No session predictions yet'
          }
          accent={avgSessionDelay !== null ? 'cyan' : 'default'}
          icon={<Clock className="h-4 w-4" />}
        />
        <KpiCard
          compact
          label="On-Time Arrival Rate"
          value={stats.onTimeRate !== null ? `${stats.onTimeRate.toFixed(1)}%` : '—'}
          subtext={
            stats.total > 0
              ? `Actual delay < 2.0h in data.csv (n=${stats.total.toLocaleString()})`
              : 'No dataset loaded'
          }
          accent="success"
          icon={<TrendingUp className="h-4 w-4" />}
        />
        <KpiCard
          compact
          label="Monitored Routes"
          value="6 Corridors"
          subtext="Tanger Med · Casablanca · Dakar network"
          icon={<Activity className="h-4 w-4" />}
        />
      </div>

      {/* Middle Row: 3 Distribution & Breakdown Charts */}
      {dataset.length > 0 && (
        <div className="grid grid-cols-1 gap-3 lg:min-h-0 lg:flex-1 lg:grid-cols-3">
          <section className="flex min-h-[210px] flex-col rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] lg:min-h-0">
            <div className="mb-2 shrink-0">
              <h2 className="text-xs font-semibold text-slate-900">Delay Distribution</h2>
              <p className="text-[11px] text-slate-500">Histogram of actual_delay_hours (data.csv)</p>
            </div>
            <div className="min-h-[140px] w-full flex-1">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.bins} margin={{ top: 6, right: 6, bottom: 0, left: -18 }}>
                  <CartesianGrid stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: '#64748B', fontSize: 10 }} stroke="#CBD5E1" />
                  <YAxis tick={{ fill: '#64748B', fontSize: 10 }} stroke="#CBD5E1" />
                  <Tooltip
                    contentStyle={TOOLTIP_STYLE}
                    formatter={(value: number, name: string) => [
                      `${Number(value).toLocaleString()} voyages`,
                      name,
                    ]}
                  />
                  <Bar dataKey="count" name="Voyages" fill="#0F4C81" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="flex min-h-[210px] flex-col rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] lg:min-h-0">
            <div className="mb-2 shrink-0">
              <h2 className="text-xs font-semibold text-slate-900">Delay by Vessel Type</h2>
              <p className="text-[11px] text-slate-500">Mean & median delay across vessel classes</p>
            </div>
            <div className="min-h-[140px] w-full flex-1">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.byVessel} margin={{ top: 6, right: 6, bottom: 0, left: -18 }}>
                  <CartesianGrid stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="vessel" tick={{ fill: '#64748B', fontSize: 10 }} stroke="#CBD5E1" />
                  <YAxis tick={{ fill: '#64748B', fontSize: 10 }} stroke="#CBD5E1" unit="h" />
                  <Tooltip
                    contentStyle={TOOLTIP_STYLE}
                    formatter={(value: number, name: string) => [
                      `${Number(value).toFixed(2)} hours`,
                      name.replace(' (h)', ''),
                    ]}
                  />
                  <Legend wrapperStyle={{ fontSize: '10px', color: '#475569' }} />
                  <Bar dataKey="mean" name="Mean" fill="#0F4C81" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="median" name="Median" fill="#0D9488" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="flex min-h-[210px] flex-col rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] lg:min-h-0">
            <div className="mb-2 shrink-0">
              <h2 className="text-xs font-semibold text-slate-900">Port Congestion Analysis</h2>
              <p className="text-[11px] text-slate-500">Average delay across congestion index bands</p>
            </div>
            <div className="min-h-[140px] w-full flex-1">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.byCongestion} margin={{ top: 6, right: 6, bottom: 0, left: -18 }}>
                  <CartesianGrid stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="band" tick={{ fill: '#64748B', fontSize: 10 }} stroke="#CBD5E1" />
                  <YAxis tick={{ fill: '#64748B', fontSize: 10 }} stroke="#CBD5E1" unit="h" />
                  <Tooltip
                    contentStyle={TOOLTIP_STYLE}
                    formatter={(value: number, name: string) => [
                      `${Number(value).toFixed(2)} hours`,
                      name.replace(' (h)', ''),
                    ]}
                  />
                  <Bar dataKey="avgDelay" name="Avg Delay" radius={[4, 4, 0, 0]}>
                    {stats.byCongestion.map((entry) => (
                      <Cell key={entry.band} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        </div>
      )}

      {/* Bottom Row: Predicted vs Actual ETA & Recent Voyages */}
      <div className="grid grid-cols-1 gap-3 lg:min-h-0 lg:flex-1 lg:grid-cols-12">
        <section className="flex min-h-[220px] flex-col rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] lg:col-span-5 lg:min-h-0">
          <div className="mb-2 flex shrink-0 items-start justify-between gap-2">
            <div>
              <h2 className="text-xs font-semibold text-slate-900">
                Predicted vs Actual ETA
              </h2>
              <p className="text-[11px] text-slate-500">
                {evaluatedSample.length > 0
                  ? `Evaluated ${evaluatedSample.length} voyages · Sample MAE: ${sampleMae?.toFixed(2)} h`
                  : 'Model evaluation across historical voyages'}
              </p>
            </div>
            {dataset.length > 0 && (
              <button
                type="button"
                onClick={onRunSampleEvaluation}
                disabled={evaluatingSample}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-800 transition hover:border-[#0F4C81]/40 hover:bg-[#EFF6FF] hover:text-[#0F4C81] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {evaluatingSample ? (
                  <Loader2 className="h-3 w-3 animate-spin text-[#0F4C81]" />
                ) : (
                  <Play className="h-3 w-3 text-[#0F4C81]" />
                )}
                <span>
                  {evaluatedSample.length > 0
                    ? 'Re-run Evaluation (40 samples)'
                    : 'Run Evaluation (40 samples)'}
                </span>
              </button>
            )}
          </div>

          {evaluatedSample.length > 0 ? (
            <div className="min-h-[140px] w-full flex-1">
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 6, right: 12, bottom: 4, left: -10 }}>
                  <CartesianGrid stroke="#E2E8F0" />
                  <XAxis
                    type="number"
                    dataKey="actual_eta_hours"
                    name="Actual ETA"
                    unit="h"
                    tick={{ fill: '#64748B', fontSize: 10 }}
                    stroke="#CBD5E1"
                  />
                  <YAxis
                    type="number"
                    dataKey="predicted_eta_hours"
                    name="Predicted ETA"
                    unit="h"
                    tick={{ fill: '#64748B', fontSize: 10 }}
                    stroke="#CBD5E1"
                  />
                  <Tooltip
                    cursor={{ strokeDasharray: '3 3', stroke: '#94A3B8' }}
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
                  <Scatter
                    name="Evaluated Voyages"
                    data={evaluatedSample}
                    fill="#0F4C81"
                    fillOpacity={0.85}
                  />
                </ScatterChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center rounded-lg border border-slate-200 bg-slate-50/70 px-4 py-4 text-center">
              <div>
                <div className="text-xs font-semibold text-slate-800">No Evaluation Run Yet</div>
                <p className="mt-1 max-w-xs text-[11px] leading-relaxed text-slate-500">
                  Click &apos;Run Evaluation (40 samples)&apos; to compare predicted ETAs against historical voyage records.
                </p>
              </div>
            </div>
          )}
        </section>

        {/* Recent Voyages Table */}
        <section className="flex min-h-[220px] flex-col rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] lg:col-span-7 lg:min-h-0">
          <div className="mb-2 flex shrink-0 flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-semibold text-slate-900">Recent Voyages</h2>
              <p className="text-[11px] text-slate-500">
                Session predictions &amp; historical voyage records
              </p>
            </div>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100/80 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setTableTab('session')}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  tableTab === 'session'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Session ({history.length})
              </button>
              <button
                type="button"
                onClick={() => setTableTab('dataset')}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  tableTab === 'dataset'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Dataset (data.csv)
              </button>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-auto">
            {tableTab === 'session' ? (
              history.length > 0 ? (
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 border-b border-slate-200 bg-white text-[10px] uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="py-1.5 pr-3 font-semibold">Run ID</th>
                      <th className="py-1.5 pr-3 font-semibold">Origin</th>
                      <th className="py-1.5 pr-3 font-semibold">Destination</th>
                      <th className="py-1.5 pr-3 font-semibold">Vessel</th>
                      <th className="py-1.5 pr-3 text-right font-semibold">Delay</th>
                      <th className="py-1.5 pr-3 text-right font-semibold">ETA</th>
                      <th className="py-1.5 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {history.map((item) => (
                      <tr
                        key={item.runId}
                        onClick={() => onNavigate('predictions')}
                        className="cursor-pointer transition hover:bg-slate-50"
                      >
                        <td className="py-1.5 pr-3 font-semibold text-[#0F4C81]">{item.runId}</td>
                        <td className="py-1.5 pr-3 text-slate-900">{item.payload.origin}</td>
                        <td className="py-1.5 pr-3 text-slate-900">{item.payload.destination}</td>
                        <td className="py-1.5 pr-3 text-slate-600">{item.payload.vessel_type}</td>
                        <td className="py-1.5 pr-3 text-right font-medium text-slate-900">
                          {item.predictedDelayHours.toFixed(2)} h
                        </td>
                        <td className="py-1.5 pr-3 text-right text-slate-700">
                          {item.etaHours.toFixed(2)} h
                        </td>
                        <td className="py-1.5">
                          <StatusBadge delayHours={item.predictedDelayHours} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="flex h-full items-center justify-center rounded-lg border border-slate-200 bg-slate-50/70 px-4 py-4 text-center">
                  <div>
                    <div className="text-xs font-semibold text-slate-800">No Session Predictions Yet</div>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Run a forecast in Voyage Planner to populate live predicted voyages.
                    </p>
                    <button
                      type="button"
                      onClick={() => onNavigate('planner')}
                      className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-[#0F4C81] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#163A5F]"
                    >
                      <span>Open Voyage Planner</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )
            ) : dataset.length > 0 ? (
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 border-b border-slate-200 bg-white text-[10px] uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="py-1.5 pr-3 font-semibold">Record</th>
                    <th className="py-1.5 pr-3 font-semibold">Origin</th>
                    <th className="py-1.5 pr-3 font-semibold">Destination</th>
                    <th className="py-1.5 pr-3 font-semibold">Vessel</th>
                    <th className="py-1.5 pr-3 text-right font-semibold">Delay</th>
                    <th className="py-1.5 pr-3 text-right font-semibold">ETA</th>
                    <th className="py-1.5 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {dataset.slice(0, 12).map((row, idx) => (
                    <tr key={idx} className="hover:bg-slate-50">
                      <td className="py-1.5 pr-3 font-medium text-slate-600">
                        SIM-{String(idx + 1).padStart(4, '0')}
                      </td>
                      <td className="py-1.5 pr-3 text-slate-900">{row.origin}</td>
                      <td className="py-1.5 pr-3 text-slate-900">{row.destination}</td>
                      <td className="py-1.5 pr-3 text-slate-600">{row.vessel_type}</td>
                      <td className="py-1.5 pr-3 text-right font-medium text-slate-900">
                        {row.actual_delay_hours.toFixed(2)} h
                      </td>
                      <td className="py-1.5 pr-3 text-right text-slate-700">
                        {row.actual_eta_hours.toFixed(2)} h
                      </td>
                      <td className="py-1.5">
                        <StatusBadge delayHours={row.actual_delay_hours} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <EmptyState
                title="Dataset Not Available"
                description="data.csv was not found in the workspace root."
              />
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
