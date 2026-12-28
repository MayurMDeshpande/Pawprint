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

## Part B: build and deploy (your exercises)

Write these files yourself. Hints only, no answers.

| # | Task | You're done when |
|---|------|------------------|
| 1 | `npm run build` in `client/` and look inside `dist/` | You can explain why production doesn't need the Vite server |
| 2 | `server/Dockerfile` | `docker build` works and `docker run` (with `DATABASE_URL`) serves `/api/health` |
| 3 | `docker-compose.yml` with `db`, `api`, `web` (nginx) services and a volume for Postgres data | `docker compose up` serves the app at http://localhost |
| 4 | `nginx.conf`: serve `client/dist`, forward `/api/` to the `api` service | Notes save through nginx, not Vite |
| 5 | Rent a Linux server: SSH key login, non-root user, `ufw` allowing 22/80/443, install Docker | You can SSH in without a password |
| 6 | Clone the repo on the server, create `.env` with real secrets, `docker compose up -d` | App works at `http://<server-ip>` |
| 7 | Hostname (`<ip-with-dashes>.sslip.io` or a domain) + HTTPS with certbot | Padlock in the browser |
| 8 | (Optional) `.github/workflows/deploy.yml`: on push, SSH in, pull, rebuild, restart | A pushed change goes live on its own |

**Final check:** change something in the React UI, push, and see it live over HTTPS with old notes still there.

### Snags you'll probably hit (that's the point)

- Inside Compose, `localhost` means *this container*. The API must reach the DB by its **service name** (e.g. `db:5432`).
- The API may start before Postgres is ready and crash. Look into `restart:` policies or `depends_on` with a healthcheck.
- `dist/` and `node_modules/` are git-ignored: the server must build them, or your Dockerfile must.
- certbot needs port 80 reachable from the internet.
- Deleting the Postgres container is fine; deleting its **volume** deletes your notes.
