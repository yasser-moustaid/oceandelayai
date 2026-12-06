"""Simulation de voyages maritimes pour OceanDelay AI."""

from __future__ import annotations

import argparse
import random
from pathlib import Path

import pandas as pd

from contract import DISTANCES_NM, FEATURE_COLUMNS, PORTS, TARGET_COLUMN, VESSEL_TYPES


def simulate_trips(n_trips: int = 2000, seed: int = 42) -> pd.DataFrame:
    """Génère un historique cohérent avec le contrat de données du rapport."""
    if n_trips < 1:
        raise ValueError("n_trips doit être supérieur ou égal à 1.")

    rng = random.Random(seed)
    rows = []
    for _ in range(n_trips):
        origin, destination = rng.sample(PORTS, 2)
        distance = DISTANCES_NM[(origin, destination)]
        vessel_type = rng.choice(VESSEL_TYPES)
        speed = round(rng.uniform(12.0, 22.0), 2)
        wind = round(max(0.0, rng.gauss(18.0, 8.0)), 2)
        wave = round(max(0.1, rng.gauss(1.8, 0.8)), 2)
        congestion = round(rng.uniform(0.0, 1.0), 3)

        # Le retard est construit à partir des facteurs observables uniquement.
        weather_delay = max(0.0, wind - 20.0) * 0.12 + max(0.0, wave - 1.5) * 1.4
        congestion_delay = congestion * 10.0
        speed_effect = max(0.0, 18.0 - speed) * 0.08
        noise = rng.gauss(0.0, 0.35)
        delay = round(max(0.0, weather_delay + congestion_delay + speed_effect + noise), 2)

        rows.append(
            {
                "origin": origin,
                "destination": destination,
                "distance_nm": distance,
                "vessel_speed_knots": speed,
                "vessel_type": vessel_type,
                "wind_speed_knots": wind,
                "wave_height_m": wave,
                "port_congestion_level": congestion,
                TARGET_COLUMN: delay,
            }
        )
    return pd.DataFrame(rows, columns=FEATURE_COLUMNS + [TARGET_COLUMN])


def main() -> None:
    parser = argparse.ArgumentParser(description="Génère data.csv pour OceanDelay AI.")
    parser.add_argument("--trips", type=int, default=2000)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--output", type=Path, default=Path("data.csv"))
    args = parser.parse_args()

    data = simulate_trips(args.trips, args.seed)
    data.to_csv(args.output, index=False)
    print(f"{len(data)} voyages écrits dans {args.output}")
    print(f"Colonnes: {', '.join(data.columns)}")


if __name__ == "__main__":
    main()
