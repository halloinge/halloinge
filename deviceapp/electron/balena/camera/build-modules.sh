#!/usr/bin/env bash
set -euo pipefail
script_dir=$(cd "$(dirname "$0")" && pwd)
work_dir=${1:?Pass a temporary build directory}
mkdir -p "$work_dir"
cd "$work_dir"
work_dir=$PWD
curl -fsSL https://files.balena-cloud.com/images/generic-amd64/8.0.4/kernel_modules_headers.tar.gz -o headers.tgz
curl -fsSL https://cdn.kernel.org/pub/linux/kernel/v6.x/linux-6.18.6.tar.xz -o linux.tar.xz
printf '%s  %s\n' 6314fee45db65fba5fdb1d181451b6636af8feceb8aa2e1d41606533a6bb85ff headers.tgz 472497197b2f68d4dbf1bc32cc6dc669ca220ff4c0eb0dc39a9cff9a88f9a31b linux.tar.xz | sha256sum -c -
mkdir -p headers
tar -xf headers.tgz -C headers --strip-components=3
tar -xf linux.tar.xz
git init -q dell
git -C dell fetch -q --depth 1 https://github.com/githomeserver/latitude-7320-camera.git cd14a81f3b8ec6f651a90e0ff50fb2383d6e6a7f
git -C dell checkout -q --detach FETCH_HEAD
git init -q loopback
git -C loopback fetch -q --depth 1 https://github.com/v4l2loopback/v4l2loopback.git e27cd86c924112ab1fb5e792a7ea43a37ab2903f
git -C loopback checkout -q --detach FETCH_HEAD
make -C headers modules_prepare
test "$(cat headers/include/config/kernel.release)" = 6.18.6-yocto-standard
mkdir -p modules
cp -a linux-6.18.6/drivers/media/pci/intel/ipu6 modules/
cp -a linux-6.18.6/drivers/platform/x86/intel/int3472 modules/
cp linux-6.18.6/drivers/media/pci/intel/ipu-bridge.c modules/
cp linux-6.18.6/drivers/clk/clk-tps68470.c modules/
cp linux-6.18.6/drivers/regulator/tps68470-regulator.c modules/
cp linux-6.18.6/drivers/gpio/gpio-tps68470.c modules/
cp dell/sensor-ov5675/ov5675.c modules/
cp linux-6.18.6/drivers/media/i2c/{ov8856,dw9714}.c modules/
patch -d modules -p1 < "$script_dir/ov8856-dell.patch"
cp loopback/v4l2loopback.c loopback/*.h modules/
python3 - <<'PY'
from pathlib import Path
import re
p = Path('modules/int3472/tps68470_board_data.c')
s = p.read_text()
upstream = Path('dell/module/tps68470_board_data.c').read_text()
# Backport only the Dell board declarations to 6.18.6; retain its driver APIs.
blocks = re.findall(r'^static (?:struct|const struct) [^\n]*dell_7320_detachable_[\s\S]*?^};', upstream, re.M)
assert len(blocks) == 13, len(blocks)
marker = 'static const struct dmi_system_id int3472_tps68470_board_data_table[] = {'
assert s.count(marker) == 1
entry = '''
\t{
\t\t.matches = {
\t\t\tDMI_EXACT_MATCH(DMI_SYS_VENDOR, "Dell Inc."),
\t\t\tDMI_EXACT_MATCH(DMI_PRODUCT_NAME, "Latitude 7320 Detachable"),
\t\t},
\t\t.driver_data = (void *)&dell_7320_detachable_tps68470_board_data,
\t},'''
s = s.replace(marker, '\n\n'.join(blocks) + '\n\n' + marker + entry)
p.write_text(s)
p = Path('modules/ipu-bridge.c')
s = p.read_text()
marker = 'static const struct ipu_sensor_config ipu_supported_sensors[] = {'
assert s.count(marker) == 1
p.write_text(s.replace(marker, marker + '\n\tIPU_SENSOR_CONFIG("OVTI5678", 1, 450000000),'))
PY
python3 "$script_dir/patch-rear-board.py" modules/int3472/tps68470_board_data.c
cat > modules/Makefile <<'EOF'
# Compile missing camera modules together, using Balena's exact ABI headers
# and Module.symvers. Only IPU_BRIDGE needs an enabled declaration in headers.
subdir-ccflags-y += -DCONFIG_IPU_BRIDGE_MODULE=1
obj-m += ipu6/ int3472/
obj-m += ipu-bridge.o ov5675.o ov8856.o dw9714.o clk-tps68470.o tps68470-regulator.o gpio-tps68470.o v4l2loopback.o
EOF
make -C headers -j3 M="$work_dir/modules" CONFIG_VIDEO_INTEL_IPU6=m CONFIG_INTEL_SKL_INT3472=m modules
mkdir -p output/modules
find modules -name '*.ko' -exec cp {} output/modules/ \;
# PSYS complements the mainline ISYS driver; retain the exact core header ABI.
git init -q ipu6-psys
git -C ipu6-psys fetch -q --depth 1 https://github.com/intel/ipu6-drivers.git 71bddb5158fb7f0bd244ad7aa6b2efab024531a7
git -C ipu6-psys checkout -q --detach FETCH_HEAD
patch -d ipu6-psys -p1 < ipu6-psys/patches/0001-v6.10-IPU6-headers-used-by-PSYS.patch
cp linux-6.18.6/drivers/media/pci/intel/ipu6/*.h ipu6-psys/drivers/media/pci/intel/ipu6/
patch -d ipu6-psys -p1 < "$script_dir/intel/0001-psys-kernel-6.18.patch"
cat > ipu6-psys/Kbuild <<'EOF'
obj-m += drivers/media/pci/intel/ipu6/psys/
subdir-ccflags-y += -I$(src)/include/
EOF
make -C headers -j3 M="$work_dir/ipu6-psys" CONFIG_VIDEO_INTEL_IPU6=m \
  KBUILD_EXTRA_SYMBOLS="$work_dir/modules/Module.symvers" KCFLAGS=-Werror modules
cp ipu6-psys/drivers/media/pci/intel/ipu6/psys/intel-ipu6-psys.ko output/modules/
for f in output/modules/*.ko; do modinfo -F vermagic "$f"; done
sha256sum headers.tgz linux.tar.xz > output/source-sha256.txt
git -C dell rev-parse HEAD >> output/source-sha256.txt
git -C loopback rev-parse HEAD >> output/source-sha256.txt
git -C ipu6-psys rev-parse HEAD >> output/source-sha256.txt
