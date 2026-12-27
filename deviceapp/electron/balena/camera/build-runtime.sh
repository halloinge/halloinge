#!/usr/bin/env bash
set -euo pipefail
script_dir=$(cd "$(dirname "$0")" && pwd)
work_dir=${1:?Pass a temporary build directory}
work_dir=$(mkdir -p "$work_dir" && cd "$work_dir" && pwd)
cd "$work_dir"
git init -q dell
git -C dell fetch -q --depth 1 https://github.com/githomeserver/latitude-7320-camera.git cd14a81f3b8ec6f651a90e0ff50fb2383d6e6a7f
git -C dell checkout -q --detach FETCH_HEAD
git init -q libcamera
git -C libcamera fetch -q --depth 1 https://git.libcamera.org/libcamera/libcamera.git b7854fd07d42168f099b5ce30d1702e0e0875bf5
git -C libcamera checkout -q --detach FETCH_HEAD
cd libcamera
patch -p1 --forward < "$work_dir"/dell/libcamera-patch/0001-soft-awb-remove-hardcoded-4.0-gain-clamp.patch
patch -p1 --forward < "$work_dir"/dell/libcamera-rgbir/debayer_cpu.patch
patch -p1 --forward < "$script_dir/0001-colour-exposure.patch"
python3 "$script_dir/test-colour-patch.py" "$work_dir/libcamera"
cp "$work_dir"/dell/libcamera-rgbir/{rgbir_to_bayer,temporal_denoise}.{h,cpp} src/libcamera/software_isp/
python3 - <<'PY'
from pathlib import Path
import re
p = Path('src/libcamera/software_isp/meson.build')
s = p.read_text()
assert s.count("    'debayer_cpu.cpp',") == 1
p.write_text(s.replace("    'debayer_cpu.cpp',", "    'debayer_cpu.cpp',\n    'rgbir_to_bayer.cpp',\n    'temporal_denoise.cpp',"))
p = Path('src/libcamera/sensor/camera_sensor_properties.cpp')
s = p.read_text()
m = re.search(r'\{ "ov5675", \{.*?\n\t\t\} \},', s, re.S)
assert m
b = m.group(0)
assert '.sensorDelays = { },' in b
p.write_text(s.replace(b, b.replace('.sensorDelays = { },', '.sensorDelays = { .exposureDelay = 2, .gainDelay = 2, .vblankDelay = 2, .hblankDelay = 2 },')))
PY
meson setup build --prefix=/opt/omat-camera --libdir=lib --buildtype=release -Dwerror=false -Dpipelines=simple -Dipas=simple -Dgstreamer=enabled -Ddocumentation=disabled -Dtest=false -Dcam=enabled -Dlc-compliance=disabled -Dqcam=disabled -Dpycamera=disabled
ninja -C build -j3
ninja -C build install
# Tuning is versioned alongside this build script; there is no measured lens
# shading map in the upstream checkout despite the README claiming one.
cp "$script_dir/ov5675.yaml" /opt/omat-camera/share/libcamera/ipa/simple/ov5675.yaml
