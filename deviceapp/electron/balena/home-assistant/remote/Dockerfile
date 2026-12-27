FROM golang:1.25-alpine AS build
ARG FRP_VERSION=v0.68.0
RUN go mod download github.com/fatedier/frp@${FRP_VERSION} && \
    cd /go/pkg/mod/github.com/fatedier/frp@${FRP_VERSION} && \
    CGO_ENABLED=0 go build -trimpath -tags noweb -o /out/frpc ./cmd/frpc
FROM node:24-alpine
RUN apk add --no-cache ca-certificates
COPY --from=build /out/frpc /usr/local/bin/frpc
WORKDIR /app
COPY start.cjs ./
USER node
CMD ["node", "start.cjs"]
