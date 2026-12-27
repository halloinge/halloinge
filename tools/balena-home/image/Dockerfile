FROM debian:bookworm-slim
RUN apt-get update -qq && apt-get install -y --no-install-recommends \
    docker.io e2fsprogs fdisk gdisk grub-common dosfstools jq mtools pigz python3 util-linux zstd \
    && rm -rf /var/lib/apt/lists/*
