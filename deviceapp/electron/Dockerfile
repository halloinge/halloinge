FROM node:24-bookworm-slim AS electron-runtime

WORKDIR /app

COPY package.json package-lock.json ./

RUN npm ci \
 && node -e "require('electron')" \
 && cp -a node_modules/electron/dist /opt/electron \
 && npm prune --omit=dev

FROM node:24-bookworm-slim AS camera-runtime
COPY balena/camera /camera-build
# The Dell software ISP is amd64-specific. ARM64 keeps the portable USB path.
RUN mkdir -p /opt/omat-camera \
 && if [ "$(dpkg --print-architecture)" = amd64 ]; then \
      apt-get update && apt-get install -y --no-install-recommends \
        ca-certificates git patch build-essential meson ninja-build pkg-config openssl \
        python3-jinja2 python3-yaml python3-ply libyaml-dev libudev-dev \
        libgnutls28-dev libevent-dev libdrm-dev libegl1-mesa-dev libgles2-mesa-dev \
        libgstreamer1.0-dev libgstreamer-plugins-base1.0-dev \
      && bash /camera-build/build-runtime.sh /tmp/camera-build; \
    fi

FROM node:24-bookworm-slim

ENV NODE_ENV=production
ENV DISPLAY=:0
ENV XDG_RUNTIME_DIR=/tmp/avatarmediki-electron-runtime
ENV KIOSK_URL=https://omat.wirewire.de/
ENV BALENA_KIOSK=1
ENV CELLULAR_FALLBACK=1
ENV KIOSK_REMOTE_MODE=off
ENV KIOSK_TV_MODE=off
ENV KIOSK_TV_ADAPTER=0
ENV ENABLE_HOME_ASSISTANT=false
ENV UDEV=1
ENV DBUS_SYSTEM_BUS_ADDRESS=unix:path=/host/run/dbus/system_bus_socket

WORKDIR /app

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
    ca-certificates \
    alsa-utils \
    alsa-ucm-conf \
    bluez \
    dbus \
    dbus-x11 \
    at-spi2-core \
    gir1.2-atspi-2.0 \
    dconf-gsettings-backend \
    onboard \
    x11-xkb-utils \
    fonts-liberation \
    fonts-noto-core \
    fonts-noto-color-emoji \
    gstreamer1.0-tools \
    gstreamer1.0-plugins-good \
    iproute2 \
    kmod \
    network-manager \
    mobile-broadband-provider-info \
    novnc \
    libasound2 \
    libatk-bridge2.0-0 \
    libatk1.0-0 \
    libatspi2.0-0 \
    libcairo2 \
    libcups2 \
    libdbus-1-3 \
    libdrm2 \
    libegl1 \
    libevent-2.1-7 \
    libevent-pthreads-2.1-7 \
    libgbm1 \
    libgles2 \
    libglib2.0-0 \
    libgtk-3-0 \
    libnotify4 \
    libnspr4 \
    libnss3 \
    libpango-1.0-0 \
    libpangocairo-1.0-0 \
    libudev1 \
    libx11-6 \
    libx11-xcb1 \
    libxcb1 \
    libxcomposite1 \
    libxdamage1 \
    libxext6 \
    libxfixes3 \
    libxkbcommon0 \
    libxrandr2 \
    libxshmfence1 \
    libxss1 \
    libxtst6 \
    libyaml-0-2 \
    pulseaudio \
    pulseaudio-module-bluetooth \
    pulseaudio-utils \
    python3-dbus \
    python3-gi \
    qrencode \
    libccid \
    pcscd \
    python3-pyscard \
    python3-evdev \
    tini \
    udev \
    v4l-utils \
    websockify \
    x11vnc \
    xauth \
    xdg-utils \
    xinit \
    xserver-xorg-core \
    xserver-xorg-input-libinput \
    xserver-xorg-video-fbdev \
    x11-xserver-utils \
    libgl1-mesa-dri \
 && rm -rf /var/lib/apt/lists/* \
 && mkdir -p "$XDG_RUNTIME_DIR" \
 && chmod 700 "$XDG_RUNTIME_DIR"

COPY --from=electron-runtime /opt/electron /opt/electron
COPY --from=electron-runtime /app/node_modules /app/node_modules
COPY --from=camera-runtime /opt/omat-camera /opt/omat-camera

COPY package.json controlCommands.json *.cjs whatsapp.css pulse-system.pa start-electron.sh ./
COPY recovery ./recovery
COPY debug ./debug
COPY balena ./balena
RUN chmod +x start-electron.sh balena/*.sh

ENV KIOSK_DEBUG_GUI=0

ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["/app/balena/start.sh"]
