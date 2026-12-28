import { useState } from 'react';
import { Download, FileText } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { StatusBadge } from '../components/StatusBadge';
import { FEATURE_LABELS, getRouteWaypoints } from '../config/contract';
import { downloadPredictionPdf } from '../services/pdfReport';
import type {
  EvaluationReport,
  ModelMetadata,
  PageId,
  PredictionRecord,
} from '../types/voyage';
import {
  formatDistance,
  formatSpeed,
  formatWaveHeight,
  type UnitPreferences,
} from '../utils/units';

interface ReportsPageProps {
  history: PredictionRecord[];
  units: UnitPreferences;
  evaluationReport: EvaluationReport | null;
  modelMetadata: ModelMetadata | null;
  onNavigate: (page: PageId) => void;
}

export function ReportsPage({
  history,
  units,
  evaluationReport,
  modelMetadata,
  onNavigate,
}: ReportsPageProps) {
  const [selectedIdx, setSelectedIdx] = useState(0);

  if (history.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <EmptyState
          title="No Prediction Available for Reporting"
          description="Generate at least one voyage prediction in Voyage Planner before exporting a PDF report. Reports only include verified model outputs."
          action={
            <button
              type="button"
              onClick={() => onNavigate('planner')}
              className="rounded-lg bg-[#0F4C81] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#163A5F]"
            >
              Open Voyage Planner
            </button>
          }
        />
      </div>
    );
  }

  const safeIdx = Math.min(selectedIdx, history.length - 1);
  const record = history[safeIdx];
  const { payload } = record;
  const waypoints = getRouteWaypoints(payload.origin, payload.destination);

  const handleDownloadJson = () => {
    const exportBundle = {
      report_id: `RPT-${record.runId}`,
      generated_at: new Date().toISOString(),
      voyage: record,
      model_metadata: modelMetadata,
      evaluation_summary: evaluationReport
        ? {
            model_version: evaluationReport.model_version,
            evaluated_at: evaluationReport.evaluated_at,
            sample_count: evaluationReport.sample_count,
            metrics: evaluationReport.metrics,
            prediction_interval: evaluationReport.prediction_interval,
          }
        : null,
    };
    const blob = new Blob([JSON.stringify(exportBundle, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `OceanDelay_AI_${record.runId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Selector & Export Controls */}
      <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-[280px] flex-1">
            <label className="mb-1.5 block text-xs font-medium text-slate-600">
              Select Prediction Record
            </label>
            <select
              value={safeIdx}
              onChange={(e) => setSelectedIdx(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F4C81] focus:outline-none"
            >
              {history.map((item, idx) => (
                <option key={item.runId} value={idx}>
                  {item.runId} — {item.payload.origin} → {item.payload.destination} (
                  {item.payload.vessel_type}, {item.timestamp})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => downloadPredictionPdf(record, evaluationReport, modelMetadata)}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0F4C81] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#163A5F]"
            >
              <FileText className="h-3.5 w-3.5" />
              <span>Download PDF Report</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>JSON</span>
            </button>
          </div>
        </div>
      </section>

      {/* Report Document Preview */}
      <section className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-[#0F4C81]">
              OceanDelay AI — Report Preview
            </div>
            <h2 className="mt-0.5 text-base font-semibold text-slate-900">
              Voyage Delay Intelligence Report ({record.runId})
            </h2>
            <p className="text-xs text-slate-500">
              Prediction Timestamp: {record.timestamp}
            </p>
          </div>
          <StatusBadge delayHours={record.predictedDelayHours} />
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
              Voyage & Vessel Information
            </h3>
            <dl className="grid grid-cols-2 gap-y-2.5 text-xs">
              <dt className="text-slate-500">Origin Port</dt>
              <dd className="text-right font-medium text-slate-900">{payload.origin}</dd>
              <dt className="text-slate-500">Destination Port</dt>
              <dd className="text-right font-medium text-slate-900">{payload.destination}</dd>
              <dt className="text-slate-500">Corridor Distance</dt>
              <dd className="text-right font-medium tabular-nums text-slate-900">
                {formatDistance(payload.distance_nm, units.distance)} ({waypoints.length} waypoints)
              </dd>
              <dt className="text-slate-500">Vessel Type</dt>
              <dd className="text-right font-medium text-slate-900">{payload.vessel_type}</dd>
              <dt className="text-slate-500">Vessel Speed</dt>
              <dd className="text-right font-medium tabular-nums text-slate-900">
                {formatSpeed(payload.vessel_speed_knots, units.speed)}
              </dd>
            </dl>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
              Prediction & Environmental Metrics
            </h3>
            <dl className="grid grid-cols-2 gap-y-2.5 text-xs">
              <dt className="text-slate-500">Predicted Delay</dt>
              <dd className="text-right font-semibold tabular-nums text-[#0F4C81]">
                {record.predictedDelayHours.toFixed(2)} hours
              </dd>
              <dt className="text-slate-500">Theoretical Sailing</dt>
              <dd className="text-right font-medium tabular-nums text-slate-900">
                {record.sailingHours.toFixed(2)} hours
              </dd>
              <dt className="text-slate-500">Total ETA</dt>
              <dd className="text-right font-semibold tabular-nums text-slate-900">
                {record.etaHours.toFixed(2)} hours
              </dd>
              <dt className="text-slate-500">Wind / Wave</dt>
              <dd className="text-right font-medium tabular-nums text-slate-900">
                {formatSpeed(payload.wind_speed_knots, units.speed)} /{' '}
                {formatWaveHeight(payload.wave_height_m, units.wave)}
              </dd>
              <dt className="text-slate-500">Port Congestion</dt>
              <dd className="text-right font-medium tabular-nums text-slate-900">
                {payload.port_congestion_level.toFixed(2)}
              </dd>
            </dl>
          </div>
        </div>

        <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50/70 p-4">
          <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
            Delay Factor Analysis & AI Explanation
          </h3>
          {record.factors.length > 0 && (
            <div className="mb-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-[11px] text-slate-500">
                  <tr>
                    <th className="py-1.5 pr-4 font-semibold">Feature</th>
                    <th className="py-1.5 pr-4 text-right font-semibold">Importance</th>
                    <th className="py-1.5 text-right font-semibold">Input Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 tabular-nums">
                  {record.factors.map((f) => (
                    <tr key={f.feature}>
                      <td className="py-1.5 pr-4 text-slate-900">
                        {FEATURE_LABELS[f.feature] ?? f.feature}
                      </td>
                      <td className="py-1.5 pr-4 text-right font-medium text-[#0F4C81]">
                        {f.importance.toFixed(4)}
                      </td>
                      <td className="py-1.5 text-right text-slate-800">{f.value.toFixed(3)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-xs leading-relaxed text-slate-800">
            <strong className="text-slate-600">AI Explanation:</strong>{' '}
            {record.explanation || 'N/A'}
          </p>
        </div>
      </section>
    </div>
  );
}
