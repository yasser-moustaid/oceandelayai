"""Automated ML, preprocessing, and API tests for OceanDelay AI."""

from __future__ import annotations

import importlib.util
import json
import unittest
from pathlib import Path

from fastapi import HTTPException

from contract import DISTANCES_NM, FEATURE_COLUMNS, TARGET_COLUMN


def _load_root_module(name: str, filename: str):
    spec = importlib.util.spec_from_file_location(name, Path(filename))
    mod = importlib.util.module_from_spec(spec)
    assert spec and spec.loader
    spec.loader.exec_module(mod)
    return mod


simulator_mod = _load_root_module("oceandelay_simulator", "simulator.py")
simulate_trips = simulator_mod.simulate_trips


def _load_api_module():
    return _load_root_module("oceandelay_api", "api.py")


class TestSimulatorAndContract(unittest.TestCase):
    def test_simulator_schema_and_quality(self) -> None:
        df = simulate_trips(n_trips=100, seed=42)
        self.assertEqual(len(df), 100)
        self.assertEqual(list(df.columns), FEATURE_COLUMNS + [TARGET_COLUMN])
        self.assertEqual(int(df.isna().sum().sum()), 0)
        self.assertTrue((df[TARGET_COLUMN] >= 0).all())

    def test_simulator_reproducibility(self) -> None:
        df1 = simulate_trips(n_trips=50, seed=123)
        df2 = simulate_trips(n_trips=50, seed=123)
        self.assertTrue(df1.equals(df2))


class TestArtifactsAndEvaluation(unittest.TestCase):
    def test_artifacts_exist(self) -> None:
        for fname in (
            "data.csv",
            "model.json",
            "model_p10.json",
            "model_p50.json",
            "model_p90.json",
            "features.json",
            "model_metadata.json",
            "evaluation_report.json",
        ):
            self.assertTrue(Path(fname).exists(), f"Missing artifact: {fname}")

    def test_evaluation_report_metrics(self) -> None:
        rep = json.loads(Path("evaluation_report.json").read_text(encoding="utf-8"))
        self.assertGreaterEqual(rep["sample_count"], 40)
        self.assertIn("mae_hours", rep["metrics"])
        self.assertIn("rmse_hours", rep["metrics"])
        self.assertIn("mape_pct", rep["metrics"])
        self.assertIn("r2_score", rep["metrics"])
        self.assertGreater(rep["metrics"]["r2_score"], 0.9)
        self.assertGreater(rep["prediction_interval"]["empirical_coverage"], 0.7)


class TestApiAndExplainability(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.api = _load_api_module()

    def test_health_loaded(self) -> None:
        res = self.api.health()
        self.assertEqual(res["status"], "ok")
        self.assertEqual(res["model"], "loaded")
        self.assertEqual(res["quantile_models"], "loaded")

    def test_route_directionality_encoding(self) -> None:
        v1 = self.api.VoyageInput(
            origin="Tanger Med",
            destination="Casablanca",
            distance_nm=DISTANCES_NM[("Tanger Med", "Casablanca")],
            vessel_speed_knots=18.0,
            vessel_type="Container",
            wind_speed_knots=18.0,
            wave_height_m=1.8,
            port_congestion_level=0.35,
        )
        v2 = self.api.VoyageInput(
            origin="Casablanca",
            destination="Tanger Med",
            distance_nm=DISTANCES_NM[("Casablanca", "Tanger Med")],
            vessel_speed_knots=18.0,
            vessel_type="Container",
            wind_speed_knots=18.0,
            wave_height_m=1.8,
            port_congestion_level=0.35,
        )
        f1 = self.api.make_features(v1)
        f2 = self.api.make_features(v2)
        self.assertEqual(list(f1.columns), self.api.features)
        self.assertEqual(float(f1["origin_Tanger Med"].iloc[0]), 1.0)
        self.assertEqual(float(f1["destination_Casablanca"].iloc[0]), 1.0)
        self.assertEqual(float(f2["origin_Casablanca"].iloc[0]), 1.0)
        self.assertEqual(float(f2["destination_Tanger Med"].iloc[0]), 1.0)

    def test_invalid_route_and_distance_rejected(self) -> None:
        bad_route = self.api.VoyageInput(
            origin="Tanger Med",
            destination="Tanger Med",
            distance_nm=280.0,
            vessel_speed_knots=18.0,
            vessel_type="Container",
            wind_speed_knots=18.0,
            wave_height_m=1.8,
            port_congestion_level=0.35,
        )
        with self.assertRaises(HTTPException) as ctx1:
            self.api.make_features(bad_route)
        self.assertEqual(ctx1.exception.status_code, 400)

        bad_dist = self.api.VoyageInput(
            origin="Tanger Med",
            destination="Casablanca",
            distance_nm=999.0,
            vessel_speed_knots=18.0,
            vessel_type="Container",
            wind_speed_knots=18.0,
            wave_height_m=1.8,
            port_congestion_level=0.35,
        )
        with self.assertRaises(HTTPException) as ctx2:
            self.api.make_features(bad_dist)
        self.assertEqual(ctx2.exception.status_code, 400)

    def test_predict_and_interval_ordering(self) -> None:
        v = self.api.VoyageInput(
            origin="Casablanca",
            destination="Dakar",
            distance_nm=1300.0,
            vessel_speed_knots=16.0,
            vessel_type="Tanker",
            wind_speed_knots=25.0,
            wave_height_m=2.5,
            port_congestion_level=0.75,
        )
        out = self.api.predict(v)
        self.assertIn("predicted_delay_hours", out)
        self.assertIn("eta_hours", out)
        self.assertIn("prediction_interval", out)
        pi = out["prediction_interval"]
        self.assertLessEqual(pi["p10_delay_hours"], pi["p50_delay_hours"])
        self.assertLessEqual(pi["p50_delay_hours"], pi["p90_delay_hours"])

    def test_explain_english_treeshap(self) -> None:
        v = self.api.VoyageInput(
            origin="Tanger Med",
            destination="Dakar",
            distance_nm=1450.0,
            vessel_speed_knots=15.0,
            vessel_type="Ro-Ro",
            wind_speed_knots=30.0,
            wave_height_m=3.1,
            port_congestion_level=0.82,
        )
        out = self.api.explain(v)
        self.assertEqual(out["xai_method"], "XGBoost TreeSHAP (pred_contribs)")
        self.assertIn("Local Explainability Engine", out["explanation_engine"])
        self.assertIn("Predicted delay is", out["explanation"])
        self.assertGreater(len(out["factors"]), 0)
        self.assertIn("contribution_hours", out["factors"][0])
        self.assertIn("direction", out["factors"][0])


if __name__ == "__main__":
    unittest.main()
