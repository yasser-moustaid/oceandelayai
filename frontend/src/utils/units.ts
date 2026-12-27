export type DistanceUnit = 'nm' | 'km';
export type SpeedUnit = 'kn' | 'kmh';
export type WaveUnit = 'm' | 'ft';

export interface UnitPreferences {
  distance: DistanceUnit;
  speed: SpeedUnit;
  wave: WaveUnit;
}

export const DEFAULT_UNITS: UnitPreferences = {
  distance: 'nm',
  speed: 'kn',
  wave: 'm',
};

const UNITS_STORAGE_KEY = 'oceandelay_units_v1';

export function loadSavedUnits(): UnitPreferences {
  try {
    const raw = window.localStorage.getItem(UNITS_STORAGE_KEY);
    if (!raw) return DEFAULT_UNITS;
    const parsed = JSON.parse(raw) as Partial<UnitPreferences>;
    return {
      distance: parsed.distance === 'km' ? 'km' : 'nm',
      speed: parsed.speed === 'kmh' ? 'kmh' : 'kn',
      wave: parsed.wave === 'ft' ? 'ft' : 'm',
    };
  } catch {
    return DEFAULT_UNITS;
  }
}

export function saveUnits(units: UnitPreferences): void {
  try {
    window.localStorage.setItem(UNITS_STORAGE_KEY, JSON.stringify(units));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

const NM_TO_KM = 1.852;
const M_TO_FT = 3.28084;

export function convertDistance(nm: number, unit: DistanceUnit): number {
  return unit === 'km' ? nm * NM_TO_KM : nm;
}

export function convertSpeed(knots: number, unit: SpeedUnit): number {
  return unit === 'kmh' ? knots * NM_TO_KM : knots;
}

export function convertWaveHeight(meters: number, unit: WaveUnit): number {
  return unit === 'ft' ? meters * M_TO_FT : meters;
}

export function distanceUnitLabel(unit: DistanceUnit): string {
  return unit === 'km' ? 'km' : 'NM';
}

export function speedUnitLabel(unit: SpeedUnit): string {
  return unit === 'kmh' ? 'km/h' : 'kn';
}

export function waveUnitLabel(unit: WaveUnit): string {
  return unit === 'ft' ? 'ft' : 'm';
}

export function formatDistance(nm: number, unit: DistanceUnit): string {
  if (unit === 'km') {
    return `${(nm * NM_TO_KM).toFixed(0)} km`;
  }
  return `${nm.toFixed(0)} NM`;
}

export function formatSpeed(knots: number, unit: SpeedUnit): string {
  if (unit === 'kmh') {
    return `${(knots * NM_TO_KM).toFixed(1)} km/h`;
  }
  return `${knots.toFixed(1)} kn`;
}

export function formatWaveHeight(meters: number, unit: WaveUnit): string {
  if (unit === 'ft') {
    return `${(meters * M_TO_FT).toFixed(1)} ft`;
  }
  return `${meters.toFixed(2)} m`;
}
