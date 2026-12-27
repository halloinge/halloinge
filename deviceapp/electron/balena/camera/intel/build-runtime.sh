#!/usr/bin/env bash
set -euo pipefail
scripts=$(cd "$(dirname "$0")" && pwd)
work=${1:?Pass a temporary build directory}
mkdir -p "$work"
cd "$work"
work=$PWD
fetch() {
  git init -q "$1"
  git -C "$1" fetch -q --depth 1 "$2" "$3"
  git -C "$1" checkout -q --detach FETCH_HEAD
}
fetch bins https://github.com/intel/ipu6-camera-bins.git 30e87664829782811a765b0ca9eea3a878a7ff29
fetch hal https://github.com/intel/ipu6-camera-hal.git 6fefa86dfa14bb33d908a46f104a96c59b41c7eb
fetch icamerasrc https://github.com/intel/icamerasrc.git 7517af78f49a18dde6de86042055aa14ebe6d184
prefix=/opt/omat-intel-camera
mkdir -p "$prefix"/{include,lib/pkgconfig,licenses}
cp -a bins/include/ipu6 "$prefix/include/"
cp bins/lib/*-ipu6.so.0 bins/lib/libia_p2p-ipu6.a bins/lib/libipu6.a "$prefix/lib/"
cp bins/lib/pkgconfig/* "$prefix/lib/pkgconfig/"
python3 - <<'PY'
from pathlib import Path
p=Path('/opt/omat-intel-camera/lib')
for f in p.glob('*.so.0'): f.with_suffix('').symlink_to(f.name)
for f in (p/'pkgconfig').glob('*.pc'):
    f.write_text(f.read_text().replace('prefix=/usr','prefix=/opt/omat-intel-camera'))
PY
patch -d hal -p1 < "$scripts/0002-hal-gbrg10.patch"
export PKG_CONFIG_PATH="$prefix/lib/pkgconfig"
export LD_LIBRARY_PATH="$prefix/lib"
cmake -S hal -B hal-build -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX="$prefix" \
  -DCMAKE_INSTALL_LIBDIR=lib -DBUILD_CAMHAL_ADAPTOR=ON -DBUILD_CAMHAL_PLUGIN=ON \
  -DIPU_VERSIONS=ipu6 -DUSE_PG_LITE_PIPE=ON
cmake --build hal-build -j3
cmake --install hal-build
cd icamerasrc
export CHROME_SLIM_CAMHAL=ON
./autogen.sh --prefix="$prefix"
make -j3
make install
cd "$work"
cp bins/LICENSE "$prefix/licenses/intel-bins.txt"
cp hal/LICENSE "$prefix/licenses/intel-hal.txt"
cp icamerasrc/LICENSE "$prefix/licenses/icamerasrc.txt"
for repo in bins hal icamerasrc; do git -C "$repo" rev-parse HEAD; done > "$prefix/source-revisions.txt"
# The Dell AIQB is provisioned separately; it is never committed to this repo.
