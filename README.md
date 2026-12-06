# OceanDelay AI — livrable PFA

Prototype fonctionnel de prédiction du retard sur l'axe **Tanger Med -
Casablanca - Dakar**. Le livrable suit le contrat de données du rapport :

- features : `origin`, `destination`, `distance_nm`, `vessel_speed_knots`,
  `vessel_type`, `wind_speed_knots`, `wave_height_m`,
  `port_congestion_level` ;
- cible : `actual_delay_hours` ;
- l'ETA théorique est `distance_nm / vessel_speed_knots`, puis l'ETA avec
  retard ajoute `actual_delay_hours` (ou le retard prédit).

## Installation et exécution

Dans PowerShell, depuis la racine du projet :

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python simulator.py
python train_model.py
```

Les deux scripts créent `data.csv`, `model.json` et `features.json`.

### API

```powershell
uvicorn api:app --reload
```

Endpoints :

- `POST /predict` : retourne `predicted_delay_hours` et `eta_hours` ;
- `POST /explain` : retourne les facteurs `feature_importances_` et une
  explication en français ;
- `GET /health` : vérifie que le modèle est chargé.

Pour activer l'authentification prévue dans le rapport :

```powershell
$env:OCEANDELAY_API_KEY="une-cle-secrete"
```

Le client doit alors envoyer cette valeur dans l'en-tête `X-API-Key`.
L'appel OpenAI est activé avec `OPENAI_API_KEY`. Sans cette variable, `/explain`
utilise une explication de secours basée sur les importances XGBoost.

### Dashboard

Dans un autre terminal :

```powershell
streamlit run dashboard.py
```

La carte Folium utilise OpenStreetMap et affiche des waypoints réalistes,
notamment le passage par le détroit de Gibraltar pour Tanger Med-Casablanca.

## Critique de l'arborescence du rapport

L'arborescence proposée dans le chapitre 2 est lisible et sépare correctement
simulation, ML, agents, API et interface. Elle présente toutefois trois défauts
pour un livrable en deux jours :

1. `graph.py` et `weather.py` multiplient les points d'entrée alors que le
   contrat de données n'est pas centralisé ;
2. `ml_model/` ne précise pas où sont les artefacts `model.json` et
   `features.json`, ni comment garantir l'ordre des features à l'inférence ;
3. l'architecture mentionne `/vessels`, Docker, Advisor et NetworkX, alors que
   les endpoints demandés ici sont seulement `/predict` et `/explain`.

Pour la démonstration rapide, les six fichiers à la racine rendent l'ordre
d'exécution explicite. Pour une version de production, il faudrait ensuite
réintroduire des packages (`simulator/`, `ml/`, `agents/`, `api/`,
`dashboard/`) et déplacer les constantes de contrat dans un module partagé.
