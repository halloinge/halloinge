FROM docker:29-cli AS cli
FROM node:24-bookworm-slim
COPY --from=cli /usr/local/bin/docker /usr/local/bin/docker
WORKDIR /opt/omat-runner
COPY server.mjs service.mjs docker.mjs approvals.mjs health.mjs ./
# Docker copies owner and mode when creating an empty named approval volume.
RUN install -d -m 0700 -o node -g node /var/lib/omat-runner
USER node
ENTRYPOINT ["node", "server.mjs"]
