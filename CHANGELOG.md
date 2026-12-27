# Changelog

All notable changes to **OceanDelay AI** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [1.1.0] - 2026-12-27

### Added
- React 18 + TypeScript + Vite + Tailwind CSS v4 web workspace (`frontend/`) with 7 operational pages: Dashboard, Voyage Planner, Live Tracking, AI Predictions, Analytics, Reports (PDF/JSON export), and Settings.
- Dynamic animated vessel simulation and trajectory playback on the Live Tracking Leaflet map (Play/Pause, speed multipliers `1×–10×`, scrubber, interactive waypoints, trajectory legs panel, 4 basemap themes, OpenSeaMap seamarks overlay, and Follow/Expand controls).
- Repository documentation suite (`docs/ARCHITECTURE.md`, `docs/API.md`, `docs/SETUP.md`, `docs/DEPLOYMENT.md`, `docs/TESTING.md`, `docs/images/architecture-diagram.png`), `examples/sample-config.yml`, and governance files (`LICENSE`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, `.editorconfig`).

### Changed
- Streamlined the UI by removing backend connection diagnostics, `/health` status badges, and placeholder unavailable sections so the interface stays focused on maritime voyage planning, tracking, prediction, analytics, and reporting.
- Updated `.gitignore` to exclude Node.js dependencies (`node_modules/`), Vite build output (`frontend/dist/`), TypeScript incremental cache (`*.tsbuildinfo`), and environment/OS artifacts.

## [1.0.0] - 2026-12-13

### Added
- Shared maritime data contract in `contract.py` for the **Tanger Med – Casablanca – Dakar** corridor.
- Synthetic voyage data simulator (`simulator.py`) generating `data.csv` (2,000 trips).
- XGBoost regression training pipeline (`train_model.py`) outputting `model.json` and `features.json`.
- FastAPI inference and explainability service (`api.py`) with `/health`, `/predict`, and `/explain`, optional `X-API-Key` protection, and OpenAI `gpt-4o-mini` + local fallback explanations.
- Rapid prototype dashboard (`dashboard.py`) using Streamlit and Folium.
