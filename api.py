"""FastAPI inference, uncertainty quantification, and TreeSHAP explainability service for OceanDelay AI."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

import pandas as pd
import xgboost as xgb
from fastapi import Depends, FastAPI, Header, HTTPException
from openai import OpenAI, OpenAIError
from pydantic import BaseModel, Field
from xgboost import XGBRegressor

from contract import DISTANCES_NM, FEATURE_COLUMNS

app = FastAPI(title="OceanDelay AI", version="1.1.0")


def _load_xgb(path: str) -> XGBRegressor | None:
    p = Path(path)
    if not p.exists():
        return None
    m = XGBRegressor()
    m.load_model(str(p))
    return m


def _load_json(path: str, default: Any) -> Any:
    p = Path(path)
    if not p.exists():
        return default
    return json.loads(p.read_text(encoding="utf-8"))


model = _load_xgb("model.json")
model_p10 = _load_xgb("model_p10.json")
model_p50 = _load_xgb("model_p50.json")
model_p90 = _load_xgb("model_p90.json")
features: list[str] = _load_json("features.json", [])
model_metadata: dict[str, Any] = _load_json("model_metadata.json", {})
evaluation_report: dict[str, Any] = _load_json("evaluation_report.json", {})


FEATURE_DISPLAY_NAMES = {
    "port_congestion_level": "Port Congestion Level",
    "wave_height_m": "Wave Height (m)",
    "wind_speed_knots": "Wind Speed (knots)",
    "vessel_speed_knots": "Vessel Speed (knots)",
    "distance_nm": "Corridor Distance (NM)",
    "origin_Tanger Med": "Origin: Tanger Med",
    "origin_Casablanca": "Origin: Casablanca",
    "origin_Dakar": "Origin: Dakar",
    "destination_Tanger Med": "Destination: Tanger Med",
    "destination_Casablanca": "Destination: Casablanca",
    "destination_Dakar": "Destination: Dakar",
    "vessel_type_Container": "Vessel Type: Container",
    "vessel_type_Tanker": "Vessel Type: Tanker",
    "vessel_type_Ro-Ro": "Vessel Type: Ro-Ro",
}


class VoyageInput(BaseModel):
    origin: str
    destination: str
    distance_nm: float = Field(gt=0)
    vessel_speed_knots: float = Field(gt=0)
    vessel_type: str
    wind_speed_knots: float = Field(ge=0)
    wave_height_m: float = Field(ge=0)
    port_congestion_level: float = Field(ge=0, le=1)


def check_api_key(x_api_key: str | None = Header(default=None)) -> None:
    """Enforce X-API-Key authentication only when OCEANDELAY_API_KEY is configured."""
    configured_key = os.getenv("OCEANDELAY_API_KEY")
    if configured_key and x_api_key != configured_key:
        raise HTTPException(status_code=401, detail="Invalid API key.")


def make_features(voyage: VoyageInput) -> pd.DataFrame:
    if (voyage.origin, voyage.destination) not in DISTANCES_NM:
        raise HTTPException(status_code=400, detail="Unknown route between the three supported ports.")
    expected_distance = DISTANCES_NM[(voyage.origin, voyage.destination)]
    if abs(voyage.distance_nm - expected_distance) > 0.01:
        raise HTTPException(status_code=400, detail="distance_nm does not match the selected corridor.")

    values = voyage.model_dump()
    frame = pd.DataFrame([values], columns=FEATURE_COLUMNS)
    frame = pd.get_dummies(frame, columns=["origin", "destination", "vessel_type"])
    return frame.reindex(columns=features, fill_value=0).astype(float)


def predict_delay(voyage: VoyageInput) -> float:
    if model is None or not features:
        raise HTTPException(status_code=503, detail="Model artifact missing. Run train_model.py first.")
    raw = float(model.predict(make_features(voyage))[0])
    return max(0.0, raw)


def predict_interval(voyage: VoyageInput, sailing_hours: float) -> dict[str, float] | None:
    if model_p10 is None or model_p50 is None or model_p90 is None or not features:
        return None
    vec = make_features(voyage)
    p10 = max(0.0, float(model_p10.predict(vec)[0]))
    p50 = max(0.0, float(model_p50.predict(vec)[0]))
    p90 = max(0.0, float(model_p90.predict(vec)[0]))
    p10 = min(p10, p50)
    p90 = max(p90, p50)

    pi_meta = evaluation_report.get("prediction_interval", {})
    return {
        "p10_delay_hours": round(p10, 2),
        "p50_delay_hours": round(p50, 2),
        "p90_delay_hours": round(p90, 2),
        "p10_eta_hours": round(sailing_hours + p10, 2),
        "p90_eta_hours": round(sailing_hours + p90, 2),
        "nominal_coverage": float(pi_meta.get("nominal_coverage", 0.80)),
        "empirical_coverage": float(pi_meta.get("empirical_coverage", 0.80)),
    }


def treeshap_details(voyage: VoyageInput) -> tuple[float, list[dict[str, Any]]]:
    """Compute exact local TreeSHAP contributions via XGBoost pred_contribs=True."""
    if model is None or not features:
        raise HTTPException(status_code=503, detail="Model artifact missing. Run train_model.py first.")
    vector = make_features(voyage)
    dmatrix = xgb.DMatrix(vector)
    contribs = model.get_booster().predict(dmatrix, pred_contribs=True)[0]
    shap_values = contribs[:-1]
    base_value = float(contribs[-1])
    importances = model.feature_importances_

    items: list[dict[str, Any]] = []
    for name, shap_val, imp in zip(features, shap_values, importances):
        val = float(vector.iloc[0][name])
        shap_f = float(shap_val)
        # Skip inactive one-hot categories with negligible contribution
        if abs(shap_f) < 1e-4 and val == 0.0:
            continue
        direction = "increases" if shap_f > 0.02 else ("decreases" if shap_f < -0.02 else "neutral")
        items.append({
            "feature": name,
            "importance": round(float(imp), 4),
            "contribution_hours": round(shap_f, 3),
            "direction": direction,
            "value": round(val, 3),
        })

    items.sort(key=lambda item: abs(item["contribution_hours"]), reverse=True)
    return round(base_value, 3), items[:5]


def local_explanation(
    voyage: VoyageInput,
    delay: float,
    sailing_hours: float,
    factors: list[dict[str, Any]],
) -> str:
    """Generate a concise English explanation grounded strictly in local TreeSHAP values."""
    top_drivers = []
    for f in factors[:3]:
        label = FEATURE_DISPLAY_NAMES.get(f["feature"], f["feature"])
        c = f["contribution_hours"]
        sign = "+" if c >= 0 else ""
        verb = "increases" if c > 0.02 else ("reduces" if c < -0.02 else "has minimal impact on")
        top_drivers.append(f"{label} ({verb} delay by {sign}{c:.2f} h)")

    drivers_text = "; ".join(top_drivers) if top_drivers else "observed voyage parameters"
    total_eta = sailing_hours + delay
    return (
        f"Predicted delay is {delay:.2f} hours over a {sailing_hours:.2f}-hour base transit "
        f"(total ETA {total_eta:.2f} hours) for {voyage.origin} to {voyage.destination}. "
        f"Primary local TreeSHAP drivers: {drivers_text}. "
        f"Generated using the local explainability engine."
    )


def llm_explanation(
    voyage: VoyageInput,
    delay: float,
    sailing_hours: float,
    factors: list[dict[str, Any]],
) -> tuple[str, str]:
    api_key = os.getenv("OPENAI_API_KEY")
    if not api_key:
        return (
            local_explanation(voyage, delay, sailing_hours, factors),
            "Local Explainability Engine (TreeSHAP)",
        )
    prompt = (
        "Explain in English, in at most 3 concise sentences, the predicted maritime voyage delay. "
        "Do not invent any cause and rely strictly on these TreeSHAP values and voyage inputs: "
        f"voyage={voyage.model_dump()}, predicted_delay_hours={delay:.2f}, "
        f"base_sailing_hours={sailing_hours:.2f}, treeshap_factors={factors}."
    )
    try:
        client = OpenAI(api_key=api_key)
        response = client.chat.completions.create(
            model="gpt-4o-mini",
            messages=[
                {"role": "system", "content": "You are the Maritime Explainability Analyst for OceanDelay AI."},
                {"role": "user", "content": prompt},
            ],
            temperature=0.2,
            max_tokens=180,
        )
        text = response.choices[0].message.content
        if text:
            return text, "OpenAI gpt-4o-mini (grounded in TreeSHAP)"
        return (
            local_explanation(voyage, delay, sailing_hours, factors),
            "Local Explainability Engine (TreeSHAP)",
        )
    except OpenAIError as exc:
        print(f"OpenAI unavailable, using local TreeSHAP explainability engine: {exc}")
        return (
            local_explanation(voyage, delay, sailing_hours, factors),
            "Local Explainability Engine (TreeSHAP)",
        )


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "model": "loaded" if model is not None else "missing",
        "quantile_models": "loaded" if (model_p10 and model_p50 and model_p90) else "missing",
        "version": model_metadata.get("model_version", "1.1.0"),
    }


@app.get("/evaluation")
def get_evaluation() -> dict[str, Any]:
    if not evaluation_report:
        raise HTTPException(status_code=404, detail="Evaluation report not found. Run train_model.py.")
    return evaluation_report


@app.get("/metadata")
def get_metadata() -> dict[str, Any]:
    if not model_metadata:
        raise HTTPException(status_code=404, detail="Model metadata not found. Run train_model.py.")
    return model_metadata


@app.post("/predict", dependencies=[Depends(check_api_key)])
def predict(voyage: VoyageInput) -> dict[str, Any]:
    delay = predict_delay(voyage)
    sailing_hours = voyage.distance_nm / voyage.vessel_speed_knots
    response: dict[str, Any] = {
        "predicted_delay_hours": round(delay, 2),
        "eta_hours": round(sailing_hours + delay, 2),
    }
    interval = predict_interval(voyage, sailing_hours)
    if interval is not None:
        response["prediction_interval"] = interval
    return response


@app.post("/explain", dependencies=[Depends(check_api_key)])
def explain(voyage: VoyageInput) -> dict[str, Any]:
    delay = predict_delay(voyage)
    sailing_hours = voyage.distance_nm / voyage.vessel_speed_knots
    base_value, factors = treeshap_details(voyage)
    explanation_text, engine = llm_explanation(voyage, delay, sailing_hours, factors)
    return {
        "predicted_delay_hours": round(delay, 2),
        "base_value_hours": base_value,
        "xai_method": "XGBoost TreeSHAP (pred_contribs)",
        "explanation_engine": engine,
        "factors": factors,
        "explanation": explanation_text,
    }
