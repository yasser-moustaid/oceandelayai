# Testing & Verification Guide — OceanDelay AI

## 1. Frontend Type-Check & Production Build

Verify TypeScript types (`tsc -b`) and Vite bundling across the React application:

```powershell
npm --prefix .\frontend run build
```

## 2. ML Pipeline & Model Evaluation Check

Regenerate the synthetic dataset, retrain `XGBRegressor`, and verify MAE/RMSE/$R^2$:

```powershell
.\.venv\Scripts\python.exe simulator.py --trips 2000 --seed 42 --output data.csv
.\.venv\Scripts\python.exe train_model.py
```

Expected test split output with `seed=42`:
- `MAE: 0.310 heures`

## 3. FastAPI Endpoint Smoke Tests

Start the backend (`.\.venv\Scripts\python.exe -m uvicorn api:app --host 127.0.0.1 --port 8000`) and run:

```powershell
# Health check
Invoke-RestMethod -Uri "http://127.0.0.1:8000/health"

# Prediction & Explanation
$payload = @{
  origin = "Tanger Med"
  destination = "Casablanca"
  distance_nm = 280.0
  vessel_speed_knots = 18.0
  vessel_type = "Container"
  wind_speed_knots = 22.0
  wave_height_m = 2.4
  port_congestion_level = 0.65
} | ConvertTo-Json

Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:8000/predict" -ContentType "application/json" -Body $payload
Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:8000/explain" -ContentType "application/json" -Body $payload
```

## 4. UI End-to-End Walkthrough

1. Open `http://localhost:5173/`.
2. **Dashboard**: Confirm 2,000 dataset records load and run the 40-sample evaluation chart.
3. **Voyage Planner**: Configure origin/destination, speed, weather, and congestion (optionally toggle **Weather Routing Comparison**) and click **Generate AI Prediction**.
4. **Live Tracking**: Verify the animated vessel moves along waypoints, test Play/Pause/Scrubber/Speed (`1×–10×`), basemap themes, and Seamarks toggle.
5. **AI Predictions & Reports**: Run a What-If scenario and export JSON, CSV, and A4 PDF reports.

> **Note**: `tests/test_simulator.py` is currently an empty placeholder reserved for a future `pytest` unit test suite.
