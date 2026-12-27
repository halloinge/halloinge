# Use an official Python image based on Debian for better compatibility
FROM python:3.9-slim

# Set working directory
WORKDIR /opt/yolo

# Install necessary system dependencies
RUN apt-get update && apt-get install -y --no-install-recommends \
    wget \
    build-essential \
    git \
    cmake \
    libjpeg-dev \
    libpng-dev \
    libtiff-dev \
    libavcodec-dev \
    libavformat-dev \
    libswscale-dev \
    libv4l-dev \
    libxvidcore-dev \
    libx264-dev \
    libgtk2.0-dev \
    pkg-config \
    python3-venv \
    libgl1 \
    libportaudio2 \
    libglib2.0-0 \
    python3-opencv \
    v4l-utils \
 && apt-get clean \
 && rm -rf /var/lib/apt/lists/*

# Copy application files
COPY . /opt/yolo

# Install Python dependencies globally
RUN pip install --no-cache-dir --upgrade pip \
 && pip install --no-cache-dir -r requirements.txt

RUN python download_mediapipe_models.py

# Expose the port your YOLO server listens on
EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=180s --retries=3 \
  CMD python -c "import os, urllib.request; urllib.request.urlopen('http://127.0.0.1:' + os.getenv('PORT', '8000') + '/health', timeout=3)"

# Use CMD to start the server
CMD ["python", "yolo_server.py"]
