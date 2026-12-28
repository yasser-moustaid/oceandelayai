export type PortName = 'Tanger Med' | 'Casablanca' | 'Dakar';
export type VesselType = 'Container' | 'Tanker' | 'Ro-Ro';

export type PageId =
  | 'dashboard'
  | 'planner'
  | 'tracking'
  | 'predictions'
  | 'analytics'
  | 'reports'
  | 'settings';

export interface VoyageInput {
  origin: PortName;
  destination: PortName;
  distance_nm: number;
  vessel_speed_knots: number;
  vessel_type: VesselType;
  wind_speed_knots: number;
  wave_height_m: number;
  port_congestion_level: number;
}

export interface PlannerFormState {
  origin: PortName;
  destination: PortName;
  vessel_type: VesselType;
  vessel_speed_knots: number;
  wind_speed_knots: number;
  wave_height_m: number;
  port_congestion_level: number;
}

export interface WeatherRoutingConfig {
  enabled: boolean;
  detour_percent: number;
  vessel_speed_knots: number;
  wind_speed_knots: number;
  wave_height_m: number;
}

export interface WeatherRoutingComparison {
  detourPercent: number;
  routedDistanceNm: number;
  vesselSpeedKnots: number;
  windSpeedKnots: number;
  waveHeightM: number;
  sailingHours: number;
  predictedDelayHours: number;
  etaHours: number;
  explanation: string;
}

export interface PredictionInterval {
  p10_delay_hours: number;
  p50_delay_hours: number;
  p90_delay_hours: number;
  p10_eta_hours: number;
  p90_eta_hours: number;
  nominal_coverage: number;
  empirical_coverage: number;
}

export interface PredictResponse {
  predicted_delay_hours: number;
  eta_hours: number;
  prediction_interval?: PredictionInterval;
}

export interface FeatureFactor {
  feature: string;
  importance: number;
  contribution_hours?: number;
  direction?: 'increases' | 'decreases' | 'neutral';
  value: number;
}

export interface ExplainResponse {
  predicted_delay_hours: number;
  base_value_hours?: number;
  xai_method?: string;
  explanation_engine?: string;
  factors: FeatureFactor[];
  explanation: string;
}

export interface PredictionRecord {
  runId: string;
  timestamp: string;
  payload: VoyageInput;
  sailingHours: number;
  predictedDelayHours: number;
  etaHours: number;
  predictionInterval?: PredictionInterval | null;
  baseValueHours?: number;
  xaiMethod?: string;
  explanationEngine?: string;
  factors: FeatureFactor[];
  explanation: string;
  weatherRouting?: WeatherRoutingComparison | null;
}

export interface WhatIfResult {
  baselineRunId: string;
  payload: VoyageInput;
  sailingHours: number;
  predictedDelayHours: number;
  etaHours: number;
  predictionInterval?: PredictionInterval | null;
  explanation: string;
}

export interface HistoricalVoyageRow {
  origin: PortName;
  destination: PortName;
  distance_nm: number;
  vessel_speed_knots: number;
  vessel_type: VesselType;
  wind_speed_knots: number;
  wave_height_m: number;
  port_congestion_level: number;
  actual_delay_hours: number;
  route: string;
  theoretical_sailing_hours: number;
  actual_eta_hours: number;
}

export interface EvaluatedSampleRow {
  route: string;
  vessel_type: VesselType;
  actual_delay_hours: number;
  predicted_delay_hours: number;
  actual_eta_hours: number;
  predicted_eta_hours: number;
  abs_error_hours: number;
}

export interface ModelMetadata {
  model_version: string;
  algorithm: string;
  uncertainty_method: string;
  xai_method: string;
  xgboost_version: string;
  sklearn_version: string;
  trained_at: string;
  evaluated_at: string;
  dataset_source: string;
  is_synthetic_data: boolean;
  dataset_size: number;
  train_size: number;
  test_size: number;
  num_raw_features: number;
  num_encoded_features: number;
  target_column: string;
  missing_values: number;
  duplicate_records: number;
}

export interface HeldOutPoint {
  route: string;
  vessel_type: VesselType;
  actual_delay_hours: number;
  predicted_delay_hours: number;
  residual_hours: number;
  abs_error_hours: number;
  p10_delay_hours: number;
  p90_delay_hours: number;
  actual_eta_hours: number;
  predicted_eta_hours: number;
}

export interface FeatureAnalysisItem {
  feature: string;
  gain_importance: number;
  permutation_importance_mean: number;
  permutation_importance_std: number;
  target_pearson_corr: number | null;
}

export interface EvaluationReport {
  model_version: string;
  evaluated_at: string;
  split: string;
  sample_count: number;
  metrics: {
    mae_hours: number;
    rmse_hours: number;
    mape_pct: number | null;
    mape_details: {
      mape_pct: number | null;
      evaluated_count: number;
      excluded_near_zero: number;
      threshold_hours: number;
    };
    r2_score: number;
  };
  prediction_interval: {
    nominal_coverage: number;
    empirical_coverage: number;
    mean_width_hours: number;
    lower_quantile: number;
    upper_quantile: number;
  };
  residual_summary: {
    mean_hours: number;
    std_hours: number;
    min_hours: number;
    max_hours: number;
    histogram: { label: string; count: number }[];
  };
  feature_analysis: FeatureAnalysisItem[];
  held_out_points: HeldOutPoint[];
}
