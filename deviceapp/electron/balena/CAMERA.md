# Dell Latitude 7320 Detachable cameras

The amd64 kiosk supports Intel's IPU6 hardware ISP with the original Dell OV5678
tuning, provisioned separately for the identified tablet. It presents **OMAT
Frontkamera** at **1920 × 1080, 30 fps** through `/dev/video100`. Direct tests
delivered 240 frames at 29.96–29.97 fps. Electron and the hosted website retain
their existing `getUserMedia` interfaces. Applications can still request a
smaller output through the browser. The local diagnostic preview requests
1920 × 1080 at 30 fps as preferred constraints, preserving compatibility with
lower-resolution USB cameras.

A pinned libcamera 0.7.0 RGB-IR software ISP remains the fallback at 1280 × 720
when the Intel package is absent or cannot be verified. ARM64 retains its USB
camera support. No device-app backend is built or added.

The device must first have matching kernel modules provisioned. The tested
tablet is a Dell Latitude 7320 Detachable, board 0P00J4, balenaOS
8.0.4 / generic-amd64 / `6.18.6-yocto-standard`. Its ACPI IDs are OVTI5678:00
(front), OVTI8856:00 (rear), and INT3472:07 (TPS68470 camera power controller).
The optional rear package exposes **OMAT Rückkamera** on `/dev/video101`, also
at 1920 × 1080, 30 fps. The OV8856 reads its native 3280 × 2464 Bayer frame;
Intel PSYS crops/scales it using the original Dell **0BA801T3** AIQB. The module
name was read from the tablet's ACPI `_DDN`. Its DW9714 focus motor is controlled
by the Intel autofocus algorithm. Both cameras can run concurrently and are
selectable in the existing Dashboard camera menu.

## Build and provision

From the repository root, build the modules in an amd64 Linux container:

```sh
docker build --platform linux/amd64 \
  -f deviceapp/electron/balena/camera/Dockerfile.modules \
  -t omat-dell-camera-modules deviceapp/electron
docker run --rm omat-dell-camera-modules > dell-camera-modules.tgz
```

This does not load anything on the build host. `camera/build-modules.sh`
downloads checksum-verified Balena 8.0.4 kernel headers and Linux 6.18.6 source.
It backports only the Dell TPS68470 board declarations, adds the OVTI5678 bridge
entry, and uses the pinned sensor driver. All modules are built together against
Balena's headers and `Module.symvers`; unresolved symbols are build errors.
There is no `KBUILD_MODPOST_WARN`, forced insertion, DKMS at boot, host module
replacement or bootloader change. Compiler used for the device test: GCC 12.2
in Debian Bookworm; the host kernel itself was built with GCC 13.4.

Copy and extract the resulting archive into the target kiosk container, then:

```sh
node /app/balena/prepare-camera-modules.cjs /tmp/dell-camera/modules /data/hardware/camera
```

Preparation refuses an existing destination. Preserve a previously provisioned
bundle separately before replacing it. The module manifest records hashes,
dependencies, model, architecture and exact running kernel. Keep the archive's
`source-sha256.txt` alongside it for provenance. Administrator-provisioned
modules are trusted inputs; hashes detect corruption, not authorship.

The current recipe builds thirteen modules, including PSYS, OV8856 and DW9714.
Existing ten-module software bundles and eleven-module front-only Intel bundles
remain valid. The second loopback is created only with the rear sensor and lens
modules provisioned; the service starts it only with a complete verified rear
profile and a bound sensor. PSYS uses the exact Linux 6.18.6 core headers and strict modpost checks.
The compatibility patch avoids writing to the core's now-read-only clock
descriptor; it leaves clock ownership with the core driver. It does not force
an incompatible module into the kernel.

## Provision the Intel runtime

Build the separate amd64 provisioning artifact:

```sh
docker build --platform linux/amd64 \
  -f deviceapp/electron/balena/camera/Dockerfile.intel \
  -t omat-intel-camera-runtime deviceapp/electron
docker run --rm omat-intel-camera-runtime > intel-camera-runtime.tgz
tar -xzf intel-camera-runtime.tgz
python3 deviceapp/electron/balena/camera/intel/create-config.py \
  /path/to/ipu6-camera-hal/config/linux/ipu6 \
  /path/to/extracted-dell-driver/Drivers/x64 \
  ./omat-intel-camera/config
```

Use Intel HAL revision `6fefa86dfa14bb33d908a46f104a96c59b41c7eb` and the
[Dell FFKRK A02 package](https://www.dell.com/support/home/en-sg/drivers/driversdetails?driverid=ffkrk).
The profile generator verifies the original AIQB and graph checksums. Neither
the proprietary Dell profile nor camera photographs are committed here.

For the tested rear module, extend the newly generated configuration before
provisioning (use the same pinned HAL checkout):

```sh
python3 deviceapp/electron/balena/camera/intel/add-rear-config.py \
  /path/to/ipu6-camera-hal/config/linux/ipu6ep \
  /path/to/extracted-dell-driver/Drivers/x64 \
  ./omat-intel-camera/config
```

The generator verifies the Dell rear AIQB hash and retains Intel's full-sensor
geometry. It uses 3280 active pixels rather than the old profile's padded 3296,
and changes the processing graph output to NV12 to match buffer allocation.
The kernel still handles DMA stride alignment. A separate EEPROM calibration
provider is not present; the complete module-specific Dell AIQB is used.

Copy the generated directory to the target container, then run:

```sh
node /app/balena/prepare-intel-camera.cjs /tmp/omat-intel-camera /data/hardware/intel-camera
```

This refuses an existing destination and verifies all copied files. Boot checks
the tablet identity, kernel and file hashes before linking the package at
`/opt/omat-intel-camera`. The newer C/C++ and GStreamer libraries run through a
private dynamic loader only in the camera subprocess. They do not replace
Electron's libraries or the container's base system. Package copyright notices
and the Intel library licences accompany the runtime.

`0002-hal-gbrg10.patch` fixes two missing unpacked-GBRG10 stride cases and
initializes optional CMC fields for older tuning profiles. Without the stride
fixes the Intel pipeline rejects the source or aborts on DMA alignment. The
missing optional media-format field defaults explicitly to limited-range BT.709;
the source caps, YUYV conversion and virtual camera metadata use that same
colour space and range, avoiding mismatched black/white levels in Chromium. The
Linux graph connects Intel's existing RGB-IR nodes using the Dell geometry;
the sensor retains its 2592 × 1944 readout, the ISP retains full Bayer dimensions
after infrared separation, then scales/crops to 1920 × 1080. This is not an
upscaled 720p software-ISP image.

The front sensor is a combined RGB/IR device. The colour stream is used here;
the separate 640 × 480 infrared output is not selected. Dell specifies
[1920 × 1080 at 30 fps for colour video](https://www.dell.com/support/manuals/en-ae/latitude-13-7320-detachable-laptop/latitude_7320_ss/camera?guid=guid-8b7bed5e-0faa-43bd-8f48-29cdbb1cf5a1&lang=en-us).

The tested host already supplies `intel/ipu/ipu6_fw.bin.xz` through Balena's
firmware mount and supports XZ firmware loading. The matching firmware must be
available on a fresh device as well. Software image processing uses the host's
`/dev/udmabuf` allocator; this kernel enables `CONFIG_UDMABUF`.

## Startup and demand

`camera-modules.cjs` validates the whole bundle before inserting any module.
Power providers load first, then IPU6/ISYS, then the sensor. Loading the sensor
before IPU6 creates its firmware-node graph makes the initial probe fail;
correct ordering avoids a manual bind on subsequent boots. The loader verifies
both the IPU6 and sensor bindings. It never removes modules in use.

The startup script creates media nodes from `/sys/bus/media/devices`, V4L2
nodes from `/sys/class/video4linux`, and the udmabuf node from its actual sysfs
major/minor. No device numbers are guessed. The optional camera service cannot
prevent the kiosk or offline Wi-Fi setup from starting.

`camera-service.cjs` sets the loopback's fixed YUYV format and keeps a black
placeholder stream for browser enumeration. It scans container process file
descriptors once a second, excluding its producer, and starts the selected ISP when
a reader appears. Two seconds without readers returns to the placeholder;
the physical sensor then suspends. Repeated producer failures stop the service.
No frames, photographs, microphone recordings or network destinations are
written by this service.

With Debian's GStreamer 1.22, its mmap V4L2 sink causes repeated-buffer errors
in the capture source, and its rw sink waits before the first write. The
pipeline therefore writes complete raw frames to the checked loopback character
device with `filesink` after explicit V4L2 format setup. It uses the driver's
normal write path. The camera-name backslash is escaped for GStreamer's parser.

## Software fallback image quality

The front sensor combines visible-light and infrared pixels. The local
`camera/0001-colour-exposure.patch` corrects a bit-depth mismatch in the pinned
software ISP: unpacked 10/12-bit colour sums were passed to white balance while
its black-level subtraction expected 8-bit statistics. Scaling once after each
line preserves fractional precision and substantially reduces the green cast.

The Dell tuning uses a linear-light mean target of 0.22 and a 99.9th-percentile
highlight target of 0.72. The highlight histogram meters the strongest channel
after predicted white-balance amplification, so a weak red/blue channel cannot
silently clip when its gain is applied. Sensor exposure/gain limits, delays and
10% adjustment steps remain in use; a 6% dead band limits hunting. Tuning files
without `targetMean` retain the upstream exposure algorithm.

For the RGB-IR highlight-rolloff path, a smooth shoulder compresses bright
colour-matrix output above 70% of the linear range before the gamma lookup.
One scale is applied to all three channels to retain their ratios. The source
also uses contrast 1.08, saturation 1.08 and gamma 2.4. These changes affect the
shared camera stream, including the dashboard and hosted application.

White balance and bright transitions improved on the physical tablet, but this
is not equivalent to calibrated Windows-driver image quality. A tone curve
cannot recover detail already clipped at the sensor. Coloured edges, noise and
uneven colour can remain; these do not establish a hardware quality ceiling.
The Windows driver uses additional module-specific image processing. The
pinned upstream checkout does not contain the
measured lens-shading map mentioned in its README, so this build deliberately
installs no borrowed calibration map.

The patch changes the private statistics layout; libcamera and its IPA module
must be built and deployed together. `camera/build-runtime.sh` does this and
runs `camera/test-colour-patch.py` against the actual patched C++ routines before
compiling the complete runtime. Regression cases cover bit depths, black-level
subtraction, fractional precision, white-balance amplification, exposure and
the highlight shoulder. The build explicitly installs OpenSSL for IPA signing.

## Sensor controls and Windows tuning

Exposure and analogue gain are already hardware controls. The simple IPA sends
`V4L2_CID_EXPOSURE` and `V4L2_CID_ANALOGUE_GAIN` to the sensor every frame; the
ov5675 driver writes registers 0x3500 and 0x3508. The loopback webcam's controls
are not the physical sensor controls. On the tested boot, the actual sensor is
`/dev/v4l-subdev8` (`ov5675 16-0036`); discover it by its sysfs name rather than
assuming this number on another boot.

The exposed ranges are exposure 4–2016 lines at the configured frame length,
analogue gain 128–2047 (128 means 1x) and digital gain 1024–4095 (1024 means 1x).
Digital gain is left at unity. During the tested live scene, exposure was 2016,
analogue gain 128 and digital gain 1024. RAW captures with automatic processing
bypassed confirmed that doubling exposure approximately doubles the
black-subtracted sensor signal. Both gain controls also affect the RAW data.
Restoring the original values and the on-demand service was verified.

The installed driver exposes no independent red/blue white-balance controls.
Its digital-gain function writes all three MWB registers equally. Colour gains
are applied by the selected ISP after separating the RGB-IR mosaic. Merely
moving a digital multiplier into the driver does not add dynamic range or
replace infrared separation, lens shading, colour correction and denoising.
Separate sensor-channel register programming has not been validated for this
RGB-IR module and is not enabled.

The official [Dell FFKRK camera package](https://www.dell.com/support/home/en-sg/drivers/driversdetails?driverid=ffkrk)
(60.22000.6.6053, A02) contains matching OV5678 profiles. The 0BF501T3 and YHUE
variants are byte-identical. Its D50 shading tables were decoded and checked
with Intel's own CMC parser, then tested temporarily through the existing ISP.
They brightened the edges but introduced additional colour fringes in the room
scene and reduced direct-pipeline throughput. This standalone D50 correction
is not enabled in the software fallback. The Intel hardware path instead uses
the complete original profile, including its shading calibration and processing
stages together. A uniformly illuminated full-frame white reference would be
needed to measure shading independently of the scene's lighting.

Intel's [Linux IPU6 stack](https://github.com/intel/ipu6-camera-hal) does not ship
an OV5678 profile in its stock Tiger Lake configuration. The additional
provisioning path above supplies the tested adaptation. It uses the full Dell
profile for hardware image processing, including RGB-IR separation, automatic
white balance, colour and shading correction, denoising and detail processing.
Exposure and analogue gain remain actual sensor controls; digital gain stays
at unity in the measured scenes. Fixed-focus optics, sensor clipping and poor
lighting still limit the result.

The camera is stopped when all applications release it; another active call
can keep it running after the dashboard preview closes. The USB-driver reload
button remains specific to USB cameras. The normal preview restart works with
the Dell camera; a host reboot reloads its kernel modules.

## Pinned sources

- [Dell camera project](https://github.com/githomeserver/latitude-7320-camera/tree/cd14a81f3b8ec6f651a90e0ff50fb2383d6e6a7f),
  `cd14a81f3b8ec6f651a90e0ff50fb2383d6e6a7f`.
- [libcamera](https://git.libcamera.org/libcamera/libcamera.git/), v0.7.0,
  `b7854fd07d42168f099b5ce30d1702e0e0875bf5` (LGPL-2.1-or-later).
- [v4l2loopback](https://github.com/v4l2loopback/v4l2loopback/tree/e27cd86c924112ab1fb5e792a7ea43a37ab2903f),
  `e27cd86c924112ab1fb5e792a7ea43a37ab2903f` (GPL-2.0); its driver source
  matches v0.15.4, with additional advertised pixel formats.
- Linux 6.18.6 (GPL-2.0); Balena generic-amd64 8.0.4 kernel headers. Download
  URLs and SHA-256 values are pinned in `camera/build-modules.sh`.

The build recipes retain upstream file copyright and license notices. Test
results and the deployed release are recorded in [TESTING.md](TESTING.md).

## Rear sensor power and autofocus

`ov8856-dell.patch` enables Linux-managed power only for the Dell 7320 ACPI
sensor, obtains its real TPS68470 clock, and supports the secondary reset and
powerdown pins. Runtime PM is enabled before publishing the subdevice so the
IPU bridge can create the lens device; removal avoids disabling already
suspended supplies a second time. `patch-rear-board.py` extends the existing
board data without changing its voltages:

| Consumer | TPS68470 output |
| --- | --- |
| OV8856 `avdd` | ANA, 2.8152 V |
| OV8856 `dvdd` | CORE, 1.2 V |
| OV8856 `dovdd` | VSIO, 1.8006 V, shared with front `avdd` |
| DW9714 `vcc` | VCM, 2.8152 V |
| Rear reset / powerdown | GPIO 9 / GPIO 7, active low |

VIO remains always on. Enabling VSIO is also necessary for the secondary I²C
path. The temporary supply-alias probe modules used during development are
**not** included in the production bundle. The persistent package uses ordinary
regulator consumer mappings and the kernel's reference counting for shared
power. See [TESTING.md](TESTING.md) for actual device results.
