# syntax = docker/dockerfile:1

# Adjust NODE_VERSION as desired
ARG NODE_VERSION=24
FROM node:${NODE_VERSION}-slim AS base

LABEL fly_launch_runtime="Node.js"

# Node.js app lives here
WORKDIR /app

# Set production environment
ENV NODE_ENV="production"
ENV PUPPETEER_SKIP_DOWNLOAD="true"


# Throw-away build stage to reduce size of final image
FROM base AS build

# Install packages needed to build node modules
RUN apt-get update -qq && \
    apt-get install --no-install-recommends -y build-essential pkg-config python-is-python3 && \
    rm -rf /var/lib/apt/lists /var/cache/apt/archives

# The API imports the local @halloinge/helpers workspace, so Dokploy must build
# this Dockerfile with companion/ as the Docker context.
COPY package.json yarn.lock ./
COPY packages/api/package.json ./packages/api/package.json
COPY packages/helpers/package.json ./packages/helpers/package.json

RUN if [ ! -f yarn.lock ] || [ ! -f packages/api/package.json ] || [ ! -f packages/helpers/package.json ]; then \
      echo "Build context must be the companion monorepo root." >&2; \
      exit 1; \
    fi

# Limit Yarn 1 workspace discovery before installation. Including the web
# manifest here installs its production UI dependencies into the API image too.
RUN node -e 'const fs = require("node:fs"); const p = require("./package.json"); p.workspaces = ["packages/api", "packages/helpers"]; fs.writeFileSync("package.json", JSON.stringify(p, null, 2) + "\n");'

# Install node modules for the API and its local helpers workspace.
RUN corepack enable && \
    corepack prepare yarn@1.22.22 --activate && \
    yarn install --production=true --frozen-lockfile --non-interactive

# Copy application code and compile the shared workspace consumed at runtime.
COPY packages/api/tsconfig.json ./packages/api/
COPY packages/api/src ./packages/api/src
COPY packages/api/scripts/*.mjs ./packages/api/scripts/
COPY packages/helpers ./packages/helpers
RUN yarn build:helpers


# Final stage for app image
FROM base

# Install packages needed for deployment
RUN apt-get update -qq && \
    apt-get install --no-install-recommends -y chromium chromium-sandbox ffmpeg && \
    rm -rf /var/lib/apt/lists /var/cache/apt/archives

# Copy built application
COPY --from=build /app /app

# Start the server by default, this can be overwritten at runtime
EXPOSE 3000
ENV OPENAI_ANALYSIS_MODEL=gpt-4o
ENV OPENAI_DOCUMENT_MODEL=gpt-4o
ENV CHROME_BIN="/usr/bin/chromium"
CMD [ "npm", "--prefix", "packages/api", "run", "start" ]
