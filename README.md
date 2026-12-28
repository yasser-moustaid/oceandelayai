# OceanDelay AI — Maritime Voyage Delay Prediction & Explainability Platform

**OceanDelay AI** is an end-to-end machine learning and decision-support application designed to predict maritime transit delays, estimate total Estimated Time of Arrival (ETA), and explain delay drivers across the Atlantic corridor **Tanger Med – Casablanca – Dakar**.

This README documents the complete system—domain model, synthetic data simulator, XGBoost ML pipeline, FastAPI service, React + TypeScript operations dashboard, Streamlit prototype, and architectural critique—structured to support both daily engineering work and your **PFA (Projet de Fin d'Année) report**.

![OceanDelay AI System Architecture](docs/images/architecture-diagram.png)

---

## Table of Contents

1. [Project Objectives & Scope](#1-project-objectives--scope)
2. [Documentation & Repository Guide](#2-documentation--repository-guide)
3. [Repository Structure (Implemented vs. Scaffolded)](#3-repository-structure-implemented-vs-scaffolded)
4. [Shared Data Contract & Maritime Domain Model](#4-shared-data-contract--maritime-domain-model)
5. [Synthetic Voyage Simulator (`simulator.py`)](#5-synthetic-voyage-simulator-simulatorpy)
6. [Machine Learning Pipeline (`train_model.py`)](#6-machine-learning-pipeline-train_modelpy)
7. [FastAPI Backend & AI Explainability (`api.py`)](#7-fastapi-backend--ai-explainability-apipy)
8. [Web Applications (React SPA & Streamlit Prototype)](#8-web-applications-react-spa--streamlit-prototype)
9. [Installation, Configuration & Running Guide](#9-installation-configuration--running-guide)
10. [Architectural Critique, Limitations & Future Roadmap](#10-architectural-critique-limitations--future-roadmap)

---

## 1. Project Objectives & Scope

Maritime shipping along the Atlantic corridor linking Morocco (**Tanger Med**, **Casablanca**) and Senegal (**Dakar**) faces schedule uncertainty caused by port terminal congestion, sea state (wave height), marine wind conditions, and vessel cruising speed.

OceanDelay AI addresses three core operational goals:

1. **Delay & ETA Prediction**: Predict voyage delay (`predicted_delay_hours`) using an **XGBoost Regressor** trained on observable voyage, weather, and port-congestion features, then compute total ETA:
   $$\text{ETA}_{\text{hours}} = \frac{\text{distance}_{\text{nm}}}{\text{vessel\_speed\_knots}} + \text{predicted\_delay\_hours}$$
2. **Transparent AI Explainability**: Return the top contributing XGBoost feature importances (`model.feature_importances_`) paired with a concise natural-language explanation generated via OpenAI (`gpt-4o-mini`) or an automatic local deterministic fallback when no LLM key is available.
3. **Interactive Operational Decision Support**: Provide both a full multi-page **React + TypeScript** maritime operations web app (dashboard KPIs, voyage planner with weather-routing comparison, animated vessel trajectory tracking, What-If simulations, model evaluation analytics, and A4 PDF report export) and a lightweight **Streamlit + Folium** prototype.

---

## 2. Documentation & Repository Guide

| Document | Purpose |
| :--- | :--- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | System layers, data flow, and contract alignment details |
| [docs/API.md](docs/API.md) | REST endpoints, Pydantic schemas, auth (`X-API-Key`), and examples |
| [docs/SETUP.md](docs/SETUP.md) | Step-by-step local Python and Node.js environment setup |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Production build, Uvicorn workers, and reverse-proxy guidelines |
| [docs/TESTING.md](docs/TESTING.md) | Build checks, ML evaluation verification, and API smoke tests |
| [examples/sample-config.yml](examples/sample-config.yml) | Reference YAML configuration for ports, model, and API |
| [CHANGELOG.md](CHANGELOG.md) | Release history and notable changes |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Branching, contract synchronization, and verification checklist |
| [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) | Community participation standards |
| [SECURITY.md](SECURITY.md) | Vulnerability reporting policy and deployment security notes |
| [LICENSE](LICENSE) | MIT License |

---

## 3. Repository Structure (Implemented vs. Scaffolded)

This repository contains:
- The **working implementation** (root Python modules, trained artifacts, `frontend/`, and `docs/`).
- **Scaffolded modular placeholders** (`0`-byte files in `simulator/`, `ml/`, `agents/`, `api/`, `tests/`, `data/`, `docker-compose.yml`) reflecting the target modular package layout proposed in Chapter 2 of the PFA report.

```text
oceandelayai/
├── README.md
├── LICENSE
├── CHANGELOG.md
├── CONTRIBUTING.md
├── CODE_OF_CONDUCT.md
├── SECURITY.md
├── .gitignore
├── .editorconfig
├── .env.example
├── contract.py                  # Shared data contract (ports, distances, vessel types, features, target)
├── simulator.py                 # Synthetic maritime trip generator -> data.csv
├── train_model.py               # XGBoost training script -> model.json + features.json
├── api.py                       # FastAPI service (/health, /predict, /explain) + OpenAI/fallback
├── dashboard.py                 # Streamlit + Folium rapid prototype dashboard
├── requirements.txt             # Python dependencies
├── data.csv                     # Generated dataset (2,000 simulated voyages)
├── model.json                   # Trained XGBoost model artifact
├── features.json                # Ordered list of 14 one-hot encoded feature columns
│
├── docs/
│   ├── ARCHITECTURE.md
│   ├── API.md
│   ├── SETUP.md
│   ├── DEPLOYMENT.md
│   ├── TESTING.md
│   └── images/
│       └── architecture-diagram.png
│
├── examples/
│   └── sample-config.yml
│
├── frontend/                    # Full React 18 + TypeScript + Vite + Tailwind CSS v4 SPA
│   ├── index.html
│   ├── package.json
│   ├── tsconfig.json
│   ├── vite.config.ts           # Proxies /api -> FastAPI and serves /local-data.csv
│   └── src/
│       ├── App.tsx
│       ├── vite-env.d.ts
│       ├── config/contract.ts   # Frontend mirror of contract + coordinates & waypoints
│       ├── types/voyage.ts
│       ├── utils/units.ts       # NM/km, kn/km/h, m/ft conversions & localStorage persistence
│       ├── services/
│       │   ├── api.ts           # HTTP client for /predict, /explain, 40-row evaluation
│       │   ├── dataset.ts       # PapaParse CSV loader for /local-data.csv
│       │   └── pdfReport.ts     # Client-side A4 PDF report generator (jsPDF + autoTable)
│       ├── components/          # Sidebar, TopBar, KpiCard, StatusBadge, EmptyState
│       └── pages/               # Dashboard, VoyagePlanner, LiveTracking, AiPredictions,
│                                # Analytics, Reports, Settings
│
└── [Scaffolded Placeholders — currently 0-byte empty files]
    ├── simulator/               # __init__.py, config.py, engine.py, environment.py, generate_data.py, network.py
    ├── ml/                      # __init__.py, features.py, train.py, predict.py, explain.py
    ├── agents/                  # __init__.py, schemas.py, explainer.py, advisor.py
    ├── api/                     # __init__.py, main.py, schemas.py, routes/{predictions.py, vessels.py}
    ├── tests/                   # __init__.py, test_simulator.py
    ├── data/                    # raw/.gitkeep, processed/.gitkeep
    └── docker-compose.yml
```

---

## 4. Shared Data Contract & Maritime Domain Model

Defined in `contract.py` (backend) and mirrored in `frontend/src/config/contract.ts`:

### Ports & Geographic Network

| Port | Country | UN/LOCODE | Corridor | Coordinates (Lat, Lon) |
| :--- | :--- | :--- | :--- | :--- |
| **Tanger Med** | Morocco | `MAPTM` | Strait of Gibraltar | `(35.88, -5.50)` |
| **Casablanca** | Morocco | `MACAS` | Atlantic Coast | `(33.60, -7.62)` |
| **Dakar** | Senegal | `SNDKR` | West Africa Atlantic | `(14.69, -17.45)` |

### Bidirectional Corridor Distances

| Origin $\leftrightarrow$ Destination | Distance (NM) | Distance (km) | Maritime Waypoints |
| :--- | :---: | :---: | :--- |
| **Tanger Med $\leftrightarrow$ Casablanca** | `280.0 NM` | `518.6 km` | Strait of Gibraltar `(35.75, -5.85)` $\rightarrow$ `(35.65, -6.10)` |
| **Casablanca $\leftrightarrow$ Dakar** | `1300.0 NM` | `2407.6 km` | Offshore Atlantic track via `(31.00, -15.00)`, `(29.50, -18.80)`, `(27.00, -19.00)`, `(20.00, -20.00)` |
| **Tanger Med $\leftrightarrow$ Dakar** | `1450.0 NM` | `2685.4 km` | Strait of Gibraltar exit + Atlantic waypoints |

### Input Features, Target & Operational Tiers

- **8 Input Features (`FEATURE_COLUMNS`)**: `origin`, `destination`, `distance_nm`, `vessel_speed_knots`, `vessel_type` (`Container`, `Tanker`, `Ro-Ro`), `wind_speed_knots`, `wave_height_m`, `port_congestion_level` (`[0.0, 1.0]`).
- **Target (`TARGET_COLUMN`)**: `actual_delay_hours` (`>= 0`).
- **Operational Status Tiers (`classifyDelay`)**: **On Schedule** (`< 2.0 h`), **Moderate Delay** (`2.0–6.0 h`), **High Delay Risk** (`>= 6.0 h`).

---

## 5. Synthetic Voyage Simulator (`simulator.py`)

`simulator.py` generates a reproducible synthetic dataset (`seed=42`, default `2000` voyages) with zero data leakage:

```python
weather_delay = max(0.0, wind - 20.0) * 0.12 + max(0.0, wave - 1.5) * 1.4
congestion_delay = congestion * 10.0
speed_effect = max(0.0, 18.0 - speed) * 0.08
noise = rng.gauss(0.0, 0.35)
delay = round(max(0.0, weather_delay + congestion_delay + speed_effect + noise), 2)
```

### Observed Statistics of `data.csv` (2,000 Rows)

| Column | Mean | Std Dev | Min | Median | Max |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `distance_nm` | 1017.22 | 517.11 | 280.00 | 1300.00 | 1450.00 |
| `vessel_speed_knots` | 16.92 | 2.86 | 12.01 | 16.92 | 22.00 |
| `wind_speed_knots` | 18.04 | 7.89 | 0.00 | 17.92 | 44.92 |
| `wave_height_m` | 1.82 | 0.79 | 0.10 | 1.83 | 4.55 |
| `port_congestion_level` | 0.50 | 0.28 | 0.001 | 0.50 | 0.999 |
| `actual_delay_hours` | **6.12** | **3.04** | **0.00** | **6.04** | **13.54** |

- **Origins**: Dakar (`677`), Casablanca (`667`), Tanger Med (`656`)
- **Vessel types**: Container (`679`), Ro-Ro (`670`), Tanker (`651`)

---

## 6. Machine Learning Pipeline (`train_model.py`)

`train_model.py` encodes `origin`, `destination`, and `vessel_type` via `pd.get_dummies(...)` to produce **14 aligned features** (persisted in `features.json`), splits the dataset **80% / 20%** (`random_state=42`), and trains `xgboost.XGBRegressor`:
- `n_estimators=300`, `max_depth=5`, `learning_rate=0.05`, `subsample=0.9`, `colsample_bytree=0.9`, `objective="reg:squarederror"`, `random_state=42`, `n_jobs=2`.

### Observed Test-Set Performance (`model.json` on 400 Test Voyages)

- **MAE**: `0.310 hours`
- **RMSE**: `0.391 hours`
- **$R^2$ Score**: `0.9842`
- **Top Learned Feature Importances**:
  1. `port_congestion_level`: `0.8442`
  2. `wave_height_m`: `0.0718`
  3. `wind_speed_knots`: `0.0250`
  4. `origin_Tanger Med`: `0.0138`
  5. `origin_Casablanca`: `0.0088`
  6. `vessel_speed_knots`: `0.0078`

---

## 7. FastAPI Backend & AI Explainability (`api.py`)

`api.py` validates payloads with Pydantic v2 (`VoyageInput`), verifies route distances against `DISTANCES_NM`, enforces optional `X-API-Key` authentication when `OCEANDELAY_API_KEY` is set, and aligns features with `.reindex(columns=features, fill_value=0)`.

- **`GET /health`**: Returns `{"status": "ok", "model": "loaded"}`.
- **`POST /predict`**: Returns `predicted_delay_hours` and `eta_hours`.
- **`POST /explain`**: Returns `predicted_delay_hours`, top 5 non-zero `factors`, and a French `explanation` via OpenAI `gpt-4o-mini` (if `OPENAI_API_KEY` is set) or local deterministic fallback.

See [docs/API.md](docs/API.md) for full request/response schemas.

---

## 8. Web Applications (React SPA & Streamlit Prototype)

### React + TypeScript Workspace (`frontend/`)

- **Dashboard**: Historical KPIs (`data.csv`), delay histogram, vessel-type breakdown, congestion bands, recent voyages, and 40-sample model accuracy scatter plot.
- **Voyage Planner**: 4-section configuration form + optional **Weather Routing Comparison** (`+0% to +25%` detour with mitigated sea state).
- **Live Tracking**: Dynamic **Leaflet** map with animated directional vessel movement along waypoints, traveled vs. remaining trajectory lines, playback dock (`Play/Pause`, `1×–10×`, scrubber, loop), interactive clickable waypoints & legs list, 4 basemap themes (`Nautical Light`, `OpenStreetMap`, `Satellite`, `Night Watch`), OpenSeaMap seamarks overlay, and `Follow` / `Expand` controls.
- **AI Predictions**: Delay & ETA summary, XGBoost feature importance chart/table, AI explanation, Weather Routing comparison, interactive **What-If Scenario Analysis**, and JSON/CSV export.
- **Analytics**: Filterable route/vessel statistics, congestion bands & scatter analysis, CSV exports, and 40-sample live model evaluation (`MAE`, `RMSE`, `Max Error`).
- **Reports**: Preview and export **A4 PDF** voyage intelligence reports (`jsPDF` + `jspdf-autotable`) with embedded corridor geometry schematics.
- **Settings**: Maritime unit preferences (`NM`/`km`, `kn`/`km/h`, `m`/`ft` saved in `localStorage`) and session history management.

### Streamlit Prototype (`dashboard.py`)

Rapid single-file Python UI (`streamlit run dashboard.py`) displaying a Folium OpenStreetMap corridor map and calling `/predict` and `/explain`.

---

## 9. Installation, Configuration & Running Guide

See [docs/SETUP.md](docs/SETUP.md) for full instructions. Quick start in Windows PowerShell:

```powershell
# 1. Python environment
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt

# 2. Optional: regenerate dataset and retrain model
python simulator.py
python train_model.py

# 3. Start FastAPI backend
.\.venv\Scripts\python.exe -m uvicorn api:app --host 127.0.0.1 --port 8000 --reload

# 4. In a second terminal, start the React frontend
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173/` in your browser (or run `.\.venv\Scripts\python.exe -m streamlit run dashboard.py` for the Streamlit UI).

---

## 10. Architectural Critique, Limitations & Future Roadmap

### Critique of the Initial Chapter 2 Architecture vs. Delivered Prototype

1. **Fragmented Entry Points Without a Shared Contract**: Separating `graph.py` and `weather.py` risked schema drift; centralizing constants in `contract.py` resolved this.
2. **Train/Serve Feature Alignment**: Persisting `features.json` alongside `model.json` and calling `.reindex(columns=features, fill_value=0)` guarantees consistent one-hot column ordering at inference.
3. **Scope Discipline**: Implementing the core backend in 5 focused root modules (`contract.py`, `simulator.py`, `train_model.py`, `api.py`, `dashboard.py`) paired with the React SPA delivered the full feature set cleanly without over-engineering empty microservices prematurely.

### Known Limitations & Next Steps

- **Synthetic Dataset**: `data.csv` is generated analytically; replacing it with historical AIS and port-call logs will capture real-world disruptions.
- **Modularization**: Migrate root modules into `simulator/`, `ml/`, `agents/`, and `api/` and add container definitions to `docker-compose.yml`.

---

## 11. Academic Defense Reference (Q&A)

1. **Where does the dataset come from?**  
   `data.csv` (2,000 rows, 0 missing, 0 duplicates) is **synthetically generated** by `simulator.py` (`seed=42`) using uniform route/vessel/speed/congestion sampling, Gaussian wind/wave distributions, and an analytical delay formula plus Gaussian noise ($\sigma = 0.35\text{ h}$). Because it is synthetic, it does not capture unmodeled real-world disruptions (strikes, customs holds, crane breakdowns) and has no chronological timestamps.
2. **Why XGBoost?**  
   Gradient-boosted decision trees handle mixed numerical and one-hot categorical tabular features, capture non-linear threshold effects (such as wind $> 20\text{ kn}$ and wave height $> 1.5\text{ m}$), support L1/L2 regularization, run sub-millisecond inference, and provide native **TreeSHAP** (`pred_contribs=True`) and **Quantile Regression** (`reg:quantileerror`).
3. **How is prediction uncertainty handled?**  
   Three quantile models (`model_p10.json`, `model_p50.json`, `model_p90.json`) trained with `objective="reg:quantileerror"` produce an **80% nominal prediction interval** (`P10–P90`), validated on the 400-row held-out test set (**83.2% empirical coverage**, mean width `1.45 h`). It is explicitly labeled a **prediction interval**, not a confidence interval.
4. **Why does port congestion dominate feature importance?**  
   Both Pearson correlation ($r = 0.9411$) and held-out permutation importance (`1.7871` vs. `0.1142` for wave height) confirm that `port_congestion_level` genuinely dominates `actual_delay_hours` because `simulator.py` assigns `congestion * 10.0` linearly across `[0, 1]`, whereas weather and speed penalties only activate above thresholds.
5. **Is Live Tracking real-time AIS?**  
   **No.** Live Tracking renders **simulated vessel playback** along verified static port coordinates and maritime waypoints (including the Strait of Gibraltar). No live AIS telemetry feed is connected.
