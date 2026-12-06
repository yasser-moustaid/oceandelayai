"""API FastAPI de prédiction et d'explication OceanDelay AI."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

import pandas as pd
from fastapi import Depends, FastAPI, Header, HTTPException
from openai import OpenAI, OpenAIError
from pydantic import BaseModel, Field
from xgboost import XGBRegressor

from contract import DISTANCES_NM, FEATURE_COLUMNS

app = FastAPI(title="OceanDelay AI", version="1.0.0")
model = XGBRegressor()
if Path("model.json").exists():
    model.load_model("model.json")
else:
    model = None
features = json.loads(Path("features.json").read_text(encoding="utf-8")) if Path(
    "features.json"
).exists() else []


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
    """Active l'authentification uniquement lorsqu'une clé est configurée."""
    configured_key = os.getenv("OCEANDELAY_API_KEY")
    if configured_key and x_api_key != configured_key:
        raise HTTPException(status_code=401, detail="Clé API invalide.")


def make_features(voyage: VoyageInput) -> pd.DataFrame:
    if (voyage.origin, voyage.destination) not in DISTANCES_NM:
        raise HTTPException(status_code=400, detail="Route inconnue entre les trois ports.")
    expected_distance = DISTANCES_NM[(voyage.origin, voyage.destination)]
    if abs(voyage.distance_nm - expected_distance) > 0.01:
        raise HTTPException(status_code=400, detail="distance_nm ne correspond pas à la route.")

    values = voyage.model_dump()
    frame = pd.DataFrame([values], columns=FEATURE_COLUMNS)
    frame = pd.get_dummies(frame, columns=["origin", "destination", "vessel_type"])
    return frame.reindex(columns=features, fill_value=0)


def predict_delay(voyage: VoyageInput) -> float:
    if model is None or not features:
        raise HTTPException(status_code=503, detail="Modèle absent. Lancez train_model.py.")
    return float(model.predict(make_features(voyage))[0])


def importance_details(voyage: VoyageInput) -> list[dict[str, Any]]:
    vector = make_features(voyage)
    importances = model.feature_importances_
    ranked = sorted(
        (
            {"feature": name, "importance": float(value), "value": float(vector.iloc[0][name])}
            for name, value in zip(features, importances)
            if value > 0
        ),
        key=lambda item: item["importance"],
        reverse=True,
    )
    return ranked[:5]


def fallback_explanation(voyage: VoyageInput, delay: float, factors: list[dict[str, Any]]) -> str:
    labels = {
        "wind_speed_knots": "le vent",
        "wave_height_m": "la hauteur des vagues",
        "port_congestion_level": "la congestion du port",
        "vessel_speed_knots": "la vitesse du navire",
    }
    main_factors = [
        labels.get(item["feature"], item["feature"])
        for item in factors
        if item["feature"] in labels
    ][:3]
    causes = ", ".join(main_factors) or "les conditions observées"
    return (
        f"Le retard prédit est de {delay:.1f} heure(s). Les facteurs les plus influents "
        f"sont {causes}. Cette explication est générée localement car le LLM n'est pas disponible."
    )


def llm_explanation(voyage: VoyageInput, delay: float, factors: list[dict[str, Any]]) -> str:
    api_key = os.getenv("OPENAI_API_KEY")
    if not api_key:
        return fallback_explanation(voyage, delay, factors)
    prompt = (
        "Explique en français, en 3 phrases maximum, le retard d'un navire. "
        "N'invente aucune cause et base-toi uniquement sur ces données: "
        f"voyage={voyage.model_dump()}, retard={delay:.2f} heures, facteurs={factors}."
    )
    try:
        client = OpenAI(api_key=api_key)
        response = client.chat.completions.create(
            model="gpt-4o-mini",
            messages=[
                {"role": "system", "content": "Tu es l'agent Explainer d'OceanDelay AI."},
                {"role": "user", "content": prompt},
            ],
            temperature=0.2,
            max_tokens=180,
        )
        return response.choices[0].message.content or fallback_explanation(voyage, delay, factors)
    except OpenAIError as exc:
        print(f"OpenAI indisponible, utilisation du secours: {exc}")
        return fallback_explanation(voyage, delay, factors)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "model": "loaded" if model is not None else "missing"}


@app.post("/predict", dependencies=[Depends(check_api_key)])
def predict(voyage: VoyageInput) -> dict[str, float]:
    delay = predict_delay(voyage)
    sailing_hours = voyage.distance_nm / voyage.vessel_speed_knots
    return {
        "predicted_delay_hours": round(delay, 2),
        "eta_hours": round(sailing_hours + delay, 2),
    }


@app.post("/explain", dependencies=[Depends(check_api_key)])
def explain(voyage: VoyageInput) -> dict[str, Any]:
    delay = predict_delay(voyage)
    factors = importance_details(voyage)
    return {
        "predicted_delay_hours": round(delay, 2),
        "factors": factors,
        "explanation": llm_explanation(voyage, delay, factors),
    }
