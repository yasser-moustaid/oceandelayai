# API Reference — OceanDelay AI

Base URL (local development): `http://127.0.0.1:8000`  
Interactive Swagger UI: `http://127.0.0.1:8000/docs`

## Authentication

Authentication is optional and controlled by the `OCEANDELAY_API_KEY` environment variable:
- When `OCEANDELAY_API_KEY` is **unset**, `/predict` and `/explain` accept unauthenticated requests.
- When `OCEANDELAY_API_KEY` is **set**, clients must pass the matching key in the `X-API-Key` request header (`401 Unauthorized` otherwise).

---

## Endpoints

### `GET /health`
Returns service, primary model, quantile model, and version status:
```json
{
  "status": "ok",
  "model": "loaded",
  "quantile_models": "loaded",
  "version": "1.1.0"
}
```

### `GET /evaluation`
Returns the held-out test set evaluation report (`evaluation_report.json`) including `MAE`, `RMSE`, `MAPE` (with near-zero threshold handling), `R²`, `prediction_interval` empirical coverage, `residual_summary` histogram, `feature_analysis` (permutation importance, gain, target correlation), and 400 `held_out_points`.

### `GET /metadata`
Returns model metadata and dataset provenance (`model_metadata.json`): algorithm, XGBoost version, model version, training/evaluation timestamps, dataset size, feature counts, missing values, and duplicate count.

### `POST /predict`
Returns `predicted_delay_hours`, `eta_hours`, and `prediction_interval` (`p10_delay_hours`, `p50_delay_hours`, `p90_delay_hours`, `p10_eta_hours`, `p90_eta_hours`, `nominal_coverage`, `empirical_coverage`).

### `POST /explain`
Computes exact local **XGBoost TreeSHAP** (`pred_contribs=True`) feature attributions (`contribution_hours`, `direction`, `importance`, `value`), `base_value_hours`, `xai_method`, `explanation_engine`, and a concise **English** operational summary (via OpenAI `gpt-4o-mini` if `OPENAI_API_KEY` is set, or the Local Explainability Engine).
