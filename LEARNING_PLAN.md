# Learning plan: builds, networking and deployment

For an experienced developer. App code, Git and the command line are assumed.
The focus is everything between "it works on my machine" and "it's live, secure
and recoverable".

This plan says **what** to achieve and **how to know you've done it**. It never says how.

- **Goal:** what you're trying to get working.
- **Figure out:** questions to research. Answer them in your own words before moving on.
- **Done when:** a check you can do yourself.

Keep a `NOTES.md` as you go: commands run, errors hit, what fixed them. By the end
it's your runbook. If something works and you can't explain why, you're not done.

---

## Phase 0: Baseline

### 0.1 Run it and break it
- **Goal:** the stack running locally (Postgres in a container, API, Vite), then deliberately broken.
- **Figure out:** What does each layer report when the database is down, the password is wrong, or the API is stopped? Where would you look first for each?
- **Done when:** notes survive a full restart, and `NOTES.md` has the failure signature of each layer.

---

## Phase 1: Builds and artifacts

### 1.1 What a build produces
- **Goal:** understand the frontend build output and what the backend needs instead.
- **Figure out:** Why are the output filenames hashed? What does that let a web server do? What does the lock file guarantee, and what does it not?
- **Done when:** you can explain every file in the build output and list exactly what a clean machine needs to run the API.

### 1.2 Build-time vs runtime configuration
- **Goal:** know when each setting is decided.
- **Figure out:** If the frontend needed an environment variable, when would its value be fixed? Why does that matter for "build once, deploy to many environments"? Which of Pawprint's settings are build-time and which are runtime?
- **Done when:** you can say, for each setting, at which stage it can still be changed without rebuilding.

### 1.3 A production API image
- **Goal:** a Dockerfile for the server.
- **Figure out:** Which base image and why? What does the build context include, and how do you control it? How does instruction order affect cache hits?
- **Done when:** a code-only change rebuilds in seconds, and the image contains no local `node_modules` and no `.env`.

### 1.4 Smaller, safer images
- **Goal:** harden the image.
- **Figure out:** What makes it large? Does it run as root? Does it ship dev dependencies or build tools? What is a multi-stage build for?
- **Done when:** you've measured size before and after, the process isn't root, and you can justify every layer.

### 1.5 A frontend image
- **Goal:** one image that builds the React app and serves it.
- **Figure out:** Build on the host or inside the image? What are the trade-offs for reproducibility and CI?
- **Done when:** a clean clone with no local `node_modules` produces a working image.

### 1.6 Versioning and registries
- **Goal:** images stored in a registry with meaningful tags.
- **Figure out:** Why is `latest` a poor deployment tag? What should a tag tie back to? What's the difference between a tag and a digest?
- **Done when:** both images are in a registry (e.g. GitHub's), each traceable to the exact commit it came from.

---

## Phase 2: Container networking

### 2.1 Containers talking to each other
- **Goal:** database, API and web server in one Compose file.
- **Figure out:** How does name resolution work between containers? What does `localhost` mean inside a container? What's the difference between a container listening on a port, exposing it and publishing it?
- **Done when:** the app works at http://localhost and only the web server is reachable from your host.

### 2.2 Look at the network
- **Goal:** inspect what you built instead of trusting it.
- **Figure out:** What networks exist, what IPs did containers get, and what DNS server do they use? Can you reach the database from your host? Should you be able to?
- **Done when:** you can draw the network with real IPs and ports, and you've proven the database is unreachable from outside the stack.

### 2.3 Bind addresses
- **Goal:** understand which interfaces a process accepts connections on.
- **Figure out:** What's the difference between listening on 127.0.0.1 and 0.0.0.0, inside a container and on a host? What breaks in each case?
- **Done when:** you've reproduced both "connection refused" and "reachable by too much", and know which setting causes each.

### 2.4 Startup order and resilience
- **Goal:** the stack comes up reliably.
- **Figure out:** Is "started" the same as "ready"? What should happen when a container crashes or the host reboots?
- **Done when:** ten consecutive cold starts work with no manual intervention.

### 2.5 State
- **Goal:** prove data survives everything except deliberate deletion.
- **Figure out:** Where does the database's data live on disk? Which commands destroy it?
- **Done when:** you can rebuild and recreate every container with notes intact, and name the one action that would lose them.

---

## Phase 3: Reverse proxy

### 3.1 Route traffic
- **Goal:** nginx serves the static frontend and proxies `/api` to the API.
- **Figure out:** How does nginx match locations? What happens to the request path when it's proxied? What happens on refresh at a deep URL in an SPA?
- **Done when:** the app works with the Vite dev server stopped.

### 3.2 What the backend sees
- **Goal:** understand the proxied request from the API's side.
- **Figure out:** What client IP, host and protocol does Express see behind the proxy? How would the API know the original request was HTTPS? What's the risk of blindly trusting those headers?
- **Done when:** the API logs the real client IP, and you can explain why that's safe in your setup.

### 3.3 Caching and compression
- **Goal:** serve static assets efficiently.
- **Figure out:** Which files can be cached forever and which must never be? How do hashed filenames make that possible? What should be compressed?
- **Done when:** browser dev tools show the caching and compression you intended on every response type.

### 3.4 Timeouts and limits
- **Goal:** know the proxy's defaults before they bite.
- **Figure out:** What happens if the API is slow, the request body is large, or the API is down? What does the user see in each case?
- **Done when:** you've triggered each case and chosen deliberate values.

---

## Phase 4: The host and the internet

### 4.1 A server
- **Goal:** a small Linux VPS.
- **Figure out:** What does the provider bill for? How do you cap the risk of a surprise bill? What network does the provider put in front of you, if any?
- **Done when:** you have an IP and know how to delete the server.

### 4.2 SSH
- **Goal:** key-only access as a non-root user.
- **Figure out:** What happens during an SSH connection? What is the host key, and why did your machine ask to trust GitHub's? Which SSH settings matter for security?
- **Done when:** root and password logins are refused, and you've confirmed it by trying.

### 4.3 Firewall, and what Docker does to it
- **Goal:** only intended ports reachable from the internet.
- **Figure out:** How does the host firewall work? Does it actually protect ports published by containers? Test it rather than assuming.
- **Done when:** a port scan from outside shows only what you intend, even with a container deliberately publishing something extra.

### 4.4 Observe traffic
- **Goal:** see packets, not just results.
- **Figure out:** How can you capture and read traffic on the server? What does a TCP handshake look like? What does plain HTTP look like on the wire compared to HTTPS?
- **Done when:** you've captured one request to your app and can point out the handshake, the request and the response.

---

## Phase 5: DNS and TLS

### 5.1 DNS
- **Goal:** the app reachable by hostname.
- **Figure out:** What record types exist, and which do you need? What is TTL? How does a resolver walk from the root to your record? Why might two machines see different answers?
- **Done when:** you can trace resolution of your hostname step by step from the root, and it loads from a phone on mobile data.

### 5.2 Certificates
- **Goal:** valid HTTPS.
- **Figure out:** What does a certificate prove, and to whom? What is a chain of trust? Which ACME challenge types exist, and what does each require from your setup? What happens at expiry?
- **Done when:** HTTPS loads with no warnings, HTTP redirects, and you know exactly how and when renewal happens.

### 5.3 TLS in depth
- **Goal:** understand and tune your TLS setup.
- **Figure out:** What happens in a TLS handshake? Which protocol versions and ciphers do you allow? What is HSTS, and what's the danger of turning it on carelessly?
- **Done when:** an external TLS checker gives a top grade and you can explain each finding.

---

## Phase 6: Deployment

### 6.1 Secrets
- **Goal:** production configuration on the server, never in git.
- **Figure out:** Where should secrets live, who can read them, and how do they reach containers? Can they leak through image layers or logs?
- **Done when:** a strong database password is in use and appears nowhere in the repo, its history, or any image.

### 6.2 Manual deploy
- **Goal:** ship a change by hand.
- **Figure out:** Build on the server or pull a built image from the registry? What does each choice mean for speed, reproducibility and what the server needs installed?
- **Done when:** a visible UI change is live, and the exact steps are in `NOTES.md`.

### 6.3 Database changes
- **Goal:** change the schema without losing data.
- **Figure out:** How should schema changes be versioned and applied? What happens if the new code runs against the old schema, or the other way round?
- **Done when:** you've added a column in production with existing notes intact.

### 6.4 Rollback
- **Goal:** recover from a bad deploy fast.
- **Figure out:** How does image versioning make rollback possible? What about a release that changed the schema?
- **Done when:** you've deployed a broken version, rolled back, and timed it.

### 6.5 Zero downtime (stretch)
- **Goal:** deploy without dropping requests.
- **Figure out:** What happens to in-flight requests during a deploy today? What would need to change to avoid that?
- **Done when:** a load-testing loop running during a deploy shows no failed requests.

---

## Phase 7: CI/CD

### 7.1 Build in CI
- **Goal:** every push builds both images.
- **Figure out:** Where does CI run, and what does it start with? How do you cache dependencies and layers between runs?
- **Done when:** a broken build shows a red X, and a no-change rebuild is noticeably faster than the first.

### 7.2 Publish
- **Goal:** CI pushes versioned images to the registry.
- **Figure out:** How does CI authenticate to the registry? What's the least permission it needs?
- **Done when:** every commit on `main` produces images tagged to that commit.

### 7.3 Deploy
- **Goal:** a push to `main` updates production.
- **Figure out:** Push-based (CI reaches the server) or pull-based (server checks for new versions)? How does each handle credentials and network access?
- **Done when:** a pushed UI change goes live untouched, and no secret is in the repo.

---

## Phase 8: Operations

### 8.1 Backups
- **Goal:** losing the server doesn't lose the notes.
- **Figure out:** How do you take a consistent Postgres backup? Where should it live? How often, and how long is it kept?
- **Done when:** you've restored a backup into a fresh database and seen the notes in the app.

### 8.2 Logs
- **Goal:** find failures without guessing.
- **Figure out:** Where does each container's output go? Do logs grow forever? How do you correlate a proxy log line with an API log line?
- **Done when:** you can find every log line for one specific failed request.

### 8.3 Monitoring
- **Goal:** know it's down before anyone tells you.
- **Figure out:** What should you check, and from where? Why does checking from the server itself miss some failures?
- **Done when:** stopping the API sends you an alert.

### 8.4 Updates
- **Goal:** keep the OS, base images and dependencies patched.
- **Figure out:** What needs updating, how do you find out, and how do you update safely?
- **Done when:** you've done one full update cycle and redeployed.

---

## Phase 9: Multi-host networking (stretch)

### 9.1 Separate the database
- **Goal:** Postgres on its own server.
- **Figure out:** How should the two servers talk? What's a private network, and does your provider offer one? Should the database have a public IP at all?
- **Done when:** the API reaches the database privately, and the database is unreachable from the internet.

### 9.2 Two API instances
- **Goal:** load balance across two API servers.
- **Figure out:** How does the proxy choose a backend? What happens when one dies mid-request? What state, if any, must not live on an API server?
- **Done when:** you can stop either API server with no user-visible failure.

### 9.3 IPv6 (stretch)
- **Goal:** the app reachable over IPv6.
- **Figure out:** What changes in DNS, the firewall and the proxy?
- **Done when:** an IPv6-only client can use the app, and your firewall rules hold for both protocols.

---

## Final exam: rebuild from nothing

- **Goal:** prove you understand the whole system.
- **Steps:** Delete the server. Using only `NOTES.md`, the repo and your registry, provision a new one, deploy, restore the backup, and move DNS to it.
- **Done when:** the app is back over HTTPS with old notes. Time it, then do it again and try to halve the time.

After this, managed platforms, Terraform and Kubernetes become automation of things you already understand, not magic.
