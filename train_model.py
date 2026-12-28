"""Training, quantile uncertainty estimation, and held-out evaluation for OceanDelay AI."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
import sklearn
import xgboost
from sklearn.inspection import permutation_importance
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import train_test_split
from xgboost import XGBRegressor

from contract import FEATURE_COLUMNS, TARGET_COLUMN

MODEL_VERSION = "1.1.0"
MIN_MAPE_ACTUAL_HOURS = 0.25


def safe_mape(y_true: np.ndarray, y_pred: np.ndarray, min_actual: float = MIN_MAPE_ACTUAL_HOURS) -> dict[str, Any]:
    """Compute MAPE excluding zero and near-zero actual delays to avoid division blow-up."""
    mask = np.abs(y_true) >= min_actual
    excluded = int((~mask).sum())
    if int(mask.sum()) == 0:
        return {"mape_pct": None, "evaluated_count": 0, "excluded_near_zero": excluded, "threshold_hours": min_actual}
    pct_err = np.abs((y_true[mask] - y_pred[mask]) / y_true[mask]) * 100.0
    return {
        "mape_pct": round(float(np.mean(pct_err)), 2),
        "evaluated_count": int(mask.sum()),
        "excluded_near_zero": excluded,
        "threshold_hours": min_actual,
    }


def build_residual_histogram(residuals: np.ndarray) -> list[dict[str, Any]]:
    """Bin residuals (actual - predicted) into fixed 0.25h intervals."""
    edges = [-1.5, -1.0, -0.75, -0.5, -0.25, 0.0, 0.25, 0.5, 0.75, 1.0, 1.5]
    bins: list[dict[str, Any]] = []
    bins.append({"label": "< -1.0h", "count": int((residuals < -1.0).sum())})
    for lo, hi in zip(edges[1:-2], edges[2:-1]):
        bins.append({
            "label": f"{lo:+.2f} to {hi:+.2f}h",
            "count": int(((residuals >= lo) & (residuals < hi)).sum()),
        })
    bins.append({"label": ">= +1.0h", "count": int((residuals >= 1.0).sum())})
    return bins


def main() -> None:
    data_path = Path("data.csv")
    if not data_path.exists():
        raise FileNotFoundError("data.csv is absent. Run first: python simulator.py")

    data = pd.read_csv(data_path)
    expected = FEATURE_COLUMNS + [TARGET_COLUMN]
    missing = sorted(set(expected) - set(data.columns))
    if missing:
        raise ValueError(f"Missing columns in data.csv: {missing}")
    if TARGET_COLUMN in FEATURE_COLUMNS:
        raise ValueError("Data leakage detected: target column must not be in FEATURE_COLUMNS.")

    # One-hot encode categorical variables deterministically
    x = pd.get_dummies(data[FEATURE_COLUMNS], columns=["origin", "destination", "vessel_type"])
    y = data[TARGET_COLUMN]
    feature_names = list(x.columns)

    x_train, x_test, y_train, y_test = train_test_split(
        x, y, test_size=0.2, random_state=42
    )

    # 1. Point-estimate XGBRegressor (primary model)
    base_params = dict(
        n_estimators=300,
        max_depth=5,
        learning_rate=0.05,
        subsample=0.9,
        colsample_bytree=0.9,
        random_state=42,
        n_jobs=2,
    )
    model = XGBRegressor(objective="reg:squarederror", **base_params)
    model.fit(x_train, y_train)
    predictions = model.predict(x_test)

    # 2. Quantile regression models for P10 / P50 / P90 prediction intervals (80% nominal coverage)
    quantile_models: dict[str, XGBRegressor] = {}
    quantile_preds: dict[str, np.ndarray] = {}
    for label, alpha in (("p10", 0.1), ("p50", 0.5), ("p90", 0.9)):
        qm = XGBRegressor(
            objective="reg:quantileerror",
            quantile_alpha=alpha,
            n_estimators=250,
            max_depth=4,
            learning_rate=0.05,
            subsample=0.9,
            colsample_bytree=0.9,
            random_state=42,
            n_jobs=2,
        )
        qm.fit(x_train, y_train)
        qm.save_model(f"model_{label}.json")
        quantile_models[label] = qm
        quantile_preds[label] = np.clip(qm.predict(x_test), 0.0, None)

    # Ensure monotonic ordering on test evaluation
    p10_arr = np.minimum(quantile_preds["p10"], quantile_preds["p50"])
    p90_arr = np.maximum(quantile_preds["p90"], quantile_preds["p50"])

    y_true_arr = y_test.to_numpy(dtype=float)
    y_pred_arr = np.clip(np.asarray(predictions, dtype=float), 0.0, None)
    residuals = y_true_arr - y_pred_arr

    mae = float(mean_absolute_error(y_true_arr, y_pred_arr))
    rmse = float(mean_squared_error(y_true_arr, y_pred_arr) ** 0.5)
    r2 = float(r2_score(y_true_arr, y_pred_arr))
    mape_info = safe_mape(y_true_arr, y_pred_arr)

    within_interval = (y_true_arr >= p10_arr) & (y_true_arr <= p90_arr)
    empirical_coverage = float(np.mean(within_interval))
    mean_width = float(np.mean(p90_arr - p10_arr))

    # 3. Feature analysis: gain importance, held-out permutation importance, target correlations
    perm = permutation_importance(model, x_test, y_test, n_repeats=10, random_state=42)
    gain_importances = model.feature_importances_.tolist()
    numeric_corrs = data.corr(numeric_only=True)[TARGET_COLUMN].to_dict()

    feature_analysis = []
    for idx, fname in enumerate(feature_names):
        feature_analysis.append({
            "feature": fname,
            "gain_importance": round(float(gain_importances[idx]), 6),
            "permutation_importance_mean": round(float(perm.importances_mean[idx]), 6),
            "permutation_importance_std": round(float(perm.importances_std[idx]), 6),
            "target_pearson_corr": round(float(numeric_corrs[fname]), 4) if fname in numeric_corrs else None,
        })
    feature_analysis.sort(key=lambda item: item["permutation_importance_mean"], reverse=True)

    # 4. Held-out test sample records for dashboard scatter & residual plots
    test_meta = data.loc[y_test.index]
    held_out_points = []
    for i, (_, row) in enumerate(test_meta.iterrows()):
        sailing_h = float(row["distance_nm"]) / float(row["vessel_speed_knots"])
        held_out_points.append({
            "route": f"{row['origin']} -> {row['destination']}",
            "vessel_type": str(row["vessel_type"]),
            "actual_delay_hours": round(float(y_true_arr[i]), 3),
            "predicted_delay_hours": round(float(y_pred_arr[i]), 3),
            "residual_hours": round(float(residuals[i]), 3),
            "abs_error_hours": round(float(abs(residuals[i])), 3),
            "p10_delay_hours": round(float(p10_arr[i]), 3),
            "p90_delay_hours": round(float(p90_arr[i]), 3),
            "actual_eta_hours": round(sailing_h + float(y_true_arr[i]), 2),
            "predicted_eta_hours": round(sailing_h + float(y_pred_arr[i]), 2),
        })

    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    # Save primary model & aligned feature columns
    model.save_model("model.json")
    Path("features.json").write_text(
        json.dumps(feature_names, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    # Save model metadata
    metadata = {
        "model_version": MODEL_VERSION,
        "algorithm": "XGBRegressor (Gradient Boosted Trees)",
        "uncertainty_method": "XGBoost Quantile Regression (P10 / P50 / P90, 80% nominal prediction interval)",
        "xai_method": "Native XGBoost TreeSHAP (pred_contribs=True)",
        "xgboost_version": xgboost.__version__,
        "sklearn_version": sklearn.__version__,
        "trained_at": now_iso,
        "evaluated_at": now_iso,
        "dataset_source": "Synthetic maritime voyage simulator (simulator.py -> data.csv)",
        "is_synthetic_data": True,
        "dataset_size": int(len(data)),
        "train_size": int(len(x_train)),
        "test_size": int(len(x_test)),
        "num_raw_features": int(len(FEATURE_COLUMNS)),
        "num_encoded_features": int(len(feature_names)),
        "target_column": TARGET_COLUMN,
        "missing_values": int(data.isna().sum().sum()),
        "duplicate_records": int(data.duplicated().sum()),
    }
    Path("model_metadata.json").write_text(
        json.dumps(metadata, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    # Save held-out evaluation report
    evaluation_report = {
        "model_version": MODEL_VERSION,
        "evaluated_at": now_iso,
        "split": "80/20 held-out test set (random_state=42)",
        "sample_count": int(len(y_true_arr)),
        "metrics": {
            "mae_hours": round(mae, 4),
            "rmse_hours": round(rmse, 4),
            "mape_pct": mape_info["mape_pct"],
            "mape_details": mape_info,
            "r2_score": round(r2, 4),
        },
        "prediction_interval": {
            "nominal_coverage": 0.80,
            "empirical_coverage": round(empirical_coverage, 4),
            "mean_width_hours": round(mean_width, 3),
            "lower_quantile": 0.10,
            "upper_quantile": 0.90,
        },
        "residual_summary": {
            "mean_hours": round(float(np.mean(residuals)), 4),
            "std_hours": round(float(np.std(residuals)), 4),
            "min_hours": round(float(np.min(residuals)), 4),
            "max_hours": round(float(np.max(residuals)), 4),
            "histogram": build_residual_histogram(residuals),
        },
        "feature_analysis": feature_analysis,
        "held_out_points": held_out_points,
    }
    Path("evaluation_report.json").write_text(
        json.dumps(evaluation_report, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    print(f"MAE: {mae:.4f} h | RMSE: {rmse:.4f} h | MAPE: {mape_info['mape_pct']}% | R2: {r2:.4f}")
    print(f"P10-P90 empirical coverage on {len(y_true_arr)} held-out samples: {empirical_coverage * 100:.1f}% (mean width: {mean_width:.2f} h)")
    print("Saved model.json, model_p10.json, model_p50.json, model_p90.json, features.json, model_metadata.json, evaluation_report.json")


if __name__ == "__main__":
    main()
