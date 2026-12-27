FROM node:24-bookworm-slim
WORKDIR /opt/omat/tools/omat-mcp
COPY tools/omat-mcp/package.json tools/omat-mcp/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force
COPY apps/builtins.json /opt/omat/apps/builtins.json
COPY companion/packages/api/src/marketplace/packages.ts /opt/omat/companion/packages/api/src/marketplace/packages.ts
COPY tools/omat-mcp/server.mjs ./
ENV OMAT_APP_OUTPUT=/exports
RUN mkdir /exports && chown node:node /exports
USER node
ENTRYPOINT ["node", "server.mjs"]
