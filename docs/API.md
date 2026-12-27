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

Checks service availability and whether `model.json` is loaded.

**Response (`200 OK`)**
```json
{
  "status": "ok",
  "model": "loaded"
}
```
If `model.json` is missing, `"model"` is `"missing"` and prediction endpoints return `503 Service Unavailable`.

---

### `POST /predict`

Predicts voyage delay (`predicted_delay_hours`) and total arrival duration (`eta_hours`).

**Request Body (`VoyageInput`)**

| Field | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `origin` | `string` | One of `Tanger Med`, `Casablanca`, `Dakar` | Departure port |
| `destination` | `string` | Must differ from `origin` | Arrival port |
| `distance_nm` | `float` | `> 0`, matches `DISTANCES_NM[(origin, destination)]` ($\pm 0.01$) | Corridor distance in nautical miles |
| `vessel_speed_knots` | `float` | `> 0` | Cruising speed in knots |
| `vessel_type` | `string` | `Container`, `Tanker`, or `Ro-Ro` | Commercial vessel class |
| `wind_speed_knots` | `float` | `>= 0` | Forecast marine wind speed (knots) |
| `wave_height_m` | `float` | `>= 0` | Significant wave height (meters) |
| `port_congestion_level` | `float` | `0.0` to `1.0` | Normalized destination congestion index |

**Example Request**
```json
{
  "origin": "Tanger Med",
  "destination": "Casablanca",
  "distance_nm": 280.0,
  "vessel_speed_knots": 18.0,
  "vessel_type": "Container",
  "wind_speed_knots": 22.0,
  "wave_height_m": 2.4,
  "port_congestion_level": 0.65
}
```

**Response (`200 OK`)**
```json
{
  "predicted_delay_hours": 7.98,
  "eta_hours": 23.54
}
```

**Error Responses**
- `400 Bad Request`: Unknown port pair or `distance_nm` does not match the corridor distance.
- `401 Unauthorized`: Invalid or missing `X-API-Key` when `OCEANDELAY_API_KEY` is configured.
- `422 Unprocessable Entity`: Pydantic field validation failed.
- `503 Service Unavailable`: `model.json` or `features.json` is missing.

---

### `POST /explain`

Computes predicted delay, returns the top 5 non-zero XGBoost feature importances paired with the voyage's encoded feature values, and generates a French explanation (up to 3 sentences).

- Uses OpenAI `gpt-4o-mini` when `OPENAI_API_KEY` is configured.
- Automatically falls back to `fallback_explanation()` when `OPENAI_API_KEY` is absent or an `OpenAIError` occurs.

**Request Body**: Same `VoyageInput` JSON schema as `POST /predict`.

**Response (`200 OK`)**
```json
{
  "predicted_delay_hours": 7.98,
  "factors": [
    {
      "feature": "port_congestion_level",
      "importance": 0.8441519141197205,
      "value": 0.65
    },
    {
      "feature": "wave_height_m",
      "importance": 0.0717526525259018,
      "value": 2.4
    },
    {
      "feature": "wind_speed_knots",
      "importance": 0.02498791180551052,
      "value": 22.0
    }
  ],
  "explanation": "Le retard prédit est de 8.0 heure(s)..."
}
```
