# Learning plan: build and deploy Pawprint by hand

This plan says **what** to achieve and **how to know you've done it**. It never says
how. Each step has:

- **Goal:** what you're trying to get working.
- **Figure out:** questions to research. Answer them in your own words before moving on.
- **Done when:** a check you can do yourself.

Keep a `NOTES.md` (just for you) as you go. Write down every command you ran, every
error you hit and what fixed it. By the end, that file is your own deployment runbook.

Rule of thumb: if something works and you can't explain why, you're not done with that step.

---

## Phase 0: Foundations

### 0.1 Git basics
- **Goal:** be comfortable making commits, pushing, and reading history.
- **Figure out:** What is the difference between your local repo and the GitHub one? What does a push actually send? Why did the first push of this repo fail, and how does Git decide which account you are?
- **Done when:** you can push to this repo from your machine, and explain the failure you saw.

### 0.2 How a web request works
- **Goal:** a mental model of what happens when you type a URL.
- **Figure out:** What are DNS, an IP address, a port, HTTP and HTTPS? What is the difference between a request's path and its host? What does "localhost" mean, and to whom?
- **Done when:** you can draw, on paper, every hop from your browser to the Pawprint database and back.

### 0.3 The command line
- **Goal:** move around, read files, and run programs from a terminal without fear.
- **Figure out:** What is an environment variable? How do you set one for a single command vs. a whole session? What does "process", "port in use" and "exit code" mean?
- **Done when:** you can find which program is using a given port on your machine and stop it.

---

## Phase 1: Run it locally

### 1.1 Install the tools
- **Goal:** Node and Docker Desktop working on your machine.
- **Figure out:** What is Docker actually doing on Windows? What is the difference between an image and a container?
- **Done when:** you can run a "hello world" container and explain what got downloaded.

### 1.2 Run the database
- **Goal:** a Postgres instance running locally that the API can reach.
- **Figure out:** What do the user, password and database name settings mean? Where is the data physically stored? What happens to it when the container is removed?
- **Done when:** you can connect to it with a database client and see an empty database.

### 1.3 Run the API
- **Goal:** the Express server running against your local Postgres.
- **Figure out:** How does the server know where the database is? What is `.env` for, and why is it not in git? What does the health endpoint prove?
- **Done when:** the health endpoint reports the database as ok, and you can explain what would make it fail.

### 1.4 Run the frontend
- **Goal:** the React app in your browser, saving notes through the API.
- **Figure out:** Two servers are running now. Which one does your browser talk to? How does a note get from the text box to the database?
- **Done when:** you can add and edit a note, restart everything, and the notes are still there.

### 1.5 Break it on purpose
- **Goal:** recognize failures before they happen on a server.
- **Figure out:** What do you see in the browser, and in each terminal, when you stop the database? The API? Give the API a wrong password?
- **Done when:** you have written down what each failure looks like in your `NOTES.md`.

---

## Phase 2: Understand "the build"

### 2.1 Build the frontend
- **Goal:** produce the production version of the React app.
- **Figure out:** What comes out of the build? Why is it so different from the source code? Why doesn't production need the dev server at all?
- **Done when:** you can explain what every file in the output folder is for.

### 2.2 Serve the build without the dev server
- **Goal:** see the built frontend in a browser using something other than Vite's dev server.
- **Figure out:** Why do notes stop loading in this setup? What piece is missing that the dev server was quietly doing for you?
- **Done when:** you can name the missing piece and explain where it will live in production.

### 2.3 What the backend "build" is
- **Goal:** understand what the server needs in order to run anywhere.
- **Figure out:** The backend has no build step; so what does it need? What is the lock file for? Why are dependencies installed and not copied from your machine?
- **Done when:** you can list exactly what a fresh machine needs to run the API.

---

## Phase 3: Containers

### 3.1 Containerize the API
- **Goal:** write a Dockerfile for the server.
- **Figure out:** Which base image, and why that one? What should be copied in, and what must not be? Why does the order of instructions affect build speed?
- **Done when:** the image builds, a container from it serves the health endpoint, and the image contains no `node_modules` from your machine and no `.env`.

### 3.2 Make the image smaller and safer (stretch)
- **Goal:** improve the image you just made.
- **Figure out:** How big is it, and why? Does it run as root? Does it need development dependencies?
- **Done when:** you have measured the size before and after and can justify each change.

### 3.3 Containerize the frontend
- **Goal:** an image that contains the built React app and a web server to serve it.
- **Figure out:** Should the build happen on your machine or inside the image build? What are the trade-offs?
- **Done when:** a container from this image serves the React page.

---

## Phase 4: Wire it together locally

### 4.1 One file for the whole stack
- **Goal:** a Compose file that starts the database, the API and the web server together.
- **Figure out:** How do containers find each other? Which ports should be reachable from outside, and which shouldn't be? Where should the database's data live so it survives?
- **Done when:** one command starts everything, the app works at http://localhost, and only the web server's port is exposed to your machine.

### 4.2 Configure the web server
- **Goal:** nginx serves the frontend and passes API calls through to the API container.
- **Figure out:** What is a reverse proxy? How does nginx decide which requests go where? What happens if you refresh the page on a URL that isn't `/`?
- **Done when:** notes save while the Vite dev server is not running at all.

### 4.3 Startup order and restarts
- **Goal:** the stack comes up reliably every time.
- **Figure out:** What happens if the API starts before the database is ready? What should happen when a container crashes?
- **Done when:** you can stop and start the whole stack ten times in a row with no manual fixing.

### 4.4 Data survives
- **Goal:** prove your notes are safe across rebuilds.
- **Figure out:** Which commands destroy data and which don't?
- **Done when:** you can rebuild every image, recreate every container, and the notes are still there; and you know exactly which action would lose them.

---

## Phase 5: Get a server

### 5.1 Rent a machine
- **Goal:** a small Linux server on the internet.
- **Figure out:** What size do you actually need? What does the provider charge for, and how do you make sure you can't get a surprise bill?
- **Done when:** you have a server's IP address and a note of how to delete it.

### 5.2 Log in securely
- **Goal:** SSH access with a key, not a password.
- **Figure out:** How do public/private keys work? Which half goes where? Why are passwords a bad idea for SSH?
- **Done when:** you can log in with your key, and password login is turned off.

### 5.3 Basic hardening
- **Goal:** a server that isn't trivially attackable.
- **Figure out:** Why shouldn't you work as root? What is a firewall, and which ports does Pawprint need open? How do you keep the system updated?
- **Done when:** you log in as a normal user, the firewall allows only what you need, and you have confirmed from your own machine that other ports are closed.

### 5.4 Install what you need
- **Goal:** the server can run your stack.
- **Figure out:** What does the server need that your laptop had? What doesn't it need?
- **Done when:** you can run a test container on the server as your normal user.

---

## Phase 6: First deployment (by hand)

### 6.1 Get the code there
- **Goal:** the repo on the server.
- **Figure out:** How does the server get access to a GitHub repo? What are the options and their risks?
- **Done when:** the code is on the server and you can update it to the latest commit.

### 6.2 Production secrets
- **Goal:** real configuration on the server, never in git.
- **Figure out:** Which values must be different from your laptop? Where do they live on the server, and who can read that file?
- **Done when:** the stack runs with a strong database password that appears nowhere in the repo or its history.

### 6.3 Start it
- **Goal:** the app running on the server.
- **Figure out:** How do you keep it running after you log out? After the server reboots?
- **Done when:** the app works at `http://<server-ip>`, and still works after you reboot the server.

### 6.4 Ship a change by hand
- **Goal:** do a manual deployment of a real change.
- **Figure out:** What are the exact steps from "I edited a file" to "it's live"? Which steps could you get wrong?
- **Done when:** you have changed something visible in the React app, deployed it, and written the steps in `NOTES.md`.

---

## Phase 7: Domain and HTTPS

### 7.1 A name for your server
- **Goal:** reach the app by hostname instead of IP.
- **Figure out:** What is a DNS record? Which kind do you need? Why might a new name not work right away?
- **Done when:** the app loads at its hostname from your phone on mobile data (not your Wi-Fi).

### 7.2 HTTPS
- **Goal:** a valid certificate, so the browser shows the padlock.
- **Figure out:** What does a certificate prove? How does the certificate authority check you control the name? Where does the certificate live, and what happens when it expires?
- **Done when:** the app loads over HTTPS with no warnings, plain HTTP redirects to HTTPS, and you know when and how the certificate renews.

---

## Phase 8: Automate deployment (CI/CD)

### 8.1 Automate the checks
- **Goal:** GitHub builds your project on every push.
- **Figure out:** What is a CI workflow? What runs it, and where? What should make it fail?
- **Done when:** a push that breaks the frontend build shows a red X on GitHub.

### 8.2 Automate the deploy
- **Goal:** a push to `main` updates the live server on its own.
- **Figure out:** How can GitHub log in to your server safely? Where should that secret be stored? What's the least access it needs?
- **Done when:** you change the UI, push, and see it live without touching the server; and no secret appears in the repo.

### 8.3 Rolling back
- **Goal:** recover from a bad deploy.
- **Figure out:** If a broken change goes live, how do you get back to the last good version quickly? What about a change that altered the database?
- **Done when:** you have deliberately deployed a broken version and rolled it back, and timed how long it took.

---

## Phase 9: Running it for real (stretch)

### 9.1 Backups
- **Goal:** you can lose the server and not lose the notes.
- **Figure out:** How do you back up a Postgres database? Where should backups live (hint to yourself: not only on the same server)? How often?
- **Done when:** you have restored a backup into a fresh database and seen your notes in the app. A backup you've never restored doesn't count.

### 9.2 Logs
- **Goal:** find out what went wrong without guessing.
- **Figure out:** Where do each container's logs go? How do you look at the last hour of API errors? Do logs grow forever?
- **Done when:** you can find the log line for a specific failed request.

### 9.3 Monitoring
- **Goal:** know the app is down before someone tells you.
- **Figure out:** What should you check, and from where? How should you be alerted?
- **Done when:** stopping the API on the server sends you an alert.

### 9.4 Updates
- **Goal:** keep the server and images patched.
- **Figure out:** What needs updating: the OS, the base images, the npm packages? How do you update without downtime surprises?
- **Done when:** you have done one full round of updates and redeployed.

---

## Final exam: rebuild from nothing

- **Goal:** prove you understand the whole thing, not just your one server.
- **Steps:** Delete the server. Using only your `NOTES.md` and the repo, rent a new one, set it up, deploy, restore your backup, and point the hostname at it.
- **Done when:** the app is back over HTTPS with your old notes. Time it. Then do it again and try to halve the time.

At that point you understand build and deployment well enough to learn any platform's version of it, whether that's a cloud service, Kubernetes or a managed host, because they all automate the steps you just did by hand.
