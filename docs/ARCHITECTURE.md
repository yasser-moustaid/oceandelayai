# System Architecture — OceanDelay AI

![OceanDelay AI System Architecture](images/architecture-diagram.png)

## 1. Architectural Overview

OceanDelay AI separates offline data simulation and model training from real-time API inference and multi-page operational visualization, bound together by a single shared domain contract (`contract.py` and `frontend/src/config/contract.ts`).

### Core Layers

1. **Shared Domain Contract (`contract.py`, `frontend/src/config/contract.ts`)**
   - Defines `PORTS` (`Tanger Med`, `Casablanca`, `Dakar`), bidirectional `DISTANCES_NM` (`280.0`, `1300.0`, `1450.0`), `VESSEL_TYPES` (`Container`, `Tanker`, `Ro-Ro`), `FEATURE_COLUMNS` (8 input features), and `TARGET_COLUMN` (`actual_delay_hours`).
   - Ensures identical validation boundaries between Python training/inference and the TypeScript frontend.

2. **Synthetic Data Simulator (`simulator.py`)**
   - Generates `data.csv` (`2,000` trips by default, `seed=42`).
   - Computes `actual_delay_hours` strictly from observable features (`wind_speed_knots`, `wave_height_m`, `port_congestion_level`, `vessel_speed_knots`) plus Gaussian noise ($\sigma = 0.35\text{ h}$) to prevent data leakage.

3. **Machine Learning Pipeline (`train_model.py`)**
   - Loads `data.csv`, applies `pd.get_dummies` to `origin`, `destination`, and `vessel_type` (producing 14 aligned columns), and fits `xgboost.XGBRegressor` (`n_estimators=300`, `max_depth=5`, `learning_rate=0.05`, `subsample=0.9`, `colsample_bytree=0.9`).
   - Evaluates on an 80/20 split (`MAE: 0.310 h`, `RMSE: 0.391 h`, `R²: 0.9842`) and persists `model.json` + `features.json`.

4. **Inference & Explainability Service (`api.py`)**
   - Loads `model.json` and `features.json` at startup.
   - Aligns incoming JSON payloads to the exact 14-column training order using `.reindex(columns=features, fill_value=0)`.
   - Exposes `GET /health`, `POST /predict`, and `POST /explain` with optional `X-API-Key` header enforcement (`OCEANDELAY_API_KEY`).
   - Generates French natural-language explanations via OpenAI `gpt-4o-mini` when `OPENAI_API_KEY` is configured, or falls back deterministically to top XGBoost feature importances.

5. **User Interfaces**
   - **React + TypeScript SPA (`frontend/`)**: 7-page maritime operations workspace using Vite (`/api` proxy to FastAPI + `/local-data.csv` middleware), Recharts, Leaflet + OpenSeaMap, PapaParse, and jsPDF.
   - **Streamlit Prototype (`dashboard.py`)**: Single-file rapid prototype with Folium route mapping.

## 2. Repository Package Status

The root directory contains the complete working backend and `frontend/` application. Placeholder directories (`simulator/`, `ml/`, `agents/`, `api/`, `tests/`, `data/`, `docker-compose.yml`) represent the target modular package layout for future production refactoring.
