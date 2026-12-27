# Deployment Guide — OceanDelay AI

## Production Architecture Recommendations

In development, the React app uses Vite's dev server proxy (`/api` $\rightarrow$ FastAPI) and `/local-data.csv` middleware (`frontend/vite.config.ts`). For production deployment:

1. **Build the Frontend Static Bundle**:
   ```powershell
   cd frontend
   npm ci
   npm run build
   ```
   This compiles TypeScript and outputs static assets into `frontend/dist/`.

2. **Serve FastAPI with Uvicorn / Gunicorn Workers**:
   ```bash
   uvicorn api:app --host 0.0.0.0 --port 8000 --workers 2
   ```
   Ensure `model.json` and `features.json` are present in the working directory where `uvicorn` starts.

3. **Reverse Proxy (Nginx / Caddy)**:
   - Serve `frontend/dist/` as static files at `/`.
   - Proxy `/api/*` (stripping the `/api` prefix) to the FastAPI upstream at `http://127.0.0.1:8000`.
   - Serve `data.csv` read-only at `/local-data.csv` if historical dataset analytics are enabled in the frontend.
   - Terminate TLS (HTTPS) at the reverse proxy.

4. **Environment Configuration**:
   - Set `OCEANDELAY_API_KEY` on the backend and inject `VITE_API_KEY` at frontend build time if required (or inject the header at the reverse proxy / gateway layer so secrets are not exposed in client bundles).
   - Set `OPENAI_API_KEY` on the backend to enable `gpt-4o-mini` explanations.

> **Note**: `docker-compose.yml` in the root directory is currently an empty placeholder reserved for future multi-container packaging.
