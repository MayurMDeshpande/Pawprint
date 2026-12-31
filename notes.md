Running the server

# Part 1

### 1.1

File names are hashed based on the content of a file. This is to keep names unique and ensure that a version can be checked to see if it is up to date.

The dist contains the entire FE react code in the JS file, the css for the code in the css file, and the html metadata to map the js and css to the webpage.
In addition the node modules are there as for all the moldules needed to run the app.

The package lock file is a list of modules that need to be installed for your app to work. It is similar to requirements.txt. The node modules are downloaded in the exact versions listed in the package.lock file.

### 1.2

I am not writing down the table. The goal is to learn build time and runtime. Build time actions are the basic code needed for diplaying the webpage and performing actions. These actions and diplayed do not change until manually updated. In order to run these on other devices and modify settings to have the resources needed to run this webpage, this is all done in runtime. The port, hortname, DB URL are needed at runtime to make the user specs and information. These are also kept secret from the user.

### 1.3
FROM node:24  (Tell which node version to use)
WORKDIR /app   (Tells which dorectory to use)
COPY package.json package-lock.json ./  (Copies requirements for running from the package files)
RUN npm ci  (Runs a clean install of npm by deleting the pre existing modules)
COPY . .  (Copies everything from server to app)
CMD ["node", "index.js"]    (Runs those commands)

Docker only reruns commands if they have something changed. Otherwise docker caches it so it doesn't need to constantly rebuild the whole thing.

The order of commands matter in the dockerfile. If a changes affects a command above it all commands below it will be rerun too.

### 1.4
FROM node:24-alpine AS deps  (Start on Node Alpine which is a condensed node. is is named deps)
WORKDIR /app  (Sets the /app directory as the workspace)
COPY package.json package-lock.json ./  (Copy the package requirements)
RUN npm ci --omit=dev  (run npm ci without the dev)

# Stage 2: the image that actually ships
FROM node:24-alpine  (Take the follwoing from node Alpine)
ENV NODE_ENV=production  (This tells to use production version which hides relevant data)
WORKDIR /app  (use the /app directory)
COPY --from=deps /app/node_modules ./node_modules  (Take only yhe packages in stage 1)
COPY package.json index.js ./  (Copy my code)
COPY db ./db  (Copy in the database)
USER node  (What type of user permissions to give)
EXPOSE 3000  (use port 3000)
CMD ["node", "index.js"]  (run these commands)