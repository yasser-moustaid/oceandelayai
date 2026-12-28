import type {
  EvaluatedSampleRow,
  EvaluationReport,
  ExplainResponse,
  HistoricalVoyageRow,
  ModelMetadata,
  PredictResponse,
  VoyageInput,
} from '../types/voyage';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '');
const API_KEY = import.meta.env.VITE_API_KEY || '';

function buildHeaders(): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (API_KEY && API_KEY.trim().length > 0) {
    headers['X-API-Key'] = API_KEY.trim();
  }
  return headers;
}

async function parseErrorDetail(resp: Response): Promise<string> {
  try {
    const data = await resp.json();
    if (data && typeof data === 'object' && 'detail' in data) {
      return String(data.detail);
    }
  } catch {
    // Fallback to HTTP status text
  }
  return `HTTP ${resp.status} ${resp.statusText}`;
}

export async function requestPrediction(payload: VoyageInput): Promise<PredictResponse> {
  const resp = await fetch(`${API_BASE}/predict`, {
    method: 'POST',
    headers: buildHeaders(),
    body: JSON.stringify(payload),
  });
  if (resp.status === 401) {
    throw new Error('Authentication required: invalid or missing API key.');
  }
  if (!resp.ok) {
    throw new Error(`Prediction error (${resp.status}): ${await parseErrorDetail(resp)}`);
  }
  return (await resp.json()) as PredictResponse;
}

export async function requestExplanation(payload: VoyageInput): Promise<ExplainResponse> {
  const resp = await fetch(`${API_BASE}/explain`, {
    method: 'POST',
    headers: buildHeaders(),
    body: JSON.stringify(payload),
  });
  if (resp.status === 401) {
    throw new Error('Authentication required: invalid or missing API key.');
  }
  if (!resp.ok) {
    throw new Error(`Explainability error (${resp.status}): ${await parseErrorDetail(resp)}`);
  }
  return (await resp.json()) as ExplainResponse;
}

export async function fetchEvaluationReport(): Promise<EvaluationReport | null> {
  try {
    const resp = await fetch(`${API_BASE}/evaluation`);
    if (!resp.ok) return null;
    return (await resp.json()) as EvaluationReport;
  } catch {
    return null;
  }
}

export async function fetchModelMetadata(): Promise<ModelMetadata | null> {
  try {
    const resp = await fetch(`${API_BASE}/metadata`);
    if (!resp.ok) return null;
    return (await resp.json()) as ModelMetadata;
  } catch {
    return null;
  }
}

export async function evaluateSampleViaApi(
  rows: HistoricalVoyageRow[],
  sampleSize = 40,
): Promise<EvaluatedSampleRow[]> {
  if (rows.length === 0) return [];
  const step = Math.max(1, Math.floor(rows.length / sampleSize));
  const picked: HistoricalVoyageRow[] = [];
  for (let i = 0; i < rows.length && picked.length < sampleSize; i += step) {
    picked.push(rows[i]);
  }

  const results = await Promise.all(
    picked.map(async (row): Promise<EvaluatedSampleRow> => {
      const payload: VoyageInput = {
        origin: row.origin,
        destination: row.destination,
        distance_nm: row.distance_nm,
        vessel_speed_knots: row.vessel_speed_knots,
        vessel_type: row.vessel_type,
        wind_speed_knots: row.wind_speed_knots,
        wave_height_m: row.wave_height_m,
        port_congestion_level: row.port_congestion_level,
      };
      const pred = await requestPrediction(payload);
      return {
        route: row.route,
        vessel_type: row.vessel_type,
        actual_delay_hours: Number(row.actual_delay_hours.toFixed(2)),
        predicted_delay_hours: Number(pred.predicted_delay_hours.toFixed(2)),
        actual_eta_hours: Number(row.actual_eta_hours.toFixed(2)),
        predicted_eta_hours: Number(pred.eta_hours.toFixed(2)),
        abs_error_hours: Number(
          Math.abs(pred.predicted_delay_hours - row.actual_delay_hours).toFixed(2),
        ),
      };
    }),
  );

  return results;
}
