import type { PlannerFormState, PortName, VesselType, VoyageInput } from '../types/voyage';

export const PORTS: readonly PortName[] = ['Tanger Med', 'Casablanca', 'Dakar'];
export const VESSEL_TYPES: readonly VesselType[] = ['Container', 'Tanker', 'Ro-Ro'];

export const DISTANCES_NM: Record<string, number> = {
  'Tanger Med->Casablanca': 280.0,
  'Casablanca->Tanger Med': 280.0,
  'Casablanca->Dakar': 1300.0,
  'Dakar->Casablanca': 1300.0,
  'Tanger Med->Dakar': 1450.0,
  'Dakar->Tanger Med': 1450.0,
};

export const INPUT_DEFAULTS: PlannerFormState = {
  origin: 'Tanger Med',
  destination: 'Casablanca',
  vessel_type: 'Container',
  vessel_speed_knots: 18.0,
  wind_speed_knots: 18.0,
  wave_height_m: 1.8,
  port_congestion_level: 0.35,
};

export const INPUT_RANGES = {
  vessel_speed_knots: { min: 12.0, max: 22.0, step: 0.1 },
  wind_speed_knots: { min: 0.0, max: 50.0, step: 0.5 },
  wave_height_m: { min: 0.1, max: 5.0, step: 0.1 },
  port_congestion_level: { min: 0.0, max: 1.0, step: 0.01 },
} as const;

export const PORT_COORDINATES: Record<PortName, [number, number]> = {
  'Tanger Med': [35.88, -5.5],
  Casablanca: [33.6, -7.62],
  Dakar: [14.69, -17.45],
};

export const PORT_METADATA: Record<
  PortName,
  { country: string; code: string; corridor: string }
> = {
  'Tanger Med': { country: 'Morocco', code: 'MAPTM', corridor: 'Strait of Gibraltar' },
  Casablanca: { country: 'Morocco', code: 'MACAS', corridor: 'Atlantic Coast' },
  Dakar: { country: 'Senegal', code: 'SNDKR', corridor: 'West Africa Atlantic' },
};

const ROUTE_WAYPOINTS: Record<string, [number, number][]> = {
  'Tanger Med->Casablanca': [
    PORT_COORDINATES['Tanger Med'],
    [35.75, -5.85],
    [35.65, -6.1],
    PORT_COORDINATES['Casablanca'],
  ],
  'Casablanca->Dakar': [
    PORT_COORDINATES['Casablanca'],
    [31.0, -15.0],
    [29.5, -18.8],
    [27.0, -19.0],
    [20.0, -20.0],
    PORT_COORDINATES['Dakar'],
  ],
  'Tanger Med->Dakar': [
    PORT_COORDINATES['Tanger Med'],
    [35.75, -5.85],
    [35.65, -6.1],
    [29.5, -18.8],
    [27.0, -19.0],
    [20.0, -20.0],
    PORT_COORDINATES['Dakar'],
  ],
};

export const FEATURE_LABELS: Record<string, string> = {
  port_congestion_level: 'Port Congestion Level',
  wave_height_m: 'Wave Height (m)',
  wind_speed_knots: 'Wind Speed (knots)',
  vessel_speed_knots: 'Vessel Speed (knots)',
  distance_nm: 'Route Distance (NM)',
  'origin_Tanger Med': 'Origin: Tanger Med',
  origin_Casablanca: 'Origin: Casablanca',
  origin_Dakar: 'Origin: Dakar',
  'destination_Tanger Med': 'Destination: Tanger Med',
  destination_Casablanca: 'Destination: Casablanca',
  destination_Dakar: 'Destination: Dakar',
  vessel_type_Container: 'Vessel Type: Container',
  vessel_type_Tanker: 'Vessel Type: Tanker',
  'vessel_type_Ro-Ro': 'Vessel Type: Ro-Ro',
};

export function getRouteDistanceNm(origin: PortName, destination: PortName): number {
  return DISTANCES_NM[`${origin}->${destination}`] ?? 0;
}

export function getRouteWaypoints(origin: PortName, destination: PortName): [number, number][] {
  const direct = ROUTE_WAYPOINTS[`${origin}->${destination}`];
  if (direct) return direct;
  const reverse = ROUTE_WAYPOINTS[`${destination}->${origin}`];
  if (reverse) return [...reverse].reverse();
  return [PORT_COORDINATES[origin], PORT_COORDINATES[destination]];
}

export function buildVoyagePayload(form: PlannerFormState): VoyageInput {
  return {
    origin: form.origin,
    destination: form.destination,
    distance_nm: getRouteDistanceNm(form.origin, form.destination),
    vessel_speed_knots: Number(form.vessel_speed_knots),
    vessel_type: form.vessel_type,
    wind_speed_knots: Number(form.wind_speed_knots),
    wave_height_m: Number(form.wave_height_m),
    port_congestion_level: Number(form.port_congestion_level),
  };
}

export function classifyDelay(delayHours: number): {
  label: string;
  tone: 'success' | 'warning' | 'danger';
} {
  if (delayHours < 2.0) return { label: 'On Schedule', tone: 'success' };
  if (delayHours < 6.0) return { label: 'Moderate Delay', tone: 'warning' };
  return { label: 'High Delay Risk', tone: 'danger' };
}
