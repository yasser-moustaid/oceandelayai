"""Streamlit and Folium prototype dashboard for OceanDelay AI."""

from __future__ import annotations

import os

import requests
import folium
import streamlit as st
from streamlit_folium import st_folium

from contract import DISTANCES_NM, PORTS

API_URL = os.getenv("OCEANDELAY_API_URL", "http://localhost:8000").rstrip("/")
COORDINATES = {
    "Tanger Med": (35.88, -5.50),
    "Casablanca": (33.60, -7.62),
    "Dakar": (14.69, -17.45),
}
ROUTES = {
    ("Tanger Med", "Casablanca"): [
        COORDINATES["Tanger Med"], (35.75, -5.85), (35.65, -6.10), COORDINATES["Casablanca"]
    ],
    ("Casablanca", "Dakar"): [
        COORDINATES["Casablanca"], (31.00, -15.00), (29.50, -18.80),
        (27.00, -19.00), (20.00, -20.00), COORDINATES["Dakar"]
    ],
    ("Tanger Med", "Dakar"): [
        COORDINATES["Tanger Med"], (35.75, -5.85), (35.65, -6.10),
        (29.50, -18.80), (27.00, -19.00), (20.00, -20.00),
        COORDINATES["Dakar"]
    ],
}


def route_points(origin: str, destination: str) -> list[tuple[float, float]]:
    points = ROUTES.get((origin, destination))
    if points:
        return points
    return list(reversed(ROUTES[(destination, origin)]))


def payload(origin: str, destination: str, speed: float, vessel_type: str,
            wind: float, wave: float, congestion: float) -> dict[str, object]:
    return {
        "origin": origin,
        "destination": destination,
        "distance_nm": DISTANCES_NM[(origin, destination)],
        "vessel_speed_knots": speed,
        "vessel_type": vessel_type,
        "wind_speed_knots": wind,
        "wave_height_m": wave,
        "port_congestion_level": congestion,
    }


st.set_page_config(page_title="OceanDelay AI", layout="wide")
st.title("OceanDelay AI")
st.caption("Maritime delay prediction and route visualization: Tanger Med - Casablanca - Dakar")

with st.sidebar:
    st.header("Voyage Scenario")
    origin = st.selectbox("Origin", PORTS, index=0)
    destination_options = [port for port in PORTS if port != origin]
    destination = st.selectbox("Destination", destination_options)
    vessel_type = st.selectbox("Vessel Type", ["Container", "Tanker", "Ro-Ro"])
    speed = st.slider("Vessel Speed (knots)", 12.0, 22.0, 18.0)
    wind = st.slider("Wind Speed (knots)", 0.0, 50.0, 18.0)
    wave = st.slider("Wave Height (m)", 0.1, 5.0, 1.8)
    congestion = st.slider("Port Congestion Level", 0.0, 1.0, 0.35)

data = payload(origin, destination, speed, vessel_type, wind, wave, congestion)
points = route_points(origin, destination)
center = ((points[0][0] + points[-1][0]) / 2, (points[0][1] + points[-1][1]) / 2)
map_view = folium.Map(location=center, zoom_start=4, tiles="OpenStreetMap")
folium.PolyLine(points, color="#1565c0", weight=4, tooltip="Planned corridor").add_to(map_view)
for port, coordinates in COORDINATES.items():
    folium.Marker(coordinates, tooltip=port, icon=folium.Icon(color="blue")).add_to(map_view)
folium.Marker(
    points[len(points) // 2],
    tooltip="Selected vessel",
    icon=folium.Icon(color="red", icon="ship", prefix="fa"),
).add_to(map_view)

left, right = st.columns([1.5, 1])
with left:
    st_folium(map_view, width=850, height=560, returned_objects=[])
with right:
    st.subheader("Prediction Results")
    if st.button("Predict & Explain", type="primary"):
        try:
            prediction = requests.post(f"{API_URL}/predict", json=data, timeout=10)
            prediction.raise_for_status()
            result = prediction.json()
            st.metric("Predicted Delay", f"{result['predicted_delay_hours']:.2f} h")
            st.metric("Total ETA", f"{result['eta_hours']:.2f} h")

            explanation = requests.post(f"{API_URL}/explain", json=data, timeout=30)
            explanation.raise_for_status()
            details = explanation.json()
            st.markdown("**AI Explanation**")
            st.write(details["explanation"])
            st.markdown("**Local TreeSHAP Drivers**")
            st.json(details["factors"])
        except requests.RequestException as exc:
            st.error(f"API unreachable: {exc}")
