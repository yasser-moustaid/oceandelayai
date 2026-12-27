import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { classifyDelay, FEATURE_LABELS, getRouteWaypoints } from '../config/contract';
import type { PredictionRecord } from '../types/voyage';

function pdfSafe(value: string): string {
  return value
    .replace(/→/g, '->')
    .replace(/—/g, '-')
    .replace(/–/g, '-')
    .replace(/’/g, "'");
}

export function downloadPredictionPdf(record: PredictionRecord): void {
  const { payload } = record;
  const status = classifyDelay(record.predictedDelayHours);
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });

  // Brand header
  doc.setFillColor(11, 18, 32);
  doc.rect(0, 0, 210, 28, 'F');
  doc.setTextColor(6, 182, 212);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('OceanDelay AI', 14, 12);

  doc.setTextColor(148, 163, 184);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text('AI-Powered Maritime Voyage Intelligence Report', 14, 19);
  doc.text(`Run ${record.runId} | ${record.timestamp}`, 196, 19, { align: 'right' });

  // Prediction Summary
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.text('1. Prediction Summary', 14, 38);

  autoTable(doc, {
    startY: 41,
    theme: 'grid',
    headStyles: { fillColor: [21, 31, 48], textColor: [248, 250, 252], fontSize: 9 },
    bodyStyles: { fontSize: 9, textColor: [30, 41, 59] },
    head: [['Metric', 'Value', 'Notes']],
    body: [
      ['Predicted Delay', `${record.predictedDelayHours.toFixed(2)} hours`, 'XGBoost point estimate'],
      ['Theoretical Sailing Time', `${record.sailingHours.toFixed(2)} hours`, 'distance_nm / vessel_speed_knots'],
      ['Total Estimated Arrival (ETA)', `${record.etaHours.toFixed(2)} hours`, 'Sailing time + predicted delay'],
      ['Operational Status', status.label, 'Threshold: <2h On Schedule, 2-6h Moderate, >6h High'],
    ],
  });

  // Voyage & Environmental Tables
  const afterSummaryY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.text('2. Voyage & Environmental Conditions', 14, afterSummaryY);

  autoTable(doc, {
    startY: afterSummaryY + 3,
    theme: 'striped',
    headStyles: { fillColor: [21, 31, 48], textColor: [248, 250, 252], fontSize: 9 },
    bodyStyles: { fontSize: 9, textColor: [30, 41, 59] },
    head: [['Parameter', 'Value', 'Parameter', 'Value']],
    body: [
      ['Origin Port', payload.origin, 'Wind Speed', `${payload.wind_speed_knots.toFixed(1)} knots`],
      ['Destination Port', payload.destination, 'Wave Height', `${payload.wave_height_m.toFixed(2)} m`],
      ['Corridor Distance', `${payload.distance_nm.toFixed(0)} NM`, 'Port Congestion', `${payload.port_congestion_level.toFixed(2)} (0-1)`],
      ['Vessel Type', payload.vessel_type, 'Vessel Speed', `${payload.vessel_speed_knots.toFixed(1)} knots`],
    ],
  });

  // Route Corridor Schematic
  const afterEnvY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.text('3. Route Corridor Visualization', 14, afterEnvY);

  const waypoints = getRouteWaypoints(payload.origin, payload.destination);
  const boxX = 14;
  const boxY = afterEnvY + 3;
  const boxW = 182;
  const boxH = 38;
  doc.setFillColor(15, 23, 42);
  doc.setDrawColor(51, 65, 85);
  doc.rect(boxX, boxY, boxW, boxH, 'FD');

  const lats = waypoints.map((p) => p[0]);
  const lons = waypoints.map((p) => p[1]);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLon = Math.min(...lons);
  const maxLon = Math.max(...lons);
  const latSpan = Math.max(maxLat - minLat, 1);
  const lonSpan = Math.max(maxLon - minLon, 1);
  const padX = 24;
  const padY = 9;

  const projected = waypoints.map(([lat, lon]) => [
    boxX + padX + ((lon - minLon) / lonSpan) * (boxW - 2 * padX),
    boxY + boxH - padY - ((lat - minLat) / latSpan) * (boxH - 2 * padY),
  ]);

  doc.setDrawColor(6, 182, 212);
  doc.setLineWidth(0.7);
  for (let i = 0; i < projected.length - 1; i++) {
    doc.line(projected[i][0], projected[i][1], projected[i + 1][0], projected[i + 1][1]);
  }
  projected.forEach(([px, py], i) => {
    if (i === 0) doc.setFillColor(16, 185, 129);
    else if (i === projected.length - 1) doc.setFillColor(59, 130, 246);
    else doc.setFillColor(148, 163, 184);
    doc.circle(px, py, i === 0 || i === projected.length - 1 ? 2 : 1, 'F');
  });

  doc.setTextColor(248, 250, 252);
  doc.setFontSize(8.5);
  doc.text(
    pdfSafe(`${payload.origin} -> ${payload.destination} (${payload.distance_nm.toFixed(0)} NM, ${waypoints.length} waypoints)`),
    boxX + 4,
    boxY + 6,
  );

  // Delay Factor Analysis
  const afterMapY = boxY + boxH + 8;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.text('4. Delay Factor Analysis (XGBoost Feature Importances)', 14, afterMapY);

  autoTable(doc, {
    startY: afterMapY + 3,
    theme: 'grid',
    headStyles: { fillColor: [21, 31, 48], textColor: [248, 250, 252], fontSize: 9 },
    bodyStyles: { fontSize: 9, textColor: [30, 41, 59] },
    head: [['Feature', 'Model Importance', 'Input Value']],
    body:
      record.factors.length > 0
        ? record.factors.map((f) => [
            FEATURE_LABELS[f.feature] ?? f.feature,
            f.importance.toFixed(4),
            f.value.toFixed(3),
          ])
        : [['No non-zero feature importances returned', '-', '-']],
  });

  // AI Explanation
  const afterFactorsY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.text('5. AI Explanation', 14, afterFactorsY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  const wrapped = doc.splitTextToSize(
    pdfSafe(record.explanation || 'No explanation text returned by /explain.'),
    182,
  );
  doc.text(wrapped, 14, afterFactorsY + 6);

  // Footer
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Generated by OceanDelay AI from live XGBoost prediction output. No fabricated metrics.',
    105,
    287,
    { align: 'center' },
  );

  const safeTs = record.timestamp.replace(/[: ]/g, '-');
  doc.save(`OceanDelay_AI_${record.runId}_${safeTs}.pdf`);
}
