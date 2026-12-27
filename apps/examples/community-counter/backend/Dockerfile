FROM node:24-bookworm-slim
WORKDIR /app
COPY counter.mjs ./
USER 65532:65532
ENTRYPOINT ["node", "/app/counter.mjs"]
