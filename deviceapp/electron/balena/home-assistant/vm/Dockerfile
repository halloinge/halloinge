FROM debian:bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates curl python3 qemu-utils iproute2 \
    && case "$(dpkg --print-architecture)" in \
      amd64) apt-get install -y --no-install-recommends qemu-system-x86 ovmf ;; \
      arm64) apt-get install -y --no-install-recommends qemu-system-arm qemu-efi-aarch64 ;; \
      *) exit 1 ;; \
    esac \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /opt/haos
COPY images.json download.py vm.py ./
# Verify the official bootstrap image at build time. Existing guest disks are
# never replaced by this seed, including after a Balena image update.
RUN python3 download.py

STOPSIGNAL SIGTERM
ENTRYPOINT ["python3", "/opt/haos/vm.py"]
