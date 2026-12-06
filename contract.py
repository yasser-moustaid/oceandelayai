"""Contrat de données partagé par le livrable OceanDelay AI."""

PORTS = ("Tanger Med", "Casablanca", "Dakar")
DISTANCES_NM = {
    ("Tanger Med", "Casablanca"): 280.0,
    ("Casablanca", "Tanger Med"): 280.0,
    ("Casablanca", "Dakar"): 1300.0,
    ("Dakar", "Casablanca"): 1300.0,
    ("Tanger Med", "Dakar"): 1450.0,
    ("Dakar", "Tanger Med"): 1450.0,
}
FEATURE_COLUMNS = [
    "origin",
    "destination",
    "distance_nm",
    "vessel_speed_knots",
    "vessel_type",
    "wind_speed_knots",
    "wave_height_m",
    "port_congestion_level",
]
TARGET_COLUMN = "actual_delay_hours"
VESSEL_TYPES = ("Container", "Tanker", "Ro-Ro")
