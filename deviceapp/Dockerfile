ARG NODE_IMAGE_TAG="20-bookworm-slim"

FROM node:${NODE_IMAGE_TAG} AS builder

WORKDIR /usr/src/app

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    python3 \
 && apt-get clean \
 && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN JOBS=MAX npm ci --legacy-peer-deps --unsafe-perm \
 && npm cache clean --force \
 && rm -rf /tmp/*

COPY . .

RUN npm run build \
 && npm prune --omit=dev --legacy-peer-deps \
 && npm cache clean --force \
 && rm -rf /tmp/*

FROM node:${NODE_IMAGE_TAG}

RUN apt-get update && apt-get install -y --no-install-recommends \
    dbus \
    network-manager \
 && apt-get clean \
 && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production
ENV OPENAI_ANALYSIS_MODEL=gpt-5.4
ENV OPENAI_PACKAGE_MODEL=gpt-5.4
ENV UDEV=1

WORKDIR /usr/src/app

COPY --from=builder /usr/src/app/package.json /usr/src/app/package-lock.json ./
COPY --from=builder /usr/src/app/node_modules ./node_modules
COPY --from=builder /usr/src/app/dist ./dist
COPY --from=builder /usr/src/app/server-dist ./server-dist

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 80) + '/healthz').then((response) => { if (!response.ok) process.exit(1); }).catch(() => process.exit(1))"

CMD ["node", "server-dist/server/index.js"]
