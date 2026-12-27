# Contributing to OceanDelay AI

Thank you for your interest in contributing to **OceanDelay AI**!

## Development Workflow

1. **Fork & Clone** the repository and create a feature branch from `master`:
   ```bash
   git checkout -b feat/your-feature-name
   ```
2. **Set Up Locally**: Follow [docs/SETUP.md](docs/SETUP.md) to install Python dependencies in `.venv` and Node dependencies in `frontend/`.
3. **Preserve the Shared Data Contract**:
   - Any changes to ports, distances, vessel types, or model features must stay synchronized between `contract.py` (Python) and `frontend/src/config/contract.ts` (TypeScript).
   - If you change `FEATURE_COLUMNS`, regenerate `data.csv` with `python simulator.py` and retrain `model.json` + `features.json` with `python train_model.py`.
4. **Verify Before Committing**:
   - Run the frontend type-check and production build:
     ```powershell
     npm --prefix .\frontend run build
     ```
   - Verify the Python pipeline and FastAPI endpoints as described in [docs/TESTING.md](docs/TESTING.md).
5. **Follow Code & Style Conventions**:
   - Respect `.editorconfig` formatting rules (UTF-8, LF line endings, 2-space indent for JS/TS/JSON/YAML/CSS, 4-space indent for Python).
   - Keep functions focused, avoid duplicating contract constants, and never commit secrets or `.env` files.
6. **Submit a Pull Request** with a clear summary of the changes and how they were tested.

## Code of Conduct

All contributors are expected to uphold our [Code of Conduct](CODE_OF_CONDUCT.md).
