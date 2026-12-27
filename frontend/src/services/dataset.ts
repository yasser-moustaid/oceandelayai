import Papa from 'papaparse';
import type { HistoricalVoyageRow, PortName, VesselType } from '../types/voyage';

export async function loadHistoricalDataset(): Promise<HistoricalVoyageRow[]> {
  const resp = await fetch('/local-data.csv');
  if (!resp.ok) {
    return [];
  }
  const csvText = await resp.text();
  const parsed = Papa.parse<Record<string, string>>(csvText, {
    header: true,
    skipEmptyLines: true,
  });

  const rows: HistoricalVoyageRow[] = [];
  for (const r of parsed.data) {
    if (!r.origin || !r.destination || !r.vessel_type) continue;
    const distance = Number(r.distance_nm);
    const speed = Number(r.vessel_speed_knots);
    const actualDelay = Number(r.actual_delay_hours);
    if (!Number.isFinite(distance) || !Number.isFinite(speed) || speed <= 0) continue;

    const sailing = Math.round((distance / speed) * 100) / 100;
    rows.push({
      origin: r.origin as PortName,
      destination: r.destination as PortName,
      distance_nm: distance,
      vessel_speed_knots: speed,
      vessel_type: r.vessel_type as VesselType,
      wind_speed_knots: Number(r.wind_speed_knots),
      wave_height_m: Number(r.wave_height_m),
      port_congestion_level: Number(r.port_congestion_level),
      actual_delay_hours: Number.isFinite(actualDelay) ? actualDelay : 0,
      route: `${r.origin} -> ${r.destination}`,
      theoretical_sailing_hours: sailing,
      actual_eta_hours: Math.round((sailing + (Number.isFinite(actualDelay) ? actualDelay : 0)) * 100) / 100,
    });
  }
  return rows;
}
