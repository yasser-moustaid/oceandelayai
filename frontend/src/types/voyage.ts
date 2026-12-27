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

export interface PredictResponse {
  predicted_delay_hours: number;
  eta_hours: number;
}

export interface FeatureFactor {
  feature: string;
  importance: number;
  value: number;
}

export interface ExplainResponse {
  predicted_delay_hours: number;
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
