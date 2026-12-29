# Pawprint

A tiny notes app (React + Express + PostgreSQL) whose only purpose is to practise
**building and deploying** a full-stack app by hand.

```
Browser ──HTTPS──► nginx ──┬── /        → React build (static files)
                           └── /api/*   → Express (port 3000) ──► Postgres (port 5432)
```

```
client/   React app (Vite). `npm run build` → static files in client/dist/
server/   Express API. Reads PORT and DATABASE_URL from the environment.
  db/schema.sql   Creates the notes table on startup (safe to re-run).
```

API: `GET /api/health`, `GET /api/notes`, `POST /api/notes {body}`, `PATCH /api/notes/:id {body}`.

---

## Part A: run it locally

Needs Node 20+ and Docker Desktop (just for Postgres here).

1. Start Postgres:
   ```
   docker run -d --name pawprint-db -e POSTGRES_USER=pawprint -e POSTGRES_PASSWORD=pawprint -e POSTGRES_DB=pawprint -p 5432:5432 postgres:17
   ```
2. Start the API (in `server/`):
   ```
   cp .env.example .env
   npm install
   npm run dev
   ```
   Check http://localhost:3000/api/health → `{"status":"ok","db":"ok"}`
3. Start the frontend (in `client/`, second terminal):
   ```
   npm install
   npm run dev
   ```
   Open http://localhost:5173, add a note, stop and restart everything, and confirm the note is still there.

---

## Part B: build and deploy

See [LEARNING_PLAN.md](LEARNING_PLAN.md). It's spoiler-free on purpose.
