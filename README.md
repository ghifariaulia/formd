# Formd

Fitness companion app backed by intervals.icu.

## Stack

- `backend/`: FastAPI proxy for intervals.icu and Claude
- `frontend/`: Astro web page and coach UI
- `mobile/`: Flutter mobile app

## Backend environment

Create `backend/.env`:

```env
INTERVALS_API_KEY=your_intervals_api_key
INTERVALS_ATHLETE_ID=your_athlete_id
CLAUDE_API_KEY=your_claude_api_key
CLAUDE_MODEL=claude-sonnet-4-20250514
```

The backend calls intervals.icu with HTTP Basic auth using `API_KEY` as the username and your API key as the password.

## Endpoints

```text
GET  /activities?count=20
GET  /fitness-curve
GET  /records
GET  /readiness
POST /chat
```

## Run locally

```sh
docker-compose up --build
```

Frontend: `http://localhost:4322`
Backend: `http://localhost:8082`
