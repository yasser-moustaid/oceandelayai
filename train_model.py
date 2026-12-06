"""Entraînement du modèle XGBoost OceanDelay AI."""

from __future__ import annotations

import json
from pathlib import Path

import pandas as pd
from sklearn.metrics import mean_absolute_error
from sklearn.model_selection import train_test_split
from xgboost import XGBRegressor

from contract import FEATURE_COLUMNS, TARGET_COLUMN


def main() -> None:
    data_path = Path("data.csv")
    if not data_path.exists():
        raise FileNotFoundError("data.csv est absent. Lancez d'abord: python simulator.py")

    data = pd.read_csv(data_path)
    expected = FEATURE_COLUMNS + [TARGET_COLUMN]
    missing = sorted(set(expected) - set(data.columns))
    if missing:
        raise ValueError(f"Colonnes manquantes dans data.csv: {missing}")
    if TARGET_COLUMN in FEATURE_COLUMNS:
        raise ValueError("Fuite de données: la cible ne doit pas être une feature.")

    x = pd.get_dummies(data[FEATURE_COLUMNS], columns=["origin", "destination", "vessel_type"])
    y = data[TARGET_COLUMN]
    x_train, x_test, y_train, y_test = train_test_split(
        x, y, test_size=0.2, random_state=42
    )

    model = XGBRegressor(
        n_estimators=300,
        max_depth=5,
        learning_rate=0.05,
        subsample=0.9,
        colsample_bytree=0.9,
        objective="reg:squarederror",
        random_state=42,
        n_jobs=2,
    )
    model.fit(x_train, y_train)
    predictions = model.predict(x_test)
    print(f"MAE: {mean_absolute_error(y_test, predictions):.3f} heures")

    model.save_model("model.json")
    Path("features.json").write_text(
        json.dumps(list(x.columns), ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print("Modèle sauvegardé dans model.json")
    print("Features sauvegardées dans features.json")


if __name__ == "__main__":
    main()
