# Spotter | Weather-aware truck routing

React + Vite frontend with a Django REST API. Truck routes come from Valhalla, place search uses OpenStreetMap Nominatim, and hourly weather comes from Open-Meteo.

## Run locally

Backend (from `backend`):

```powershell
.venv\Scripts\python.exe manage.py migrate
.venv\Scripts\python.exe manage.py runserver
```

Frontend (from `frontend`):

```powershell
npm install
npm run dev
```

The frontend connects to `http://127.0.0.1:8000/api` by default. Set `VITE_API_URL` to override it. Copy `backend/.env.example` to `backend/.env` for Django settings and the routing service URL. The routing and weather providers are public services and require an internet connection.

## Verify

```powershell
.venv\Scripts\python.exe manage.py test api
.venv\Scripts\python.exe manage.py check
npm run build
```

Risk thresholds and the load overrides follow the supplied Spotter assessment. Route ranking orders severe-risk miles, high-risk miles, average risk, then travel time.
