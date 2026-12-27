FROM caddy:2.11.9-alpine
COPY Caddyfile /etc/caddy/Caddyfile
COPY dist/device/index.html dist/device/icon-192.png dist/device/tabler-icons-LICENSE.txt /srv/device/
COPY dist/device/assets/ /srv/device/assets/
COPY dist/device/photos/ /srv/device/photos/
COPY dist/companion/index.html dist/companion/icon-192.png dist/companion/tabler-icons-LICENSE.txt /srv/companion/
COPY dist/companion/assets/ /srv/companion/assets/
USER 10001:10001
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=6s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null --header="Host: designsystem.halloinge.com" http://127.0.0.1:8080/ && \
      wget -q -O /dev/null --header="Host: designsystemcompanion.halloinge.com" http://127.0.0.1:8080/
