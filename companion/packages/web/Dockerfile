# syntax = docker/dockerfile:1

ARG NODE_VERSION=24
FROM node:${NODE_VERSION}-slim AS build

WORKDIR /app

ENV COREPACK_ENABLE_AUTO_PIN=0

# Keep the web dependency layer independent of application code and the API.
COPY package.json yarn.lock ./
COPY packages/web/package.json ./packages/web/package.json
COPY packages/helpers/package.json ./packages/helpers/package.json

RUN if [ ! -f yarn.lock ] || [ ! -f packages/helpers/package.json ] || [ ! -f packages/web/package.json ]; then \
      echo "Build context must be the monorepo root. In Dokploy set Build Path to '/' and Docker Context Path to '/' or '.'." >&2; \
      exit 1; \
    fi

RUN corepack enable && \
    corepack prepare yarn@1.22.22 --activate && \
    yarn install --frozen-lockfile --non-interactive --ignore-scripts --network-timeout 300000

COPY packages/helpers ./packages/helpers
RUN yarn build:helpers
COPY eslint.config.mjs ./
COPY packages/web ./packages/web

ARG COMPANION_SELF_HOST_ORIGIN=""
ARG REACT_APP_WEBRTC_ICE_SERVERS=""
ARG REACT_APP_SERVER_BASE_URL=""
ARG REACT_APP_SERVER_WEBSITE_URL=""
ARG REACT_APP_AUTH_REDIRECT_URL=""
ARG REACT_APP_VERSION=""
ARG REACT_APP_IDENTIFIER=""
ARG REACT_APP_IDENTIFIER_IOS=""
ARG REACT_APP_NAME=""
ARG REACT_APP_CHATWOOT=""
ARG REACT_APP_STRIPE_PUBLIC_KEY=""
ARG REACT_APP_GOOGLE_CLIENT_ID=""
ARG REACT_APP_GOOGLE_MAPS_API_KEY=""

RUN set -eu; \
        case "$REACT_APP_VERSION" in \
            ""|'$npm_package_version') \
                app_version="$(node -e "process.stdout.write(require('./packages/web/package.json').version)")" \
                ;; \
            *) \
                app_version="$REACT_APP_VERSION" \
                ;; \
        esac; \
        REACT_APP_SERVER_BASE_URL="$REACT_APP_SERVER_BASE_URL" \
        REACT_APP_SERVER_WEBSITE_URL="$REACT_APP_SERVER_WEBSITE_URL" \
        REACT_APP_AUTH_REDIRECT_URL="$REACT_APP_AUTH_REDIRECT_URL" \
        REACT_APP_IDENTIFIER="$REACT_APP_IDENTIFIER" \
        REACT_APP_IDENTIFIER_IOS="$REACT_APP_IDENTIFIER_IOS" \
        REACT_APP_NAME="$REACT_APP_NAME" \
        REACT_APP_CHATWOOT="$REACT_APP_CHATWOOT" \
        REACT_APP_STRIPE_PUBLIC_KEY="$REACT_APP_STRIPE_PUBLIC_KEY" \
        REACT_APP_GOOGLE_CLIENT_ID="$REACT_APP_GOOGLE_CLIENT_ID" \
        REACT_APP_GOOGLE_MAPS_API_KEY="$REACT_APP_GOOGLE_MAPS_API_KEY" \
        REACT_APP_VERSION="$app_version" \
        yarn workspace @avatarmediki/companion-web run build

FROM nginx:alpine AS runtime

ARG NGINX_CONFIG=nginx.conf
COPY packages/web/${NGINX_CONFIG} /etc/nginx/conf.d/default.conf
COPY --from=build /app/packages/web/dist /usr/share/nginx/html

EXPOSE 80
