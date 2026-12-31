# Pawprint guide: from your laptop to a live server

This is the step-by-step version of [LEARNING_PLAN.md](LEARNING_PLAN.md). Same tasks, same numbers.
The plan only says *what* to achieve. This guide says exactly what to do, why, what you should see, and what to take away.

## How to use it

Every task has the same parts:

- **Why:** the reason the task exists.
- **Do:** the exact steps.
- **Expect:** what you should see if it worked.
- **Learn:** the idea to keep, including answers to the plan's "Figure out" questions.
- **Write down:** what to put in your own notes, in your own words.

Work in order, because later tasks use files from earlier ones. Predict what will happen before you run a command. When your guess is wrong, that is the thing to write down.

**Which terminal?** Blocks marked `powershell` run on your Windows PC, from the `Pawprint` folder unless a step says otherwise. Blocks marked `bash` run on the Linux server, from Phase 4 onwards.

**Your notes file:** the plan says `NOTES.md` and you have `notes.md`. Windows treats those as the same file, so keep using `notes.md`.

**Placeholders to replace:**

| Placeholder | Meaning |
|---|---|
| `SERVER_IP` | your server's public IP address (from 4.1) |
| `notes.example.com` | your hostname (from 5.1) |
| `you@example.com` | your email address |

### Contents

| Phase | You end up with | Costs money? |
|---|---|---|
| [0 Baseline](#phase-0-baseline) | The app running, and you know how each part fails | No |
| [1 Builds](#phase-1-builds-and-artifacts) | Two Docker images | No |
| [2 Container networking](#phase-2-container-networking) | The whole app started by one command | No |
| [3 Reverse proxy](#phase-3-reverse-proxy) | nginx tuned and understood | No |
| [4 Server](#phase-4-the-host-and-the-internet) | The app on a locked-down Linux server | **Yes, monthly** |
| [5 DNS and TLS](#phase-5-dns-and-tls) | A hostname with HTTPS | **Domain name** |
| [6 Deployment](#phase-6-deployment) | Repeatable deploys and rollbacks | |
| [7 CI/CD](#phase-7-cicd) | `git push` updates the live site | |
| [8 Operations](#phase-8-operations) | Backups, logs, alerts, updates | |
| [9 Multi-host](#phase-9-multi-host-networking-stretch) | Several servers (optional) | **Extra servers** |

### The big picture

```
Browser ──► nginx (web) ──┬── /       → the built React files
                          └── /api/*  → Express (api) ──► Postgres (db)
```

Almost every problem you'll meet is "which of these arrows is broken?"

### Words used a lot

| Word | Meaning |
|---|---|
| **Image** | A packaged, read-only copy of an app and everything it needs. |
| **Container** | A running copy of an image. Disposable. |
| **Volume** | Storage that outlives containers. |
| **Port** | A numbered door on a machine. Web is 80 and 443, our API is 3000, Postgres is 5432. |
| **Reverse proxy** | A server that takes requests and passes them to other servers. nginx is ours. |
| **Registry** | An online store for images. |

---

# Phase 0: Baseline

## 0.1 Run it and break it

**Why:** You can't recognise a problem in production if you've never seen it. Here you cause each failure on purpose, while it's harmless, and record what it looks like.

**Do, part A: run it.** If all three parts are already running, skip to part B.

1. Start the database. In PowerShell this must be one line. (The multi-line version in your notes only works with a backtick `` ` `` at the end of each line.)
   ```powershell
   docker run -d --name pawprint-db -e POSTGRES_USER=pawprint -e POSTGRES_PASSWORD=pawprint -e POSTGRES_DB=pawprint -p 5432:5432 postgres:17
   ```
   If it says the name is already in use, the container exists. Start it instead:
   ```powershell
   docker start pawprint-db
   ```
2. In a second terminal, start the API:
   ```powershell
   cd server
   Copy-Item .env.example .env
   npm install
   npm run dev
   ```
3. In a third terminal, start the front end:
   ```powershell
   cd client
   npm install
   npm run dev
   ```
4. Open http://localhost:5173 and add a note.
5. Prove notes survive a restart: press Ctrl+C in the API and front-end terminals, run `docker restart pawprint-db`, start both again, and check the note is still there.

**Do, part B: break it.** Before each one, guess what the browser, the API terminal and the Vite terminal will show. Check the API directly with:

```powershell
curl.exe -i http://localhost:3000/api/health
```

(Type `curl.exe`, not `curl`. In PowerShell, plain `curl` is a different command.)

| # | Break it | Then put it back |
|---|---|---|
| 1 | Press Ctrl+C in the API terminal, refresh the browser | `npm run dev` |
| 2 | Wait 15 seconds without touching the app, then `docker stop pawprint-db` | `docker start pawprint-db` |
| 3 | Refresh the browser, then **straight away** `docker stop pawprint-db` | `docker start pawprint-db`, then restart the API |
| 4 | Stop the database, then start the API | start the database, then the API |
| 5 | In `server/.env` change the password to `wrong`, restart the API | change it back |
| 6 | Press Ctrl+C in the Vite terminal, refresh the browser | `npm run dev` |

**Expect:**

| Failure | What you see | Look first at |
|---|---|---|
| 1. API stopped | The page loads but says "Could not reach the API". Vite prints `http proxy error` and `ECONNREFUSED`. | API terminal |
| 2. Database stopped, app idle | The API keeps running. Health returns `503` with an empty `db` message, notes return `500`. It recovers by itself when the database returns. | `docker ps` |
| 3. Database stopped just after use | **The API crashes**: `terminating connection due to administrator command`, then `Failed running 'index.js'`. It doesn't come back by itself. | API terminal |
| 4. API started with no database | Exits immediately with `ECONNREFUSED` | `docker ps` |
| 5. Wrong password | Exits immediately with `password authentication failed`, code `28P01` | `server/.env` |
| 6. Vite stopped | The browser itself says it can't connect. The page doesn't load at all. | Vite terminal |

Failures 2 and 3 are the same event with different results. The API keeps database connections open for about 10 seconds after using them. If one is open when the database dies, an error fires that nothing in the code handles, and Node exits. That's a real bug, so fix it. In `server/index.js`, directly under the `const pool = ...` line, add:

```js
pool.on('error', (err) => console.error('Idle database connection lost:', err.message));
```

Repeat failure 3. The API now logs one line and survives.

**Learn:**
- `ECONNREFUSED` means "I reached the machine, but nothing is listening on that port". An authentication error means the network is fine and the credentials are wrong. Telling these apart saves hours.
- The browser's message is the least useful one. Work backwards: browser, then proxy, then API, then database.

**Write down:** the failure table in your own words, and which of your guesses were wrong.

---

# Phase 1: Builds and artifacts

## 1.1 What a build produces

**Why:** `npm run dev` is a tool for developers. Real users get the *build output*, so you need to know what's in it. (The wall of code you pasted earlier was one of these files.)

**Do:**

1. Build the front end and list the result:
   ```powershell
   cd client
   npm run build
   Get-ChildItem dist -Recurse -File | Select-Object Length, FullName
   Get-Content dist/index.html
   ```
2. Note the name of the `.js` file. Build again without changing anything and compare the name.
3. Change some visible text in `client/src/App.jsx`, build again and compare. Then undo the change.
4. Prove what the lock file does. In `server/`:
   ```powershell
   cd ../server
   Remove-Item -Recurse -Force node_modules
   npm ci
   ```

**Expect:** Three files:

| File | What it is |
|---|---|
| `index.html` | A tiny page that loads the other two |
| `assets/index-XXXX.js` | React plus your code, squashed together (about 225 kB) |
| `assets/index-XXXX.css` | Your styles |

No change gives the same filename. Changing the text gives a new one.

**Learn:**
- **Why hashed names?** The code in the name is calculated from the content. New content means a new name, so a browser can keep a file forever and never show an old version. You'll use this in 3.3.
- **What does the lock file guarantee?** `npm ci` installs the exact versions in `package-lock.json`. It does *not* fix your Node version, your operating system, or guarantee that a package is safe.
- **What does the API need instead?** It has no build step. A clean machine needs: Node, `package.json`, `package-lock.json`, `index.js`, the `db` folder, the installed packages, and the `DATABASE_URL` setting.

**Write down:** what each file in `dist` does, and the list of what the API needs.

## 1.2 Build-time vs runtime configuration

**Why:** Some settings are baked in when you build. Others are read when the app starts. Mix them up and you'll change a setting and wonder why nothing happens.

**Do:** See a build-time value for yourself.

1. In `client/src/main.jsx`, temporarily add at the bottom:
   ```js
   console.log('Greeting:', import.meta.env.VITE_GREETING);
   ```
2. Build with a value, then search the output for it:
   ```powershell
   cd client
   $env:VITE_GREETING = "hello-from-build"
   npm run build
   Select-String -Path dist/assets/*.js -Pattern "hello-from-build" -Quiet
   ```
3. Change the variable *without* rebuilding and search for the new value:
   ```powershell
   $env:VITE_GREETING = "changed-later"
   Select-String -Path dist/assets/*.js -Pattern "changed-later" -Quiet
   ```
4. Clean up: remove the line from `main.jsx`, run `Remove-Item Env:VITE_GREETING`, and rebuild.

**Expect:** The first search prints `True`. The second doesn't, because the file still has the old value.

**Learn:**

| Setting | Decided when | To change it |
|---|---|---|
| Any `VITE_...` variable | Build | Rebuild |
| The `/api/notes` address in `App.jsx` | Build | Rebuild |
| The proxy in `vite.config.js` | Dev server start (not used in production) | Restart Vite |
| `PORT`, `DATABASE_URL` | API start | Restart the API |

"Build once, deploy to many places" only works if nothing environment-specific is baked in. That's why Pawprint uses the address `/api/notes` with no server name: the same build works on any host. Also, never put a secret in a `VITE_` variable. It ends up in a file anyone can download.

**Write down:** the table, plus one sentence on why `/api/notes` has no hostname.

## 1.3 A production API image

**Why:** "Works on my machine" happens because machines differ. An image packages the app with the exact Node version and packages it needs.

**Do:**

1. Create a list of files Docker must never see:

   **File: `server/.dockerignore`**
   ```text
   node_modules
   .env
   .env.*
   *.log
   Dockerfile*
   .dockerignore
   ```
2. Create a simple first version. You'll improve it in 1.4.

   ```dockerfile
   # server/Dockerfile
   FROM node:24
   WORKDIR /app
   COPY package.json package-lock.json ./
   RUN npm ci
   COPY . .
   CMD ["node", "index.js"]
   ```
3. Build it, then look inside:
   ```powershell
   docker build -t pawprint-api:simple ./server
   docker run --rm pawprint-api:simple ls -a
   docker images pawprint-api
   ```
4. Add a comment to `server/index.js` and build again. Watch which steps say `CACHED`.

**Expect:** The image is large, about 1.6 GB. There's no `.env` in the listing. (`node_modules` is there, but it was installed inside the image, not copied from your PC.) The second build takes a second or two, with `npm ci` marked `CACHED`.

**Learn:**
- **Build context** is the folder you hand to Docker (`./server`). `.dockerignore` controls what's left out. Without it, your password file would be copied into the image.
- **Order matters.** Docker reuses each step until something changes, then redoes everything after it. Packages change rarely and code changes often, so packages go first.
- Your PC's `node_modules` must stay out because some packages contain Windows-specific files, and the container is Linux.

**Write down:** what each line of the Dockerfile does, and what would happen if `COPY . .` came before `npm ci`.

## 1.4 Smaller, safer images

**Why:** Everything in an image is something to download, patch and possibly exploit. Less is better.

**Do:**

1. Replace the Dockerfile:

   **File: `server/Dockerfile`**
   ```dockerfile
   # Stage 1: install production dependencies
   FROM node:24-alpine AS deps
   WORKDIR /app
   COPY package.json package-lock.json ./
   RUN npm ci --omit=dev

   # Stage 2: the image that actually ships
   FROM node:24-alpine
   ENV NODE_ENV=production
   WORKDIR /app
   COPY --from=deps /app/node_modules ./node_modules
   COPY package.json index.js ./
   COPY db ./db
   USER node
   EXPOSE 3000
   CMD ["node", "index.js"]
   ```
2. Build and compare:
   ```powershell
   docker build -t pawprint-api:small ./server
   docker images pawprint-api
   docker run --rm pawprint-api:simple whoami
   docker run --rm pawprint-api:small whoami
   docker history pawprint-api:small
   ```

**Expect:** Roughly 1.65 GB shrinks to about 250 MB. `whoami` prints `root` for the first and `node` for the second. In the history, your own code and packages are only about 6 MB. The rest is Node and Linux.

**Learn:**
- **What made it large?** The full `node:24` image includes compilers and tools you never use. `alpine` is a minimal Linux.
- **What's a multi-stage build for?** You do messy work in one stage and copy only the results into a clean one.
- **Why not root?** If someone breaks into your app, they get the permissions it runs with.

**Write down:** the before and after sizes, and a reason for each line.

## 1.5 A frontend image

**Why:** The front end also needs to be shipped. After the build it's only files, so it needs a web server (nginx), not Node.

**Do:**

1. **File: `client/.dockerignore`**
   ```text
   node_modules
   dist
   .env
   .env.*
   Dockerfile*
   .dockerignore
   ```
2. A first, simple nginx config. You'll build it up in Phase 3.

   **File: `client/nginx.conf`**
   ```nginx
   server {
       listen 80;
       root /usr/share/nginx/html;

       location / {
           try_files $uri /index.html;
       }
   }
   ```
3. **File: `client/Dockerfile`**
   ```dockerfile
   # Stage 1: build the React app
   FROM node:24-alpine AS build
   WORKDIR /app
   COPY package.json package-lock.json ./
   RUN npm ci
   COPY . .
   RUN npm run build

   # Stage 2: nginx serving only the built files
   FROM nginx:1.30-alpine
   COPY nginx.conf /etc/nginx/conf.d/default.conf
   COPY --from=build /app/dist /usr/share/nginx/html
   ```
4. Build and run it alone:
   ```powershell
   docker build -t pawprint-web:dev ./client
   docker run --rm -p 8080:80 pawprint-web:dev
   ```
5. Open http://localhost:8080, then stop it with Ctrl+C.

**Expect:** The page appears, and you can't load notes because no API is connected yet. That's correct for now.

**Learn:** Building *inside* the image means anyone, including a CI server, gets the same result with only Docker installed. Building on your PC is quicker but depends on what your PC has. The final image contains no Node and no source code.

**Write down:** why the final image doesn't need Node.

## 1.6 Versioning and registries

**Why:** Your server needs somewhere to download images from, and you need to know exactly which code each image contains.

**Do:**

1. Commit your work, so the image matches a real commit:
   ```powershell
   git add .
   git status
   ```
   Check that `.env` is **not** listed, then:
   ```powershell
   git commit -m "Add Dockerfiles"
   git push
   ```
2. On GitHub, go to Settings → Developer settings → Personal access tokens → Tokens (classic). Create one with the `write:packages` scope and a short expiry. Treat it like a password.
3. Log in. Paste the token when asked for a password:
   ```powershell
   docker login ghcr.io -u MayurMDeshpande
   ```
4. Build, tag with the commit, and push:
   ```powershell
   $TAG = git rev-parse HEAD
   docker build -t ghcr.io/mayurmdeshpande/pawprint-api:$TAG ./server
   docker build -t ghcr.io/mayurmdeshpande/pawprint-web:$TAG ./client
   docker push ghcr.io/mayurmdeshpande/pawprint-api:$TAG
   docker push ghcr.io/mayurmdeshpande/pawprint-web:$TAG
   ```
   Image names must be lowercase, even though your username isn't.

**Expect:** Both appear on your GitHub profile under **Packages**, private by default. Each push ends by printing a `sha256:...` digest.

**Learn:**
- **Tag vs digest:** a tag is a movable label. A digest is a fingerprint of the exact content and can't change.
- **Why not `latest`?** It only means "whatever was pushed last". You can't tell what's running or go back to the previous version. A commit tag answers both.

**Write down:** the push commands, and how you'd find the code behind a running image.

---

# Phase 2: Container networking

## 2.1 Containers talking to each other

**Why:** Three terminals and three commands is fragile. Compose describes the whole app in one file and starts it with one command.

**Do:**

1. Stop the old setup: Ctrl+C in both `npm run dev` terminals, then:
   ```powershell
   docker stop pawprint-db
   ```
2. In the `Pawprint` folder, create a settings file. Your `.gitignore` already keeps it out of git.

   **File: `.env`**
   ```text
   POSTGRES_PASSWORD=pawprint
   TAG=dev
   ```
3. **File: `compose.yaml`**
   ```yaml
   services:
     db:
       image: postgres:17
       environment:
         POSTGRES_USER: pawprint
         POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?set it in .env}
         POSTGRES_DB: pawprint
       volumes:
         - db-data:/var/lib/postgresql/data

     api:
       image: ghcr.io/mayurmdeshpande/pawprint-api:${TAG:-dev}
       build: ./server
       environment:
         PORT: 3000
         DATABASE_URL: postgres://pawprint:${POSTGRES_PASSWORD}@db:5432/pawprint
       depends_on:
         - db

     web:
       image: ghcr.io/mayurmdeshpande/pawprint-web:${TAG:-dev}
       build: ./client
       ports:
         - "80:80"
       depends_on:
         - api

   volumes:
     db-data:
   ```
4. nginx must now pass `/api` to the API. Replace the config:

   **File: `client/nginx.conf`**
   ```nginx
   server {
       listen 80;
       root /usr/share/nginx/html;

       location /api/ {
           proxy_pass http://api:3000;
       }

       location / {
           try_files $uri /index.html;
       }
   }
   ```
5. Start everything:
   ```powershell
   docker compose up -d --build
   docker compose ps -a
   ```
6. If `api` shows `Exited`, that's the start-up problem you fix in 2.4. The API started before the database was ready. For now, run `docker compose up -d` again. If `web` exited too, it's because it couldn't find `api`, and the same command fixes it.
7. Open http://localhost and add a note.

**Expect:** The app works on plain http://localhost. In `docker compose ps`, only `web` has an arrow like `0.0.0.0:80->80/tcp`. Your old notes aren't there, because this is a new database with its own storage. The old ones are still in the `pawprint-db` container.

**Learn:**
- **Names:** Compose gives containers a private network with its own DNS, so `db` and `api` work as hostnames.
- **`localhost` inside a container means that container itself**, not your PC. That's why `DATABASE_URL` says `@db`.
- **Listening, exposing, publishing:** *listening* is the app accepting connections. *Exposing* (`EXPOSE`) is only documentation. *Publishing* (`ports:`) makes it reachable from outside. Only `web` is published.

**Write down:** the difference between those three words, and why `localhost` would fail in `DATABASE_URL`.

## 2.2 Look at the network

**Why:** Believing the database is private isn't the same as proving it.

**Do:**

```powershell
docker network ls
docker network inspect pawprint_default
docker compose exec web cat /etc/resolv.conf
docker compose exec web nslookup api
docker compose exec web nslookup db
```

Now try to reach the database and the API from your PC:

```powershell
Test-NetConnection localhost -Port 5432
Test-NetConnection localhost -Port 3000
Test-NetConnection localhost -Port 80
```

**Expect:** Each container has an address like `172.18.0.x`. The DNS server is `127.0.0.11`, which is Docker's own. Only port 80 says `TcpTestSucceeded : True`. If 5432 or 3000 succeeds, your old setup is still running.

**Learn:** The database can't be attacked from outside if nothing outside can reach it. You shouldn't be able to reach it from your PC. When you need to look inside, go through Docker:

```powershell
docker compose exec db psql -U pawprint -c "SELECT * FROM notes;"
```

**Write down:** a drawing of the network with your real IPs and ports.

## 2.3 Bind addresses

**Why:** "Connection refused" and "oops, it's public" are often the same setting: which address a program listens on.

**Do:**

1. Make the address configurable. In `server/index.js`, under the `const PORT` line, add:
   ```js
   const HOST = process.env.HOST || '0.0.0.0';
   ```
   and change `app.listen(PORT, (err) => {` to:
   ```js
   app.listen(PORT, HOST, (err) => {
   ```
2. **Too closed:** in `compose.yaml`, temporarily add `HOST: 127.0.0.1` under the API's `environment`. Then:
   ```powershell
   docker compose up -d --build
   curl.exe -i http://localhost/api/health
   docker compose exec api wget -qO- http://127.0.0.1:3000/api/health
   docker compose logs web --tail 5
   ```
3. Remove the `HOST` line.
4. **Too open:** temporarily add this to the `db` service:
   ```yaml
       ports:
         - "5432:5432"
   ```
   Run `docker compose up -d`, then `docker compose ps db`. Find your PC's network address with `ipconfig` and test it with `Test-NetConnection YOUR_PC_IP -Port 5432`.
5. Change it to `"127.0.0.1:5432:5432"`, run `docker compose up -d` and test again.
6. Remove the `ports` lines from `db` and run `docker compose up -d`.

**Expect:** In step 2, the browser side gets `502`, the check from *inside* the container works, and the web log says `Connection refused`. In step 4, the database answers on your network address. In step 5, it doesn't.

**Learn:**
- `127.0.0.1` means "only accept connections from this same machine". `0.0.0.0` means "accept from any network".
- In a container, use `0.0.0.0`. Otherwise other containers can't get in. It's safe because the container's network is private.
- On a host, `0.0.0.0` can mean the whole internet. Publishing `5432:5432` uses it by default.

**Write down:** which setting caused "refused" and which caused "too much".

## 2.4 Startup order and resilience

**Why:** Servers reboot and programs crash. The app must come back without you.

**Do:**

1. Replace `compose.yaml`. It adds health checks, waiting, and automatic restarts:

   **File: `compose.yaml`**
   ```yaml
   services:
     db:
       image: postgres:17
       environment:
         POSTGRES_USER: pawprint
         POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?set it in .env}
         POSTGRES_DB: pawprint
       volumes:
         - db-data:/var/lib/postgresql/data
       healthcheck:
         test: ["CMD-SHELL", "pg_isready -h 127.0.0.1 -U pawprint -d pawprint"]
         interval: 3s
         timeout: 3s
         retries: 20
       restart: unless-stopped

     api:
       image: ghcr.io/mayurmdeshpande/pawprint-api:${TAG:-dev}
       build: ./server
       environment:
         PORT: 3000
         DATABASE_URL: postgres://pawprint:${POSTGRES_PASSWORD}@db:5432/pawprint
       depends_on:
         db:
           condition: service_healthy
       healthcheck:
         test: ["CMD", "node", "-e", "fetch('http://127.0.0.1:3000/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]
         interval: 5s
         timeout: 3s
         retries: 5
       restart: unless-stopped

     web:
       image: ghcr.io/mayurmdeshpande/pawprint-web:${TAG:-dev}
       build: ./client
       ports:
         - "${WEB_PORT:-80}:80"
       depends_on:
         - api
       restart: unless-stopped

   volumes:
     db-data:
   ```
2. nginx has its own start-up weakness: it looks up `api` once and remembers the address, so it breaks if the API gets a new one. Tell it to keep checking:

   **File: `client/nginx.conf`**
   ```nginx
   upstream api {
       zone api 64k;
       resolver 127.0.0.11 valid=2s;
       resolver_timeout 2s;
       server api:3000 resolve;
   }

   server {
       listen 80;
       root /usr/share/nginx/html;

       location /api/ {
           proxy_pass http://api;
       }

       location / {
           try_files $uri /index.html;
       }
   }
   ```
3. Create a script that does ten cold starts:

   **File: `cold-start.ps1`**
   ```powershell
   param([int]$Runs = 10, [string]$Url = 'http://localhost/api/health')
   foreach ($i in 1..$Runs) {
     docker compose down 2>$null
     docker compose up -d 2>$null
     $code = '000'
     foreach ($t in 1..60) {
       $code = curl.exe -s -o NUL -w '%{http_code}' $Url
       if ($code -eq '200') { break }
       Start-Sleep -Seconds 1
     }
     "Run ${i}: HTTP $code after about $t s"
   }
   ```
   ```powershell
   docker compose up -d --build
   powershell -ExecutionPolicy Bypass -File cold-start.ps1
   ```
4. Crash the API and watch it return:
   ```powershell
   docker compose exec api node -e "process.kill(1, 'SIGTERM')"
   docker compose ps api
   ```

**Expect:** Ten lines, all `HTTP 200`. After the crash, `ps` shows the API "Up" for only a few seconds, because Docker restarted it.

**Learn:**
- **Started isn't ready.** Postgres's container is "started" seconds before it accepts connections. `service_healthy` waits for the real thing.
- `restart: unless-stopped` covers crashes and reboots, but respects you stopping something deliberately. After a PC reboot, it only works once Docker Desktop is running.

**Write down:** your ten results, and "started" versus "ready" in one sentence.

## 2.5 State

**Why:** Containers are disposable. Your data isn't. Know exactly where the line is.

**Do:**

1. Add a note, then find where the data lives:
   ```powershell
   docker volume ls
   docker volume inspect pawprint_db-data
   ```
2. Destroy and recreate every container:
   ```powershell
   docker compose down
   docker compose up -d --build --force-recreate
   ```
   Check the note is still there.
3. Now lose it on purpose. **This permanently deletes this stack's notes:**
   ```powershell
   docker compose down -v
   docker compose up -d
   ```

**Expect:** Notes survive step 2 and are gone after step 3.

**Learn:** The data is in the volume `pawprint_db-data`, not in the container. The action that loses it is deleting the volume: `docker compose down -v` or `docker volume rm`. One extra letter makes the difference.

**Write down:** `down -v`, with a big warning next to it.

---

# Phase 3: Reverse proxy

You already have a working nginx. This phase makes it good, and makes sure you understand it.

## 3.1 Route traffic

**Why:** One front door on one address. The browser sees a single site, so you avoid cross-site permission problems (CORS), and the API stays hidden.

**Do:**

1. Make sure Vite is stopped, then try different kinds of address:
   ```powershell
   curl.exe -i http://localhost/
   curl.exe -i http://localhost/api/health
   curl.exe -i http://localhost/some/deep/page
   ```
2. In `client/nginx.conf`, temporarily change `try_files $uri /index.html;` to `try_files $uri =404;`. Rebuild with `docker compose up -d --build web` and try the deep page again. Then undo it and rebuild.

**Expect:** The first and third return the same HTML page with `200`. The second returns JSON. After the temporary change, the deep page gives `404`.

**Learn:**
- **How nginx chooses:** for simple prefixes like ours, the longest match wins. `/api/health` matches both `/` and `/api/`, and `/api/` is longer.
- **What path does the API receive?** `proxy_pass http://api;` has nothing after the name, so the full path is passed on. Add a trailing slash (`http://api/`) and nginx would remove the `/api/` part, and every route would break.
- **Refreshing a deep link:** in a single-page app, `/some/deep/page` isn't a real file. The fallback sends `index.html` and lets React sort it out.

**Write down:** what `try_files $uri /index.html` does, in plain words.

## 3.2 What the backend sees

**Why:** Behind a proxy, every request seems to come from the proxy. Without a fix, your logs can't tell you who did what.

**Do:**

1. In `client/nginx.conf`, make the `/api/` block:
   ```nginx
       location /api/ {
           proxy_pass http://api;
           proxy_set_header Host $host;
           proxy_set_header X-Forwarded-For $remote_addr;
           proxy_set_header X-Forwarded-Proto $scheme;
           proxy_set_header X-Request-ID $request_id;
       }
   ```
2. In `server/index.js`, replace the two lines `const app = express();` and `app.use(express.json());` with:
   ```js
   const app = express();
   app.set('trust proxy', 1);

   // One log line per request, written when the response has been sent.
   app.use((req, res, next) => {
     const start = Date.now();
     res.on('finish', () => {
       console.log(JSON.stringify({
         time: new Date().toISOString(),
         id: req.get('x-request-id'),
         ip: req.ip,
         proto: req.protocol,
         method: req.method,
         path: req.originalUrl,
         status: res.statusCode,
         ms: Date.now() - start,
       }));
     });
     next();
   });

   app.use(express.json());
   ```
3. Rebuild, make a request and try to fake your address:
   ```powershell
   docker compose up -d --build
   curl.exe http://localhost/api/health
   curl.exe -H "X-Forwarded-For: 1.2.3.4" http://localhost/api/health
   docker compose logs api --tail 4
   ```

**Expect:** One JSON line per request. The fake `1.2.3.4` never appears. On your PC the `ip` is a Docker address like `172.18.0.1`, not your real one, because Docker Desktop sits in between. You'll see real addresses on the Linux server in Phase 4.

**Learn:**
- The proxy passes on the original details in `X-Forwarded-*` headers. `X-Forwarded-Proto` is how the API knows the visitor used HTTPS.
- **Anyone can send those headers.** It's safe here for two reasons: nginx *overwrites* `X-Forwarded-For` with the address it really saw, and nobody can reach the API without going through nginx. `trust proxy: 1` means "trust exactly one proxy".

**Write down:** those two reasons.

## 3.3 Caching and compression

**Why:** Faster loads and less traffic, without ever showing someone an old version.

**Do:**

1. In `client/nginx.conf`, add this under the `root` line:
   ```nginx
       gzip on;
       gzip_types text/css application/javascript application/json image/svg+xml;
       gzip_min_length 1024;
   ```
   and replace the `location /` block with:
   ```nginx
       location /assets/ {
           add_header Cache-Control "public, max-age=31536000, immutable";
           try_files $uri =404;
       }

       location / {
           add_header Cache-Control "no-cache";
           try_files $uri /index.html;
       }
   ```
2. Rebuild with `docker compose up -d --build web`.
3. Open http://localhost, press F12, choose **Network** and refresh twice. Click each file and read its Response Headers.

**Expect:**

| Response | `Cache-Control` | Compressed? |
|---|---|---|
| `index.html` | `no-cache` | No, too small to bother |
| `.js` in `/assets/` | one year, `immutable` | Yes, about 225 kB becomes about 70 kB |
| `/api/notes` | none | Only when over 1 kB |

On the second refresh, the assets come from the browser's cache.

**Learn:** Hashed files can be kept forever because their content never changes under the same name. `index.html` must always be checked, since it says which hashed files are current. `no-cache` means "check before using it", not "never store it". Compress text. Don't compress images like JPG or PNG, which are compressed already.

**Write down:** what would go wrong if `index.html` were cached for a year.

## 3.4 Timeouts and limits

**Why:** nginx has default limits. Better to meet them now than during an outage.

**Do:**

1. This is the finished config, with your earlier edits plus limits and a request ID in the logs. Replace the whole file:

   **File: `client/nginx.conf`**
   ```nginx
   log_format pawprint '$remote_addr [$time_iso8601] "$request" $status ${request_time}s id=$request_id';

   upstream api {
       zone api 64k;
       resolver 127.0.0.11 valid=2s;
       resolver_timeout 2s;
       server api:3000 resolve;
   }

   server {
       listen 80;
       root /usr/share/nginx/html;
       access_log /var/log/nginx/access.log pawprint;

       gzip on;
       gzip_types text/css application/javascript application/json image/svg+xml;
       gzip_min_length 1024;

       client_max_body_size 100k;

       location /api/ {
           proxy_pass http://api;
           proxy_set_header Host $host;
           proxy_set_header X-Forwarded-For $remote_addr;
           proxy_set_header X-Forwarded-Proto $scheme;
           proxy_set_header X-Request-ID $request_id;
           proxy_connect_timeout 3s;
           proxy_read_timeout 15s;
           add_header X-Request-ID $request_id always;
       }

       location /assets/ {
           add_header Cache-Control "public, max-age=31536000, immutable";
           try_files $uri =404;
       }

       location / {
           add_header Cache-Control "no-cache";
           try_files $uri /index.html;
       }
   }
   ```
   ```powershell
   docker compose up -d --build web
   ```
2. **Too large:**
   ```powershell
   "a" * 200000 | Out-File -Encoding ascii big.txt
   curl.exe -i -X POST --data-binary "@big.txt" http://localhost/api/notes
   Remove-Item big.txt
   ```
3. **Too slow.** Freeze the API:
   ```powershell
   docker compose pause api
   curl.exe -i http://localhost/api/health
   docker compose unpause api
   ```
4. **Down:**
   ```powershell
   docker compose stop api
   curl.exe -i http://localhost/api/health
   docker compose start api
   ```

**Expect:**

| Case | Status | How long |
|---|---|---|
| Too large | `413` | Instant |
| Frozen | `504` | 15 seconds |
| Stopped | `504` if nginx still has the old address, `502` after that | Up to 3 seconds |

In the browser, all of them appear as "Could not save the note" or "Could not reach the API".

**Learn:**
- `413` = you sent too much. `502` = I couldn't get a proper answer from the API. `504` = the API didn't answer in time.
- nginx's own defaults are 1 MB for uploads and 60 seconds for waiting. A minute is a long time to stare at a frozen page, so 15 seconds is a deliberate choice.

**Write down:** the three codes and the values you chose. Then commit your work.

---

# Phase 4: The host and the internet

**From here you're on the real internet.** You need a credit card for the server. New servers get attacked by automated scanners within minutes, so do 4.1 to 4.3 in one sitting.

## 4.1 A server

**Why:** You need a computer that's always on and has a public address.

**Do:**

1. Choose a provider, for example Hetzner, DigitalOcean, Linode or Vultr. Check the current price on the order page.
2. **Set a billing alert first.** At many providers this is an alert, not a hard limit.
3. If you don't have an SSH key, make one and accept the default location. You probably do, since you already push to GitHub over SSH:
   ```powershell
   Get-ChildItem $env:USERPROFILE\.ssh
   ssh-keygen -t ed25519
   ```
4. Copy the **public** key, the one ending in `.pub`:
   ```powershell
   Get-Content $env:USERPROFILE\.ssh\id_ed25519.pub | Set-Clipboard
   ```
5. Create the server: Ubuntu LTS (24.04 or 26.04), the smallest **x86/AMD64** plan with at least 2 GB of memory, with your public key pasted in. Avoid ARM plans, because the images you built are for x86.
6. Create a firewall in the provider's website and attach it to the server. Allow incoming TCP 22, 80 and 443, and nothing else.
7. Find the delete button. You don't need to press it. You need to know where it is.

**Expect:** A public IP address. That's your `SERVER_IP`.

**Learn:** You usually pay for as long as the server *exists*, even when it's switched off. Deleting it stops the charge. Some providers also bill separately for the IPv4 address, extra traffic and backups. The provider's firewall sits in front of your server, which matters in 4.3.

**Write down:** the IP, the monthly cost, and how to delete everything.

## 4.2 SSH

**Why:** SSH is the door to your server. Passwords can be guessed. Keys effectively can't.

**Do:**

1. Connect:
   ```powershell
   ssh root@SERVER_IP
   ```
   It asks whether you trust this host. Many providers show the fingerprint in their web console, so compare them, then type `yes`.
2. On the server, update it and create a normal user:
   ```bash
   apt update && apt upgrade -y
   adduser deploy
   usermod -aG sudo deploy
   rsync --archive --chown=deploy:deploy ~/.ssh /home/deploy
   ```
3. **Keep this window open.** In a *new* terminal, check that the new user works:
   ```powershell
   ssh deploy@SERVER_IP
   ```
   Run `sudo whoami`. It should print `root`.
4. Only when that works, turn off root and password logins:
   ```bash
   sudo tee /etc/ssh/sshd_config.d/00-hardening.conf <<'EOF'
   PermitRootLogin no
   PasswordAuthentication no
   KbdInteractiveAuthentication no
   EOF
   sudo sshd -t && sudo systemctl restart ssh
   sudo sshd -T | grep -E 'permitrootlogin|passwordauthentication'
   ```
   The name starts with `00-` because SSH uses the first value it finds, and some providers add a file that turns passwords on.
5. Test from a third terminal before closing the others:
   ```powershell
   ssh deploy@SERVER_IP
   ssh root@SERVER_IP
   ssh -o PubkeyAuthentication=no deploy@SERVER_IP
   ```

**Expect:** The first works. The other two say `Permission denied`. If you lock yourself out, use the web console on the provider's site.

**Learn:**
- **What happens when you connect:** the two sides agree on encryption, the server proves who it is with its *host key*, then you prove who you are with yours. Your private key never leaves your PC.
- **Why did it ask to trust GitHub, and now this server?** Your PC had never seen that host key. It remembers it in `known_hosts`. A warning that the key has *changed* later means either the server was rebuilt or someone is impersonating it.

**Write down:** the two refusal messages, and the rule "never close the working window until the new one works".

## 4.3 Firewall, and what Docker does to it

**Why:** Docker quietly bypasses Ubuntu's usual firewall. Plenty of people have exposed databases this way.

**Do:**

1. Install Docker by following the "Install using the apt repository" steps at https://docs.docker.com/engine/install/ubuntu/. They end with:
   ```bash
   sudo apt install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
   ```
2. Let your user run Docker, then log out and back in. Membership of this group is as powerful as root, so only give it to trusted users.
   ```bash
   sudo usermod -aG docker deploy
   ```
3. Turn on Ubuntu's firewall. Allow SSH *first*:
   ```bash
   sudo ufw allow OpenSSH
   sudo ufw allow 80/tcp
   sudo ufw allow 443/tcp
   sudo ufw enable
   sudo ufw status
   ```
4. Run a "mistake" on port 8888, which ufw doesn't allow:
   ```bash
   docker run -d --rm --name leak -p 8888:80 nginx:1.30-alpine
   ```
5. In the provider's firewall, **temporarily** allow TCP 8888. Then test from your PC:
   ```powershell
   Test-NetConnection SERVER_IP -Port 8888
   ```
6. Remove the 8888 rule from the provider's firewall and test again.
7. Scan your own server from your PC. Install nmap from https://nmap.org first, and only ever scan machines you own.
   ```powershell
   nmap -Pn -p- SERVER_IP
   ```
8. Clean up on the server:
   ```bash
   docker stop leak
   ```

**Expect:** Step 5 **succeeds**, even though ufw never allowed 8888. Step 6 fails, because the provider's firewall stops it. The scan shows only 22 open. Ports 80 and 443 show as closed until something is running there. A full scan can take a while.

**Learn:** Docker redirects traffic for published ports before ufw's rules see it. You have two real protections: don't publish ports you don't need (or publish on `127.0.0.1` only), and use the provider's firewall, which filters before traffic reaches your server.

**Write down:** "ufw does not protect published Docker ports", and your proof.

## 4.4 Observe traffic

**Why:** Seeing real packets turns networking from theory into fact. It also shows exactly why HTTPS matters.

The app has to be on the server first, so you do a basic first deployment here. Phase 6 makes it proper.

**Do, part A: get the app running.**

1. On your PC, commit, then build and push images with the commands from 1.6. Note the tag:
   ```powershell
   git rev-parse HEAD
   ```
2. On the server:
   ```bash
   sudo mkdir -p /opt/pawprint
   sudo chown deploy:deploy /opt/pawprint
   ```
3. From your PC, copy only the compose file. The server doesn't need your source code:
   ```powershell
   scp compose.yaml deploy@SERVER_IP:/opt/pawprint/
   ```
4. On the server, create the settings with a strong random password. Put your real tag in place of `PASTE_TAG`:
   ```bash
   cd /opt/pawprint
   umask 077
   printf 'POSTGRES_PASSWORD=%s\nTAG=%s\n' "$(openssl rand -hex 24)" "PASTE_TAG" > .env
   ls -l .env
   ```
5. On GitHub, create a second classic token with **only** `read:packages`. Then:
   ```bash
   docker login ghcr.io -u MayurMDeshpande
   docker compose pull
   docker compose up -d
   ```
6. Open `http://SERVER_IP` in your browser. It isn't encrypted yet, so don't write anything private.

**Do, part B: watch it.**

1. On the server:
   ```bash
   sudo apt install -y tcpdump
   sudo tcpdump -i any -nn -A 'tcp port 80'
   ```
2. Add a note in the browser. Press Ctrl+C in tcpdump and read what it caught.
3. Run `docker compose logs api --tail 5` and look at the `ip` field.

**Expect:** Three short packets first, with flags `[S]`, `[S.]` and `[.]`. Then your request, starting `POST /api/notes`, with **your note in readable text**. Then `HTTP/1.1 201 Created`. The same packets can appear more than once, because `-i any` sees them on both the server's and Docker's network. The API log now shows your real public IP.

**Learn:** `S`, `S.`, `.` is the TCP handshake: "can we talk?", "yes, can you hear me?", "yes". Everything after it is readable by anyone along the route. Repeat this on port 443 after 5.2 and you'll see only scrambled data.

**Write down:** one captured handshake and request, labelled.

---

# Phase 5: DNS and TLS

## 5.1 DNS

**Why:** People use names, not numbers. HTTPS certificates are also normally issued for names.

**Do:**

1. Buy a cheap domain, or use one you own. Check the *renewal* price, not only the first year.
2. In its DNS settings, add an **A** record: name `notes`, value `SERVER_IP`, TTL 300.
3. Check it from your PC:
   ```powershell
   nslookup notes.example.com
   nslookup notes.example.com 1.1.1.1
   ```
4. Follow the whole chain on the server:
   ```bash
   sudo apt install -y dnsutils
   dig +trace notes.example.com
   ```
5. Turn off Wi-Fi on your phone and open `http://notes.example.com`.

**Expect:** Your server's IP. The trace goes from the root (`.`), to `.com`, to your domain's DNS servers, to your record. Your phone shows the app.

**Learn:**
- **Record types:** A (name to IPv4), AAAA (name to IPv6), CNAME (name to another name), MX (email), TXT (text, often proof of ownership), NS (which servers are in charge). You need only A for now.
- **TTL** is how many seconds others may remember the answer. Two machines can disagree because one is still using a remembered old answer. Lower the TTL *before* a planned move.

**Write down:** the steps in your trace, and your DNS record.

## 5.2 Certificates

**Why:** HTTPS stops others reading or changing the traffic, and proves visitors reached the real site.

**Do:**

1. On your PC, create the production config. Replace `notes.example.com` in **both** certificate paths.

   **File: `nginx.prod.conf`**
   ```nginx
   log_format pawprint '$remote_addr [$time_iso8601] "$request" $status ${request_time}s id=$request_id';

   upstream api {
       zone api 64k;
       resolver 127.0.0.11 valid=2s;
       resolver_timeout 2s;
       server api:3000 resolve;
   }

   # Plain HTTP: answer certificate checks, send everyone else to HTTPS.
   server {
       listen 80;
       server_name _;

       location /.well-known/acme-challenge/ {
           root /var/www/certbot;
       }

       location / {
           return 301 https://$host$request_uri;
       }
   }

   server {
       listen 443 ssl;
       http2 on;
       server_name _;
       root /usr/share/nginx/html;
       access_log /var/log/nginx/access.log pawprint;

       ssl_certificate     /etc/letsencrypt/live/notes.example.com/fullchain.pem;
       ssl_certificate_key /etc/letsencrypt/live/notes.example.com/privkey.pem;
       ssl_protocols TLSv1.2 TLSv1.3;
       ssl_ciphers ECDHE-ECDSA-AES128-GCM-SHA256:ECDHE-RSA-AES128-GCM-SHA256:ECDHE-ECDSA-AES256-GCM-SHA384:ECDHE-RSA-AES256-GCM-SHA384:ECDHE-ECDSA-CHACHA20-POLY1305:ECDHE-RSA-CHACHA20-POLY1305;
       ssl_prefer_server_ciphers off;
       ssl_session_cache shared:SSL:10m;
       ssl_session_timeout 1d;

       gzip on;
       gzip_types text/css application/javascript application/json image/svg+xml;
       gzip_min_length 1024;

       client_max_body_size 100k;

       location /api/ {
           proxy_pass http://api;
           proxy_set_header Host $host;
           proxy_set_header X-Forwarded-For $remote_addr;
           proxy_set_header X-Forwarded-Proto $scheme;
           proxy_set_header X-Request-ID $request_id;
           proxy_connect_timeout 3s;
           proxy_read_timeout 15s;
           add_header X-Request-ID $request_id always;
       }

       location /assets/ {
           add_header Cache-Control "public, max-age=31536000, immutable";
           try_files $uri =404;
       }

       location / {
           add_header Cache-Control "no-cache";
           try_files $uri /index.html;
       }
   }
   ```
2. nginx won't start with a certificate that doesn't exist yet, so you need a tiny temporary config to get the first one.

   **File: `nginx.bootstrap.conf`**
   ```nginx
   server {
       listen 80;

       location /.well-known/acme-challenge/ {
           root /var/www/certbot;
       }

       location / {
           return 503;
       }
   }
   ```
3. Add the production-only settings in a second compose file.

   **File: `compose.prod.yaml`**
   ```yaml
   services:
     web:
       ports:
         - "443:443"
       volumes:
         - ${NGINX_CONF:-./nginx.prod.conf}:/etc/nginx/conf.d/default.conf:ro
         - certs:/etc/letsencrypt:ro
         - acme:/var/www/certbot:ro

     certbot:
       image: certbot/certbot
       profiles: [tools]
       volumes:
         - certs:/etc/letsencrypt
         - acme:/var/www/certbot

   volumes:
     certs:
     acme:
   ```
4. Copy all three over:
   ```powershell
   scp nginx.prod.conf nginx.bootstrap.conf compose.prod.yaml deploy@SERVER_IP:/opt/pawprint/
   ```
5. On the server, tell Compose to always use both files, then start in temporary mode. The site is down until step 8.
   ```bash
   cd /opt/pawprint
   echo 'COMPOSE_FILE=compose.yaml:compose.prod.yaml' >> .env
   NGINX_CONF=./nginx.bootstrap.conf docker compose up -d web
   ```
6. Practise first. Let's Encrypt limits real requests, but practice ones have much higher limits:
   ```bash
   docker compose run --rm certbot certonly --webroot -w /var/www/certbot -d notes.example.com --email you@example.com --agree-tos --no-eff-email --dry-run
   ```
7. If it says the dry run was successful, run the same command **without** `--dry-run`.
8. Switch to the real config:
   ```bash
   docker compose up -d web
   ```
9. Set up automatic renewal. Test it, then schedule it twice a day:
   ```bash
   docker compose run --rm certbot renew --dry-run
   crontab -e
   ```
   Add this line at the bottom:
   ```text
   17 3,15 * * * cd /opt/pawprint && docker compose run --rm -T certbot renew -q && docker compose exec -T web nginx -s reload
   ```
10. Check from your PC:
    ```powershell
    curl.exe -I http://notes.example.com
    curl.exe https://notes.example.com/api/health
    ```

**Expect:** HTTP gives `301` to HTTPS. HTTPS gives `{"status":"ok","db":"ok"}`. The browser shows no warnings. If the dry run fails, check that DNS points to the server and that port 80 is open.

**Learn:**
- **What it proves:** that whoever holds the certificate controls that domain name. It doesn't prove the site is honest.
- **Chain of trust:** your browser trusts a few root authorities. A root vouches for an intermediate, which vouches for your certificate.
- **Challenge types:** HTTP-01 (used here) fetches a file over port 80. DNS-01 checks a DNS record and is needed for wildcards. TLS-ALPN-01 uses port 443.
- **At expiry**, browsers show a full-page warning. Let's Encrypt certificates have lasted 90 days. They're due to drop to 64 days in February 2027 and 45 in February 2028. Let's Encrypt no longer sends expiry emails, so you'll add your own check in 8.3. `certbot renew` only acts when a renewal is due, so running it often is fine.

**Write down:** how and when renewal happens, and how you'd check that it works.

## 5.3 TLS in depth

**Why:** "Has HTTPS" and "has good HTTPS" are different.

**Do:**

1. Watch a handshake:
   ```powershell
   curl.exe -v https://notes.example.com/api/health
   ```
   On the server, see more detail:
   ```bash
   openssl s_client -connect notes.example.com:443 -servername notes.example.com </dev/null | head -40
   ```
2. Confirm old versions are refused. This should fail:
   ```bash
   openssl s_client -connect notes.example.com:443 -tls1_1 </dev/null
   ```
3. Test your site at https://www.ssllabs.com/ssltest/. Tick the option to hide it from the public boards.
4. Add HSTS, starting with **five minutes**. In `nginx.prod.conf`, add this line inside **each of the three** `location` blocks of the 443 server:
   ```nginx
           add_header Strict-Transport-Security "max-age=300" always;
   ```
   It has to be in each one, because nginx ignores outer `add_header` lines as soon as a block has its own.
5. Copy it over, then check and reload:
   ```powershell
   scp nginx.prod.conf deploy@SERVER_IP:/opt/pawprint/
   ```
   ```bash
   docker compose exec web nginx -t && docker compose exec web nginx -s reload
   ```
6. After a week or so without trouble, raise it to `max-age=31536000` (one year) and test again.

**Expect:** Before HSTS, a good grade, normally A. With long-lived HSTS, usually A+.

**Learn:**
- **The handshake:** the browser offers versions and ciphers, the server picks and sends its certificate, both agree on a secret key without ever sending it, and everything after that is encrypted.
- **What we allow:** only TLS 1.2 and 1.3. Older versions have known weaknesses.
- **HSTS** tells browsers "only ever use HTTPS here". The danger: if your HTTPS breaks, visitors *can't* click past the error until the time runs out, and you can't undo it remotely. That's why you start small.

**Write down:** your grade, each finding explained, and why you started with 300 seconds.

---

# Phase 6: Deployment

## 6.1 Secrets

**Why:** Leaked passwords are one of the most common ways systems get broken into. Git remembers everything, even files you deleted.

**Do:** You already created a random password in 4.4. Now prove it's safe.

1. On the server:
   ```bash
   cd /opt/pawprint
   ls -l .env
   grep POSTGRES_PASSWORD .env
   ```
   Permissions should be `-rw-------`, meaning only you can read it.
2. On your PC, check that no `.env` was ever committed. This should print nothing:
   ```powershell
   git log --all --oneline -- .env server/.env
   ```
3. Check the images. No password should appear:
   ```powershell
   docker history --no-trunc ghcr.io/mayurmdeshpande/pawprint-api:$(git rev-parse HEAD)
   docker run --rm ghcr.io/mayurmdeshpande/pawprint-api:$(git rev-parse HEAD) ls -a
   ```
4. On the server, see who *can* read it:
   ```bash
   docker compose exec api env | grep DATABASE_URL
   ```
5. Practise changing it. Editing `.env` alone isn't enough:
   ```bash
   NEW=$(openssl rand -hex 24)
   docker compose exec db psql -U pawprint -c "ALTER USER pawprint PASSWORD '$NEW';"
   sed -i "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$NEW/" .env
   docker compose up -d
   ```

**Expect:** Nothing in git, nothing in the image. Step 4 *does* show the password. After step 5 the app still works.

**Learn:**
- Anyone who can run Docker on the server can read its secrets. That's why access to that group matters.
- `POSTGRES_PASSWORD` is only used the *first* time the database starts. After that, the password lives inside the database, which is why step 5 needs `ALTER USER`.
- Secrets leak through image layers (from `COPY . .` without `.dockerignore`), through logs (never print `DATABASE_URL`), and through git history. If one leaks, change it. Deleting it isn't enough.

**Write down:** where the secret lives, who can read it, and how to change it.

## 6.2 Manual deploy

**Why:** Do it by hand once so you understand what the automation in Phase 7 does for you.

**Do:**

1. Create a script so each deploy is identical.

   **File: `deploy.sh`**
   ```bash
   #!/usr/bin/env bash
   # Usage: ./deploy.sh <commit tag>
   set -euo pipefail
   cd "$(dirname "$0")"

   TAG="${1:?Usage: ./deploy.sh <tag>}"
   echo "Was:  $(grep '^TAG=' .env)"

   TAG="$TAG" docker compose pull api web
   sed -i "s/^TAG=.*/TAG=$TAG/" .env
   docker compose up -d --wait --wait-timeout 60 api web
   docker compose exec -T web wget -qO- http://api:3000/api/health
   echo
   echo "Now:  TAG=$TAG"
   ```
   If this file is saved with Windows line endings, Linux can't run it. Prevent that with:

   **File: `.gitattributes`**
   ```text
   *.sh text eol=lf
   ```
   In VS Code, also check that the bottom-right corner says **LF**, not CRLF.
2. Copy it to the server:
   ```powershell
   scp deploy.sh deploy@SERVER_IP:/opt/pawprint/
   ssh deploy@SERVER_IP "chmod +x /opt/pawprint/deploy.sh"
   ```
3. Change something visible, such as the heading in `App.jsx`. Commit it, then build and push both images with the 1.6 commands.
4. On the server:
   ```bash
   cd /opt/pawprint
   ./deploy.sh PASTE_TAG
   ```

**Expect:** It prints the old tag, the health result and the new tag. Refresh the site and your change is live.

**Learn:** Pulling a ready image means the server needs only Docker, and it runs *exactly* what you tested. Building on the server would need your source code there, use its small CPU, and might not produce the same result. `pull` comes first in the script, so a failed download changes nothing.

**Write down:** the complete steps from edit to live. This is your runbook.

## 6.3 Database changes

**Why:** Code can be replaced. Data can't. Schema changes are the riskiest part of most releases.

Right now `schema.sql` only creates a table *if it doesn't exist*, so editing it does nothing to an existing database. You need **migrations**: small numbered files, each applied once.

**Do:**

1. Make a folder and move the current schema into it:
   ```powershell
   mkdir server/db/migrations
   git mv server/db/schema.sql server/db/migrations/001_create_notes.sql
   ```
2. **File: `server/db/migrations/002_add_pinned.sql`**
   ```sql
   ALTER TABLE notes ADD COLUMN pinned BOOLEAN NOT NULL DEFAULT false;
   ```
3. **File: `server/db/migrate.js`**
   ```js
   import { readdir, readFile } from 'node:fs/promises';

   const DIR = new URL('./migrations/', import.meta.url);

   // Applies each .sql file in db/migrations once, in filename order.
   export async function migrate(pool) {
     const client = await pool.connect();
     try {
       // Only one API instance may migrate at a time.
       await client.query('SELECT pg_advisory_lock(727001)');
       await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
         name TEXT PRIMARY KEY,
         applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
       )`);
       const { rows } = await client.query('SELECT name FROM schema_migrations');
       const done = new Set(rows.map((r) => r.name));
       const files = (await readdir(DIR)).filter((f) => f.endsWith('.sql')).sort();
       for (const name of files) {
         if (done.has(name)) continue;
         const sql = await readFile(new URL(name, DIR), 'utf8');
         try {
           await client.query('BEGIN');
           await client.query(sql);
           await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name]);
           await client.query('COMMIT');
         } catch (err) {
           await client.query('ROLLBACK');
           throw err;
         }
         console.log(`Applied migration ${name}`);
       }
     } finally {
       await client.query('SELECT pg_advisory_unlock(727001)').catch(() => {});
       client.release();
     }
   }
   ```
4. In `server/index.js`, replace the line `import { readFile } from 'node:fs/promises';` with:
   ```js
   import { migrate } from './db/migrate.js';
   ```
   and near the bottom, replace the `const schema = ...` and `await pool.query(schema);` lines with:
   ```js
   await migrate(pool);
   ```
5. Test locally, with a note already saved:
   ```powershell
   docker compose up -d --build
   docker compose logs api
   docker compose exec db psql -U pawprint -c "SELECT id, body, pinned FROM notes;"
   ```
6. On the server, back up first:
   ```bash
   cd /opt/pawprint
   docker compose exec -T db pg_dump -U pawprint -Fc pawprint > before-pinned.dump
   ```
   Then commit, build, push and deploy as in 6.2.

**Expect:** Two `Applied migration` lines the first time and none after a restart. Old notes are there with `pinned` set to `f` (false).

**Learn:**
- **New code on the old schema** fails, because the column is missing. Here migrations run before the API starts listening, so that can't happen.
- **Old code on the new schema** works, because we only *added* a column with a default.
- So the safe pattern is **expand, then contract**: add the new thing, release code that uses it, and remove the old thing in a later release. Never edit a migration that's already been applied. Write a new one.

**Write down:** "expand, then contract" with your own example.

## 6.4 Rollback

**Why:** Something will go wrong eventually. Going back should take seconds and no thought.

**Do:**

1. Note the current good tag:
   ```bash
   grep ^TAG= /opt/pawprint/.env
   ```
2. On your PC, break the API on purpose. Add this as the first line after the imports in `server/index.js`:
   ```js
   throw new Error('Broken on purpose');
   ```
   Commit, build, push, and deploy that tag.
3. See the failure, then roll back and time it:
   ```bash
   docker compose logs api --tail 10
   time ./deploy.sh PASTE_GOOD_TAG
   ```
4. Undo the bad change in git, without rewriting history:
   ```powershell
   git revert HEAD
   ```

**Expect:** The bad deploy stops with an error because the API never becomes healthy, and the site's notes stop working. The rollback should take well under a minute, because the old image is already on the server.

**Learn:** Rolling back is simply deploying an older tag. That's what commit tags bought you in 1.6. **It doesn't undo database changes.** It works after 6.3 only because that migration was additive. If a release had *deleted* a column, the old code would fail and you'd need a backup.

**Write down:** your rollback command and your time.

## 6.5 Zero downtime (stretch)

**Why:** At the moment, replacing the API container drops a few requests. For a notes app that's fine. For a payment system it isn't.

**Do:**

1. Teach the API to leave politely. At the bottom of `server/index.js`, change `app.listen(` to `const server = app.listen(` and add at the very end:
   ```js
   // Graceful shutdown: refuse new connections, finish the current ones, and stay
   // alive a few seconds so nginx can move its traffic to another instance.
   process.on('SIGTERM', () => {
     console.log('SIGTERM received, draining');
     server.close();
     setTimeout(async () => {
       await pool.end();
       process.exit(0);
     }, 6000);
   });
   ```
2. **File: `rolling.sh`**
   ```bash
   #!/usr/bin/env bash
   # Replaces the API without downtime. Usage: ./rolling.sh <commit tag>
   set -euo pipefail
   cd "$(dirname "$0")"

   export TAG="${1:?Usage: ./rolling.sh <tag>}"
   OLD=$(docker compose ps -q api)
   if [ "$(echo "$OLD" | wc -w)" -ne 1 ]; then
     echo "Expected exactly one running API container"; exit 1
   fi

   [ "${SKIP_PULL:-}" = 1 ] || docker compose pull api
   docker compose up -d --no-deps --no-recreate --scale api=2 api
   NEW=$(docker compose ps -q api | grep -v "$OLD")

   for _ in $(seq 60); do
     STATUS=$(docker inspect -f '{{.State.Health.Status}}' "$NEW")
     [ "$STATUS" = healthy ] && break
     sleep 1
   done
   if [ "$STATUS" != healthy ]; then
     echo "New API is not healthy. Keeping the old one."
     docker rm -f "$NEW"
     exit 1
   fi

   sleep 4   # let nginx discover the new container
   docker stop -t 30 "$OLD"
   docker rm "$OLD"
   sed -i "s/^TAG=.*/TAG=$TAG/" .env
   echo "API now running $TAG"
   ```
3. Deploy the graceful-shutdown change normally with `deploy.sh`, because the *old* container must already have it. Copy `rolling.sh` over and run `chmod +x rolling.sh`.
4. Prepare another release (any small API change, built and pushed). In one server terminal, send constant requests:
   ```bash
   while true; do curl -s -o /dev/null -m 10 -w '%{http_code}\n' https://notes.example.com/api/notes; done | tee codes.txt
   ```
5. In a second terminal, run `./rolling.sh PASTE_TAG`. When it finishes, press Ctrl+C in the first and count:
   ```bash
   sort codes.txt | uniq -c
   ```

**Expect:** Only `200`. When this guide was tested, three rolling deploys in a row served 1,308 requests with no failures. An ordinary container replacement failed 2 requests out of 274.

**Learn:** Zero downtime needs overlap: start the new one, check it's healthy, move traffic, then drain the old one. Both versions run together for a moment, so the database must suit both, which is "expand, then contract" again.

**The limit:** this covers the API only. Replacing `web` still leaves a gap of about a second, because only one container can own ports 80 and 443. Fixing that needs a load balancer in front. After a rolling release, `docker compose up -d` will also update `web` to the same tag, so make sure both images exist for it.

**Write down:** your counts from an ordinary deploy and from a rolling one.

---

# Phase 7: CI/CD

## 7.1 Build in CI

**Why:** CI (continuous integration) builds every change on a clean machine, so problems show up before they reach anyone.

**Do:**

1. **File: `.github/workflows/ci.yml`**
   ```yaml
   name: CI
   on: push

   permissions:
     contents: read

   jobs:
     build:
       runs-on: ubuntu-latest
       strategy:
         matrix:
           include:
             - { name: api, context: server }
             - { name: web, context: client }
       steps:
         - uses: actions/checkout@v7
         - uses: docker/setup-buildx-action@v4
         - uses: docker/build-push-action@v7
           with:
             context: ${{ matrix.context }}
             push: false
             cache-from: type=gha,scope=${{ matrix.name }}
             cache-to: type=gha,mode=max,scope=${{ matrix.name }}
   ```
2. Commit, push, and open the **Actions** tab on GitHub.
3. On a branch, break something, for example delete a closing `}` in `App.jsx`. Push it, watch it fail, then fix it.
4. Click **Re-run all jobs** on a successful run and compare the times.

**Expect:** Two jobs, `api` and `web`. The broken build gets a red X with the error in its log. The re-run is quicker.

**Learn:** CI starts from an empty machine every time: no packages, no cache, no `.env`. If it builds there, it builds anywhere. The cache lines save Docker's layers between runs. The build catches syntax errors in the front end, but the API has no build step, so a broken `index.js` would still pass. Automated tests are what would catch that.

**Write down:** the first and second build times.

## 7.2 Publish

**Why:** Stop building and pushing images by hand.

**Do:**

1. Packages you pushed by hand don't belong to the repository yet. For **each** package on GitHub: Package settings → Manage Actions access → add the `Pawprint` repository with the **Write** role.
2. Replace the workflow:

   **File: `.github/workflows/ci.yml`**
   ```yaml
   name: CI
   on: push

   permissions:
     contents: read

   jobs:
     build:
       runs-on: ubuntu-latest
       permissions:
         contents: read
         packages: write
       strategy:
         matrix:
           include:
             - { name: api, context: server }
             - { name: web, context: client }
       steps:
         - uses: actions/checkout@v7
         - uses: docker/setup-buildx-action@v4
         - uses: docker/login-action@v4
           with:
             registry: ghcr.io
             username: ${{ github.actor }}
             password: ${{ secrets.GITHUB_TOKEN }}
         - uses: docker/build-push-action@v7
           with:
             context: ${{ matrix.context }}
             push: ${{ github.ref == 'refs/heads/main' }}
             tags: ghcr.io/mayurmdeshpande/pawprint-${{ matrix.name }}:${{ github.sha }}
             cache-from: type=gha,scope=${{ matrix.name }}
             cache-to: type=gha,mode=max,scope=${{ matrix.name }}
   ```
3. Push to `main`, then check your Packages.

**Expect:** Both packages gain a tag equal to the commit. Pushes to other branches build but don't publish.

**Learn:** `GITHUB_TOKEN` is created for each run and expires afterwards, so there's no long-lived password to leak. The least it needs is `contents: read` and `packages: write`. You can now delete the `write:packages` token you made in 1.6.

**Write down:** why a temporary token is safer than your own.

## 7.3 Deploy

**Why:** The last manual step goes away. Merging to `main` *is* the release.

**Do:**

1. Create a separate key just for CI, with no passphrase:
   ```powershell
   ssh-keygen -t ed25519 -f $env:USERPROFILE\.ssh\pawprint_ci -C "github-actions"
   Get-Content $env:USERPROFILE\.ssh\pawprint_ci.pub
   ```
2. On the server, add that public key, but only allow it to run the deploy script. Replace `PASTE_PUBLIC_KEY`:
   ```bash
   echo 'restrict,command="/opt/pawprint/ci-deploy.sh" PASTE_PUBLIC_KEY' >> ~/.ssh/authorized_keys
   ```
3. **File: `ci-deploy.sh`**
   ```bash
   #!/usr/bin/env bash
   # Runs when CI connects. Accepts only a full commit hash.
   set -euo pipefail
   TAG="${SSH_ORIGINAL_COMMAND:-}"
   if [[ ! "$TAG" =~ ^[0-9a-f]{40}$ ]]; then
     echo "Expected a 40-character commit hash"; exit 1
   fi
   exec "$(dirname "$0")/deploy.sh" "$TAG"
   ```
   Copy it to `/opt/pawprint/` and run `chmod +x ci-deploy.sh` there.
4. Get the server's host key, so CI can be sure it's talking to your server:
   ```powershell
   ssh-keyscan -t ed25519 SERVER_IP
   ```
   Check that it matches the line for your server in `$env:USERPROFILE\.ssh\known_hosts`.
5. On GitHub, go to the repository's Settings → Secrets and variables → Actions, and add:

   | Name | Value |
   |---|---|
   | `DEPLOY_HOST` | `SERVER_IP` |
   | `DEPLOY_KEY` | The whole **private** file `pawprint_ci` (no `.pub`) |
   | `DEPLOY_KNOWN_HOSTS` | The line from step 4 |
6. Add this job to the end of `ci.yml`, lined up with `build:`:
   ```yaml
     deploy:
       needs: build
       if: github.ref == 'refs/heads/main'
       runs-on: ubuntu-latest
       concurrency: production
       steps:
         - name: Deploy over SSH
           env:
             HOST: ${{ secrets.DEPLOY_HOST }}
             KEY: ${{ secrets.DEPLOY_KEY }}
             KNOWN_HOSTS: ${{ secrets.DEPLOY_KNOWN_HOSTS }}
           run: |
             mkdir -p ~/.ssh && chmod 700 ~/.ssh
             printf '%s\n' "$KNOWN_HOSTS" > ~/.ssh/known_hosts
             printf '%s\n' "$KEY" > ~/.ssh/id_ed25519
             chmod 600 ~/.ssh/id_ed25519
             ssh "deploy@$HOST" "$GITHUB_SHA"
   ```
7. Change some visible text, push to `main`, and don't touch anything else.

**Expect:** Build turns green, then deploy, and your change is live a few minutes later.

**Learn:**
- **Push-based** (this one): CI connects to the server. Simple, but CI holds a key and port 22 must be open to GitHub's many addresses. The `command=` restriction limits the damage: that key can only deploy a commit, not open a shell.
- **Pull-based:** the server checks for new versions itself. No incoming access is needed, but it's more to set up and harder to see what's happening.
- CI deploys only the images. If you change `compose.yaml` or `nginx.prod.conf`, you still copy those over yourself.

**Write down:** what an attacker could do with the CI key, and what they couldn't.

---

# Phase 8: Operations

## 8.1 Backups

**Why:** A backup you've never restored is only a hope.

**Do:**

1. **File: `backup.sh`**
   ```bash
   #!/usr/bin/env bash
   # Saves a database backup and deletes those older than 14 days.
   set -euo pipefail
   cd "$(dirname "$0")"
   umask 077
   mkdir -p backups
   FILE="backups/pawprint-$(date -u +%Y%m%dT%H%M%SZ).dump"
   docker compose exec -T db pg_dump -U pawprint -Fc pawprint > "$FILE.partial"
   mv "$FILE.partial" "$FILE"
   find backups -name 'pawprint-*.dump' -mtime +14 -delete
   echo "Saved $FILE ($(du -h "$FILE" | cut -f1))"
   ```
   Copy it to the server, `chmod +x backup.sh`, and run it once.
2. Schedule it daily with `crontab -e`:
   ```text
   30 2 * * * /opt/pawprint/backup.sh >> /opt/pawprint/backups/backup.log 2>&1
   ```
3. Copy the backups **off the server**. From your PC:
   ```powershell
   mkdir $env:USERPROFILE\pawprint-backups
   scp "deploy@SERVER_IP:/opt/pawprint/backups/*.dump" $env:USERPROFILE\pawprint-backups\
   ```
   This is manual. Once you're comfortable, automate it to an object storage service.
4. **Restore it**, locally, into an empty database. Step one **deletes your local notes**, so do this on your PC and never on the server. Replace `FILE.dump`:
   ```powershell
   docker compose down -v
   docker compose up -d --wait db
   docker compose cp $env:USERPROFILE\pawprint-backups\FILE.dump db:/tmp/restore.dump
   docker compose exec db pg_restore -U pawprint -d pawprint --no-owner /tmp/restore.dump
   docker compose up -d
   ```
5. Open http://localhost.

**Expect:** Your live notes, running on your PC.

**Learn:**
- `pg_dump` gives a consistent snapshot even while people are using the app. Copying the database's files while it's running doesn't.
- Restore *before* starting the API. Otherwise the API creates empty tables first and the restore clashes with them.
- With a daily backup, you can lose up to a day of notes. Decide whether that's acceptable, then choose how often.
- Never create a backup with `>` in Windows PowerShell 5.1. It alters binary files.

**Write down:** the restore steps, and how long they took you.

## 8.2 Logs

**Why:** When something fails, you want to look it up, not guess.

**Do:**

1. See the logs:
   ```bash
   docker compose logs web --tail 20
   docker compose logs api --tail 20
   docker inspect -f '{{.HostConfig.LogConfig.Type}}' $(docker compose ps -q api)
   ```
2. By default they grow forever. Limit them for every container. If `/etc/docker/daemon.json` already exists, edit it instead of replacing it:
   ```bash
   sudo tee /etc/docker/daemon.json <<'EOF'
   { "log-driver": "local", "log-opts": { "max-size": "10m", "max-file": "3" } }
   EOF
   sudo systemctl restart docker
   cd /opt/pawprint && docker compose up -d --force-recreate
   ```
   This restarts the app, and recreating containers discards their old logs.
3. Cause an error and trace it. Text isn't a valid note ID, so this gives a `500`:
   ```bash
   curl -i -X PATCH -H 'Content-Type: application/json' -d '{"body":"x"}' https://notes.example.com/api/notes/abc
   ```
4. Copy the `x-request-id` from the response and search for it:
   ```bash
   docker compose logs web api | grep PASTE_ID
   ```

**Expect:** Two lines, one from nginx and one from the API, with the same ID. The API's detailed error is just above its line in the full log.

**Learn:** Containers write to standard output and Docker stores it. nginx creates an ID for each request, sends it to the API and returns it to the visitor, so one ID links everything. (Strictly, a bad ID should be a `400`, not a `500`. A good small fix to try yourself.)

**Write down:** your command for tracing a request.

## 8.3 Monitoring

**Why:** You should find out it's down before anyone tells you.

**Do:**

1. Sign up for an outside monitoring service. UptimeRobot and Better Stack are two common ones. Check what their free plans currently include.
2. Add an HTTPS check on `https://notes.example.com/api/health`, alerting you by email or phone if it isn't `200`.
3. Turn on its certificate-expiry alert, or add one from another service.
4. Test it:
   ```bash
   cd /opt/pawprint
   docker compose stop api
   ```
   Wait for the alert, then:
   ```bash
   docker compose start api
   ```

**Expect:** An alert within a few minutes, and another when it recovers.

**Learn:** The health address checks nginx, the API *and* the database at once. The home page alone would still load with the database dead. A check running on the server can't tell you the server is off, or that DNS, the firewall or the certificate is broken. Check from where your users are.

**Write down:** how long the alert took.

## 8.4 Updates

**Why:** Most attacks use problems that already have a fix. You just need to install it.

**Do:**

1. **The server.** Turn on automatic security updates and do a full round:
   ```bash
   sudo apt install -y unattended-upgrades
   sudo dpkg-reconfigure -plow unattended-upgrades
   sudo apt update && sudo apt upgrade -y
   ls /var/run/reboot-required
   ```
   If that last file exists, run `sudo reboot` and check the app comes back by itself.
2. **Packages.** In both `server` and `client` on your PC:
   ```powershell
   npm outdated
   npm audit
   npm update
   ```
3. **Base images.** Get fresh ones and rebuild:
   ```powershell
   docker compose build --pull
   docker compose up -d
   ```
4. Have GitHub open update requests for you:

   **File: `.github/dependabot.yml`**
   ```yaml
   version: 2
   updates:
     - package-ecosystem: npm
       directories: ["/server", "/client"]
       schedule: { interval: weekly }
     - package-ecosystem: docker
       directories: ["/server", "/client"]
       schedule: { interval: weekly }
     - package-ecosystem: github-actions
       directory: "/"
       schedule: { interval: weekly }
   ```
5. Test locally, then push to deploy. On the server, take a backup and update Postgres too:
   ```bash
   ./backup.sh
   docker compose pull db
   docker compose up -d
   ```

**Expect:** The app works after each step. Do them one at a time, so you know which one caused any problem.

**Learn:** There are three layers to patch: the server, the images and your packages. Rebuilding an image without `--pull` can reuse an old base. Small updates inside `postgres:17` are easy. Going from 17 to 18 is **not**: the data format changes, so you need a dump and restore.

**Write down:** your update routine, and how often you'll do it.

---

# Phase 9: Multi-host networking (stretch)

Optional, and each extra server costs money. These steps are less detailed on purpose: by now you know the tools. Take a backup first.

## 9.1 Separate the database

**Why:** The database and the app have different needs. Splitting them lets you grow, replace or protect each separately.

**Do:**

1. Create a second server and repeat 4.2 and 4.3 on it. In the provider's website, create a private network and attach both. Suppose the app gets `10.0.0.2` and the database `10.0.0.3`.
2. Give the database server a firewall that allows only SSH.
3. On the database server, in `/opt/pawprint-db`, create a `compose.yaml` with just the `db` service and its volume from your existing file, plus:
   ```yaml
       ports:
         - "10.0.0.3:5432:5432"
   ```
   Add a `.env` with the same `POSTGRES_PASSWORD`, then start it.
4. Move the data. Stop the API so nothing new is written, run `./backup.sh`, copy the dump to the new server, and restore it as in 8.1.
5. In the app server's `compose.yaml`, change the API's `DATABASE_URL` host from `db` to `10.0.0.3`. Remove the API's `depends_on` and the `db` service, but leave the old volume alone. Then run `docker compose up -d --remove-orphans`.
6. Test:
   ```bash
   nc -zv 10.0.0.3 5432
   ```
   and from your PC, with the database server's **public** address:
   ```powershell
   Test-NetConnection DB_PUBLIC_IP -Port 5432
   ```

**Expect:** The first connects, the second doesn't. Your notes are intact.

**Learn:** A private network connects only your own servers. It isn't necessarily encrypted, so for sensitive data turn on TLS in Postgres too. Ideally the database has no public IP, but then it also can't download updates without extra setup, so a strict firewall is a reasonable middle ground. Your backup script must now run on the database server.

**Write down:** the new network diagram. Delete the old volume only after you've verified a backup.

## 9.2 Two API instances

**Why:** With one API server, one failure takes the site down.

**Do:**

1. Create another server on the private network, say `10.0.0.4`, running only the `api` service.
2. On **both** API servers, publish the API on the private address only, for example:
   ```yaml
       ports:
         - "10.0.0.4:3000:3000"
   ```
   (`10.0.0.2:3000:3000` on the first.)
3. In `nginx.prod.conf`, replace the `upstream` block:
   ```nginx
   upstream api {
       zone api 64k;
       server 10.0.0.2:3000 max_fails=1 fail_timeout=10s;
       server 10.0.0.4:3000 max_fails=1 fail_timeout=10s;
   }
   ```
   Copy it over and reload nginx as in 5.3.
4. Run the request loop from 6.5 and stop one API, then start it and stop the other.

**Expect:** No failed page loads. Both servers show requests in their logs.

**Learn:**
- nginx takes turns between them. If one can't be reached, it tries the other and avoids the bad one for 10 seconds.
- **If one dies in the middle of a request:** nginx retries reads (`GET`) on the other. It doesn't retry a `POST` that was already sent, because that could save the same note twice.
- **Nothing important may live only on an API server:** no uploaded files, no sessions in memory. Pawprint keeps everything in Postgres, so it's ready for this.
- `rolling.sh` no longer fits this setup, since a published port can't be used by two containers. Update one server at a time instead.
- nginx and the database are still single points of failure.

**Write down:** what's still a single point of failure.

## 9.3 IPv6 (stretch)

**Why:** Some networks are IPv6 first, and IPv4 addresses are scarce.

**Do:**

1. Find the server's IPv6 address with `ip -6 addr show scope global`.
2. In the provider's firewall, make sure 22, 80 and 443 also allow IPv6 sources (`::/0`).
3. Add an **AAAA** record for `notes` with that address.
4. Test on the server, then from an IPv6 network. Many mobile networks have it, and https://test-ipv6.com tells you.
   ```bash
   curl -6 -I https://notes.example.com
   ```
5. Scan again: `nmap -6 -Pn IPV6_ADDRESS`.

**Expect:** The site loads over IPv6, and the scan shows only the intended ports. IPv6 visitors may appear in your logs with a Docker address. To see the real one, turn on IPv6 for the Compose network (`enable_ipv6: true`) and add `listen [::]:80;` and `listen [::]:443 ssl;` to nginx.

**Learn:** IPv6 is a second, separate way in. A firewall rule for IPv4 may not cover it, so test both.

**Write down:** your results for both protocols.

---

# Final exam: rebuild from nothing

**Why:** This tells you whether you understand the system or only followed steps.

**Before you start:** take a fresh backup, copy it to your PC, and **prove it restores** (8.1). Deleting the server can't be undone.

**Rules:** use only `notes.md`, your repository and your registry. If you have to open this guide, that's a gap in your notes, so fix the notes.

1. Start a timer. Delete the server.
2. Create a new one, secure SSH, set the firewall, install Docker. (4.1 to 4.3)
3. Copy the files over, create `.env`, log in to the registry. (4.4)
4. Start only the database, restore the backup, then start the rest. (8.1)
5. Point DNS to the new IP. (5.1)
6. Get a certificate and switch to HTTPS. (5.2)
7. Put back the renewal and backup schedules, and update `DEPLOY_HOST` and `DEPLOY_KNOWN_HOSTS`. (5.2, 7.3, 8.1)
8. Stop the timer when your old notes load over HTTPS.

SSH may warn that the host key changed if you reuse an address or name. This time you know why. Remove the old one with `ssh-keygen -R SERVER_IP`.

Do it again another day and try to halve your time.

---

## When you're stuck

Go through the arrows in order and stop at the first one that fails:

| Check | Command | If it fails |
|---|---|---|
| Does the name resolve? | `nslookup notes.example.com` | DNS (5.1) |
| Can I reach the port? | `Test-NetConnection notes.example.com -Port 443` | Firewall, or `web` is down (4.3) |
| Is HTTPS valid? | `curl.exe -v https://notes.example.com` | Certificate (5.2) |
| Are the containers healthy? | `docker compose ps -a` | `docker compose logs <name>` |
| Can nginx reach the API? | `docker compose exec web wget -qO- http://api:3000/api/health` | Bind address or crash (2.3) |
| Can the API reach the database? | the same command says `"db":"ok"` | Password or `db` container (0.1) |

## Template for your notes

```markdown
## <task number and name>
**What I did:** (commands that worked)
**What I expected / what happened:**
**What broke, and the fix:**
**In my own words, why this matters:**
**I still don't understand:**
```
