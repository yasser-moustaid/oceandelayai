# Local Setup Guide — OceanDelay AI

## Prerequisites

- **Python** 3.10+ (tested in `.venv`)
- **Node.js** 18+ and **npm** (for `frontend/`)

## 1. Python Backend Setup

From the repository root (`oceandelayai/`):

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

## 2. Generate Dataset & Train Model Artifacts

`data.csv`, `model.json`, and `features.json` are included in the repository. To regenerate them from scratch:

```powershell
python simulator.py --trips 2000 --seed 42 --output data.csv
python train_model.py
```

## 3. Configure Environment Variables (Optional)

Copy `.env.example` to `.env` or set variables in your PowerShell session:

```powershell
# Optional API key enforcement
$env:OCEANDELAY_API_KEY = "your-secret-key"

# Optional OpenAI LLM explanation
$env:OPENAI_API_KEY = "sk-..."
```

## 4. Run the FastAPI Server

```powershell
.\.venv\Scripts\python.exe -m uvicorn api:app --host 127.0.0.1 --port 8000 --reload
```

Verify health at `http://127.0.0.1:8000/health`.

## 5. Run the Frontend Web Application

In a second terminal:

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173/`. Vite automatically proxies `/api/*` requests to `http://127.0.0.1:8000` and serves `/local-data.csv` from the root `data.csv`.

## 6. Optional: Run the Streamlit Prototype

In a separate terminal with `.venv` activated:

```powershell
.\.venv\Scripts\python.exe -m streamlit run dashboard.py
```
