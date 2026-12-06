"""Compatibilité avec l'ancien dossier API.

Le livrable exécutable est api.py à la racine, mais Python privilégie ce
package lorsqu'il résout ``api:app`` pour Uvicorn.
"""

import importlib.util
from pathlib import Path

_entrypoint = Path(__file__).resolve().parents[1] / "api.py"
_spec = importlib.util.spec_from_file_location("oceandelay_api_entrypoint", _entrypoint)
if _spec is None or _spec.loader is None:
    raise ImportError(f"Impossible de charger {_entrypoint}")
_module = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_module)
app = _module.app