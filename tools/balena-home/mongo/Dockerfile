FROM mongo:8.0
COPY start.sh /usr/local/bin/omat-mongo
COPY init.js /docker-entrypoint-initdb.d/companion.js
ENTRYPOINT ["/bin/sh", "/usr/local/bin/omat-mongo"]
CMD ["mongod", "--wiredTigerCacheSizeGB", "0.25"]
