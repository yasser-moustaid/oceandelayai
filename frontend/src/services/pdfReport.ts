import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { classifyDelay, FEATURE_LABELS, getRouteWaypoints } from '../config/contract';
import type { EvaluationReport, ModelMetadata, PredictionRecord } from '../types/voyage';

function pdfSafe(value: string): string {
  return value
    .replace(/→/g, '->')
    .replace(/—/g, '-')
    .replace(/–/g, '-')
    .replace(/’/g, "'");
}

function getFinalY(doc: jsPDF): number {
  return (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
}

export function downloadPredictionPdf(
  record: PredictionRecord,
  evaluationReport: EvaluationReport | null,
  modelMetadata: ModelMetadata | null,
): void {
  const { payload } = record;
  const status = classifyDelay(record.predictedDelayHours);
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const reportId = `RPT-${record.runId}`;
  const generatedAt = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  const waypoints = getRouteWaypoints(payload.origin, payload.destination);

  // 1. Report Header
  doc.setFillColor(11, 18, 32);
  doc.rect(0, 0, 210, 30, 'F');
  doc.setTextColor(6, 182, 212);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('OceanDelay AI', 14, 12);

  doc.setTextColor(226, 232, 240);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text('Maritime Operations & Predictive Delay Analytics', 14, 18.5);
  doc.setTextColor(148, 163, 184);
  doc.setFontSize(8.5);
  doc.text(`Report ID: ${reportId} | Voyage: ${record.runId}`, 196, 12, { align: 'right' });
  doc.text(`Generated: ${generatedAt}`, 196, 18.5, { align: 'right' });
  doc.text(`Prediction Timestamp: ${record.timestamp}`, 196, 24.5, { align: 'right' });

  // 2. Voyage Information
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('2. Voyage & Environmental Information', 14, 38);

  autoTable(doc, {
    startY: 41,
    theme: 'striped',
    headStyles: { fillColor: [21, 31, 48], textColor: [248, 250, 252], fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
    head: [['Parameter', 'Value', 'Parameter', 'Value']],
    body: [
      ['Origin Port', payload.origin, 'Simulated Wind Speed', `${payload.wind_speed_knots.toFixed(1)} knots`],
      ['Destination Port', payload.destination, 'Simulated Wave Height', `${payload.wave_height_m.toFixed(2)} m`],
      ['Corridor Distance', `${payload.distance_nm.toFixed(0)} NM`, 'Port Congestion Index', `${payload.port_congestion_level.toFixed(2)} (0-1)`],
      ['Vessel Type', payload.vessel_type, 'Vessel Speed', `${payload.vessel_speed_knots.toFixed(1)} knots`],
    ],
  });

  // 3. Prediction Results
  const afterVoyageY = getFinalY(doc) + 7;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('3. Prediction Results & Uncertainty Interval', 14, afterVoyageY);

  const pi = record.predictionInterval;
  autoTable(doc, {
    startY: afterVoyageY + 3,
    theme: 'grid',
    headStyles: { fillColor: [21, 31, 48], textColor: [248, 250, 252], fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
    head: [['Metric', 'Value', 'Methodology / Notes']],
    body: [
      ['Predicted Delay (Point Estimate)', `${record.predictedDelayHours.toFixed(2)} hours`, 'XGBRegressor point prediction'],
      ['Base Transit Duration', `${record.sailingHours.toFixed(2)} hours`, 'distance_nm / vessel_speed_knots'],
      ['Total Estimated Transit (ETA)', `${record.etaHours.toFixed(2)} hours`, 'Base transit + predicted delay'],
      ['Operational Status', status.label, '<2h On Schedule, 2-6h Moderate, >=6h High Risk'],
      [
        'Prediction Interval (P10 - P90)',
        pi ? `${pi.p10_delay_hours.toFixed(2)} - ${pi.p90_delay_hours.toFixed(2)} hours (P50: ${pi.p50_delay_hours.toFixed(2)} h)` : 'Unavailable',
        pi ? `Quantile regression (${(pi.empirical_coverage * 100).toFixed(1)}% held-out coverage)` : 'Quantile models not loaded',
      ],
    ],
  });

  // 4. Explainable AI (TreeSHAP)
  const afterPredY = getFinalY(doc) + 7;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('4. Explainable AI (Local TreeSHAP Drivers)', 14, afterPredY);

  autoTable(doc, {
    startY: afterPredY + 3,
    theme: 'grid',
    headStyles: { fillColor: [21, 31, 48], textColor: [248, 250, 252], fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
    head: [['Feature', 'Input Value', 'TreeSHAP Contribution', 'Impact Direction', 'Global Gain']],
    body:
      record.factors.length > 0
        ? record.factors.map((f) => [
            FEATURE_LABELS[f.feature] ?? f.feature,
            f.value.toFixed(3),
            typeof f.contribution_hours === 'number'
              ? `${f.contribution_hours >= 0 ? '+' : ''}${f.contribution_hours.toFixed(3)} h`
              : '-',
            f.direction ?? 'neutral',
            f.importance.toFixed(4),
          ])
        : [['No factors returned', '-', '-', '-', '-']],
  });

  const afterXaiTableY = getFinalY(doc) + 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  const explLines = doc.splitTextToSize(
    pdfSafe(
      `Methodology: ${record.xaiMethod ?? 'XGBoost TreeSHAP'} (${record.explanationEngine ?? 'Local Explainability Engine'}). ` +
        `Summary: ${record.explanation}`,
    ),
    182,
  );
  doc.text(explLines, 14, afterXaiTableY);

  // Page 2 for Model Evaluation, Model Metadata & Operational Summary
  doc.addPage();

  // 5. Model Evaluation
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('5. Model Evaluation (Held-Out Test Set)', 14, 18);

  autoTable(doc, {
    startY: 21,
    theme: 'grid',
    headStyles: { fillColor: [21, 31, 48], textColor: [248, 250, 252], fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
    head: [['Metric', 'Value', 'Notes']],
    body: evaluationReport
      ? [
          ['Mean Absolute Error (MAE)', `${evaluationReport.metrics.mae_hours.toFixed(4)} hours`, evaluationReport.split],
          ['Root Mean Squared Error (RMSE)', `${evaluationReport.metrics.rmse_hours.toFixed(4)} hours`, `Residual std: ${evaluationReport.residual_summary.std_hours.toFixed(4)} h`],
          [
            'Mean Absolute Percentage Error (MAPE)',
            evaluationReport.metrics.mape_pct !== null ? `${evaluationReport.metrics.mape_pct.toFixed(2)}%` : 'N/A',
            `Excludes ${evaluationReport.metrics.mape_details.excluded_near_zero} near-zero rows (< ${evaluationReport.metrics.mape_details.threshold_hours}h)`,
          ],
          ['Coefficient of Determination (R2)', evaluationReport.metrics.r2_score.toFixed(4), 'Explained variance on test set'],
          ['Evaluation Sample Count', `${evaluationReport.sample_count} voyages`, `Evaluated: ${evaluationReport.evaluated_at}`],
        ]
      : [['Evaluation Report', 'Unavailable', 'Run train_model.py to generate evaluation_report.json']],
  });

  // 6. Model Metadata
  const afterEvalY = getFinalY(doc) + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('6. Model Metadata & Provenance', 14, afterEvalY);

  autoTable(doc, {
    startY: afterEvalY + 3,
    theme: 'striped',
    headStyles: { fillColor: [21, 31, 48], textColor: [248, 250, 252], fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
    head: [['Metadata Field', 'Value']],
    body: modelMetadata
      ? [
          ['Algorithm', modelMetadata.algorithm],
          ['XGBoost Version', modelMetadata.xgboost_version],
          ['Model Version', modelMetadata.model_version],
          ['Training Date', modelMetadata.trained_at],
          ['Evaluation Date', modelMetadata.evaluated_at],
          ['Dataset Size & Provenance', `${modelMetadata.dataset_size} records (${modelMetadata.is_synthetic_data ? 'Synthetic - simulator.py' : 'Historical'})`],
          ['Feature Count', `${modelMetadata.num_raw_features} raw features (${modelMetadata.num_encoded_features} one-hot encoded)`],
        ]
      : [['Model Metadata', 'Unavailable']],
  });

  // 7. Operational Summary
  const afterMetaY = getFinalY(doc) + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('7. Operational Route Summary', 14, afterMetaY);

  autoTable(doc, {
    startY: afterMetaY + 3,
    theme: 'grid',
    headStyles: { fillColor: [21, 31, 48], textColor: [248, 250, 252], fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
    head: [['Operational Indicator', 'Value']],
    body: [
      ['Corridor', pdfSafe(`${payload.origin} -> ${payload.destination}`)],
      ['Corridor Waypoints / Legs', `${waypoints.length} waypoints (${Math.max(1, waypoints.length - 1)} legs)`],
      ['Voyage Progress (At Planning)', '0.0% completed (0.0 NM traveled, ' + `${payload.distance_nm.toFixed(0)} NM remaining)`],
      ['Current Leg', `Leg 1 / ${Math.max(1, waypoints.length - 1)} (Planned departure from ${payload.origin})`],
    ],
  });

  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Generated by OceanDelay AI from verified XGBoost, Quantile Regression, and TreeSHAP outputs.',
    105,
    287,
    { align: 'center' },
  );

  const safeTs = record.timestamp.replace(/[: ]/g, '-');
  doc.save(`OceanDelay_AI_${record.runId}_${safeTs}.pdf`);
}
