FROM caddy:2.11.9-alpine
COPY Caddyfile /etc/caddy/Caddyfile
COPY dist/index.html dist/icon-192.png dist/tabler-icons-LICENSE.txt /srv/portal/
COPY dist/assets/ /srv/portal/assets/
USER 10001:10001
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=6s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null --header="Host: web.halloinge.com" http://127.0.0.1:8080/
