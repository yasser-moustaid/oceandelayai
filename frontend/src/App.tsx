import { useEffect, useState } from 'react';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { buildVoyagePayload, INPUT_DEFAULTS } from './config/contract';
import { AiPredictionsPage } from './pages/AiPredictionsPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { DashboardPage } from './pages/DashboardPage';
import { LiveTrackingPage } from './pages/LiveTrackingPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { VoyagePlannerPage } from './pages/VoyagePlannerPage';
import {
  evaluateSampleViaApi,
  fetchEvaluationReport,
  fetchModelMetadata,
  requestExplanation,
  requestPrediction,
} from './services/api';
import { loadHistoricalDataset } from './services/dataset';
import {
  loadSavedUnits,
  saveUnits,
  type UnitPreferences,
} from './utils/units';
import type {
  EvaluatedSampleRow,
  EvaluationReport,
  HistoricalVoyageRow,
  ModelMetadata,
  PageId,
  PlannerFormState,
  PredictionRecord,
  WeatherRoutingComparison,
  WeatherRoutingConfig,
  WhatIfResult,
} from './types/voyage';

const HISTORY_STORAGE_KEY = 'oceandelay_voyage_history_v1';

function generateVoyageId(): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randBytes = new Uint8Array(3);
  window.crypto.getRandomValues(randBytes);
  const hex = Array.from(randBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  return `ODV-${datePart}-${hex}`;
}

function loadSessionHistory(): PredictionRecord[] {
  try {
    const raw = window.sessionStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PredictionRecord[]) : [];
  } catch {
    return [];
  }
}

function saveSessionHistory(records: PredictionRecord[]): void {
  try {
    window.sessionStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage quota errors
  }
}

const DEFAULT_WEATHER_ROUTING: WeatherRoutingConfig = {
  enabled: false,
  detour_percent: 8,
  vessel_speed_knots: 18.0,
  wind_speed_knots: 10.0,
  wave_height_m: 1.0,
};

const PAGE_TITLES: Record<PageId, string> = {
  dashboard: 'Operations Dashboard',
  planner: 'Voyage Planner',
  tracking: 'Live Tracking',
  predictions: 'AI Predictions',
  analytics: 'Analytics',
  reports: 'Reports',
  settings: 'Settings',
};

export function App() {
  const [activePage, setActivePage] = useState<PageId>('dashboard');
  const [dataset, setDataset] = useState<HistoricalVoyageRow[]>([]);
  const [datasetLoading, setDatasetLoading] = useState<boolean>(true);
  const [evaluationReport, setEvaluationReport] = useState<EvaluationReport | null>(null);
  const [modelMetadata, setModelMetadata] = useState<ModelMetadata | null>(null);

  const [plannerForm, setPlannerForm] = useState<PlannerFormState>(INPUT_DEFAULTS);
  const [weatherRouting, setWeatherRouting] = useState<WeatherRoutingConfig>(
    DEFAULT_WEATHER_ROUTING,
  );
  const [units, setUnits] = useState<UnitPreferences>(() => loadSavedUnits());
  const [history, setHistory] = useState<PredictionRecord[]>(() => loadSessionHistory());
  const [predicting, setPredicting] = useState<boolean>(false);
  const [predictError, setPredictError] = useState<string | null>(null);

  const [whatIfResult, setWhatIfResult] = useState<WhatIfResult | null>(null);
  const [runningWhatIf, setRunningWhatIf] = useState<boolean>(false);
  const [whatIfError, setWhatIfError] = useState<string | null>(null);

  const [evaluatedSample, setEvaluatedSample] = useState<EvaluatedSampleRow[]>([]);
  const [evaluatingSample, setEvaluatingSample] = useState<boolean>(false);

  useEffect(() => {
    void loadHistoricalDataset()
      .then((rows) => setDataset(rows))
      .finally(() => setDatasetLoading(false));
    void fetchEvaluationReport().then((rep) => setEvaluationReport(rep));
    void fetchModelMetadata().then((meta) => setModelMetadata(meta));
  }, []);

  useEffect(() => {
    saveSessionHistory(history);
  }, [history]);

  const handleSubmitPrediction = async () => {
    setPredicting(true);
    setPredictError(null);
    try {
      const payload = buildVoyagePayload(plannerForm);
      const baseRequests = Promise.all([
        requestPrediction(payload),
        requestExplanation(payload),
      ]);

      let weatherRoutingPromise: Promise<WeatherRoutingComparison | null> =
        Promise.resolve(null);

      if (weatherRouting.enabled) {
        const routedPayload = buildVoyagePayload({
          ...plannerForm,
          vessel_speed_knots: weatherRouting.vessel_speed_knots,
          wind_speed_knots: weatherRouting.wind_speed_knots,
          wave_height_m: weatherRouting.wave_height_m,
        });
        weatherRoutingPromise = Promise.all([
          requestPrediction(routedPayload),
          requestExplanation(routedPayload),
        ]).then(([routedPred, routedExpl]) => {
          const routedDistanceNm =
            Math.round(
              payload.distance_nm * (1 + weatherRouting.detour_percent / 100) * 10,
            ) / 10;
          const routedSailingHours =
            Math.round((routedDistanceNm / weatherRouting.vessel_speed_knots) * 100) /
            100;
          const routedEtaHours =
            Math.round((routedSailingHours + routedPred.predicted_delay_hours) * 100) /
            100;
          return {
            detourPercent: weatherRouting.detour_percent,
            routedDistanceNm,
            vesselSpeedKnots: weatherRouting.vessel_speed_knots,
            windSpeedKnots: weatherRouting.wind_speed_knots,
            waveHeightM: weatherRouting.wave_height_m,
            sailingHours: routedSailingHours,
            predictedDelayHours: routedPred.predicted_delay_hours,
            etaHours: routedEtaHours,
            explanation: routedExpl.explanation,
          };
        });
      }

      const [[pred, expl], weatherRoutingComparison] = await Promise.all([
        baseRequests,
        weatherRoutingPromise,
      ]);

      const sailingHours =
        Math.round((payload.distance_nm / payload.vessel_speed_knots) * 100) / 100;
      const runId = generateVoyageId();
      const timestamp = new Date().toISOString().replace('T', ' ').slice(0, 19);

      const record: PredictionRecord = {
        runId,
        timestamp,
        payload,
        sailingHours,
        predictedDelayHours: pred.predicted_delay_hours,
        etaHours: pred.eta_hours,
        predictionInterval: pred.prediction_interval ?? null,
        baseValueHours: expl.base_value_hours,
        xaiMethod: expl.xai_method,
        explanationEngine: expl.explanation_engine,
        factors: expl.factors,
        explanation: expl.explanation,
        weatherRouting: weatherRoutingComparison,
      };
      setHistory((prev) => [record, ...prev]);
      setWhatIfResult(null);
      setActivePage('predictions');
    } catch (err) {
      setPredictError(err instanceof Error ? err.message : 'Prediction request failed.');
    } finally {
      setPredicting(false);
    }
  };

  const handleRunWhatIf = async (simForm: PlannerFormState) => {
    const latest = history[0];
    if (!latest) return;
    setRunningWhatIf(true);
    setWhatIfError(null);
    try {
      const payload = buildVoyagePayload(simForm);
      const [pred, expl] = await Promise.all([
        requestPrediction(payload),
        requestExplanation(payload),
      ]);
      const sailingHours =
        Math.round((payload.distance_nm / payload.vessel_speed_knots) * 100) / 100;
      setWhatIfResult({
        baselineRunId: latest.runId,
        payload,
        sailingHours,
        predictedDelayHours: pred.predicted_delay_hours,
        etaHours: pred.eta_hours,
        predictionInterval: pred.prediction_interval ?? null,
        explanation: expl.explanation,
      });
    } catch (err) {
      setWhatIfError(err instanceof Error ? err.message : 'What-If simulation failed.');
    } finally {
      setRunningWhatIf(false);
    }
  };

  const handleRunSampleEvaluation = async () => {
    if (dataset.length === 0) return;
    setEvaluatingSample(true);
    try {
      const sampleRows = await evaluateSampleViaApi(dataset, 40);
      setEvaluatedSample(sampleRows);
    } finally {
      setEvaluatingSample(false);
    }
  };

  const handleUpdateUnits = (nextUnits: UnitPreferences) => {
    setUnits(nextUnits);
    saveUnits(nextUnits);
  };

  const handleClearSession = () => {
    setHistory([]);
    try {
      window.sessionStorage.removeItem(HISTORY_STORAGE_KEY);
    } catch {
      // Ignore
    }
    setWhatIfResult(null);
    setEvaluatedSample([]);
    setPlannerForm(INPUT_DEFAULTS);
    setWeatherRouting(DEFAULT_WEATHER_ROUTING);
    setPredictError(null);
    setWhatIfError(null);
  };

  const latestPrediction = history[0] ?? null;
  const pageTitle = PAGE_TITLES[activePage];

  return (
    <div className="flex h-screen overflow-hidden bg-[#F4F6F9] text-slate-900">
      <Sidebar
        activePage={activePage}
        onSelectPage={setActivePage}
        predictionCount={history.length}
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <TopBar
          title={pageTitle}
          activePage={activePage}
          onNavigate={setActivePage}
        />

        <main
          className={`flex-1 ${
            activePage === 'dashboard'
              ? 'overflow-y-auto px-5 py-3.5 lg:overflow-hidden'
              : 'overflow-y-auto px-6 py-5'
          }`}
        >
          <div className={`mx-auto max-w-[1400px] ${activePage === 'dashboard' ? 'lg:h-full' : ''}`}>
            {activePage === 'dashboard' && (
              <DashboardPage
                dataset={dataset}
                datasetLoading={datasetLoading}
                history={history}
                evaluatedSample={evaluatedSample}
                evaluatingSample={evaluatingSample}
                onRunSampleEvaluation={handleRunSampleEvaluation}
                onNavigate={setActivePage}
              />
            )}

            {activePage === 'planner' && (
              <VoyagePlannerPage
                form={plannerForm}
                onChangeForm={setPlannerForm}
                weatherRouting={weatherRouting}
                onChangeWeatherRouting={setWeatherRouting}
                onResetForm={() => {
                  setPlannerForm(INPUT_DEFAULTS);
                  setWeatherRouting(DEFAULT_WEATHER_ROUTING);
                  setPredictError(null);
                }}
                onSubmitPrediction={handleSubmitPrediction}
                submitting={predicting}
                error={predictError}
                units={units}
              />
            )}

            {activePage === 'tracking' && (
              <LiveTrackingPage
                form={plannerForm}
                latestPrediction={latestPrediction}
                units={units}
                onNavigate={setActivePage}
              />
            )}

            {activePage === 'predictions' && (
              <AiPredictionsPage
                prediction={latestPrediction}
                whatIfResult={whatIfResult}
                runningWhatIf={runningWhatIf}
                whatIfError={whatIfError}
                onRunWhatIf={handleRunWhatIf}
                units={units}
                onNavigate={setActivePage}
              />
            )}

            {activePage === 'analytics' && (
              <AnalyticsPage
                dataset={dataset}
                evaluatedSample={evaluatedSample}
                evaluatingSample={evaluatingSample}
                onRunSampleEvaluation={handleRunSampleEvaluation}
                evaluationReport={evaluationReport}
                modelMetadata={modelMetadata}
              />
            )}

            {activePage === 'reports' && (
              <ReportsPage
                history={history}
                units={units}
                evaluationReport={evaluationReport}
                modelMetadata={modelMetadata}
                onNavigate={setActivePage}
              />
            )}

            {activePage === 'settings' && (
              <SettingsPage
                units={units}
                onChangeUnits={handleUpdateUnits}
                predictionCount={history.length}
                evalCount={evaluatedSample.length}
                onClearSession={handleClearSession}
              />
            )}
          </div>
        </main>
      </div>
    </div>
  );
}

export default App;
