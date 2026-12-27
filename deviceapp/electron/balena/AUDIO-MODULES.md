# Dell SoundWire module bundle

The test tablet is a Dell Latitude 7320 Detachable, balenaOS 8.0.4,
`6.18.6-yocto-standard`, amd64. Its stock kernel does not enable SOF.
The previously deployed avatar-base image had compiled the matching sound
modules, but inserted HDA common before its codec dependency and generic before
common. Loading those modules in dependency order made the card, speaker,
headset and SoundWire microphone available on 2026-09-07. Debian's existing
ALSA UCM configuration then exposed these devices to PulseAudio, without
hardcoded mixer values or a replacement `asound.conf`.

`audio-modules.cjs` optionally loads `/data/hardware/audio/manifest.json` before
udev, device-node creation and PulseAudio. The bundle is device provisioning
data in the persistent `settings` volume, not part of a portable ARM64 image.
It contains 43 modules on the test tablet. The loader checks the exact Dell
model, CPU architecture, running kernel, each module's vermagic and SHA-256
before inserting anything. Dependencies are resolved recursively; modules
already active are retained and dependencies provided by balenaOS use its
module index. It never overwrites host modules, forces module removal, changes
the kernel command line, downloads sources, or compiles during boot.

To provision a **previously compiled and verified module tree for the target's
exact kernel**, copy that tree into the container, install `binutils` for its
`nm` tool during provisioning, and run there:

```sh
mkdir -p /data/hardware
node /app/balena/prepare-audio-modules.cjs /tmp/compiled-modules /data/hardware/audio
```

The preparation command refuses an existing destination. Retain the previous
bundle separately before provisioning a replacement for an OS update. Both
the source tree and generated bundle are trusted administrator inputs; the
hashes detect corruption, not authorship. Kernel version and model checks do
not substitute for validating how the input modules were built.

The upstream modules were built in separate kernel subdirectories with modpost
warnings enabled, so their declared dependencies omit some SoundWire/regmap
providers. Preparation therefore also resolves undefined ELF symbols against
the modules' exported symbol tables. `nm` is only needed during preparation;
the boot loader uses the resulting complete manifest without build tools.
Both SDCA codec variants (RT711/RT715, including the RT714 microphone alias) are
explicit module roots because ACPI device IDs, rather than ELF imports, select
them. Without these variants the sound card remains deferred during boot.

The test tablet's original firmware/topology is retained in Balena's existing
`extra-firmware` volume. Required files include `intel/sof/sof-tgl.ri` and
`intel/sof-tplg/sof-tgl-rt711-l0-rt1316-l1-mono-rt714-l3.tplg`, from the prior
SOF 2.2.6 installation. A fresh tablet needs compatible firmware and a validated
module build provisioned separately. Do not copy this bundle to a different
model/kernel. Missing or incompatible bundles leave the kiosk and Wi-Fi setup
available and log the audio limitation.

The audio bundle does not supply Intel IPU6 camera support. The separate
[Dell camera package](CAMERA.md) adds matching camera modules and RGB-IR image
processing; the stock kernel disables `CONFIG_VIDEO_INTEL_IPU6` and
`CONFIG_IPU_BRIDGE`.

References: [avatar-base](https://github.com/smarthomeagentur/avatar-base/tree/d03181faa9fcb338785595f9e08b4c08fa4eeae5),
[Balena kernel modules](https://blog.balena.io/building-out-of-tree-linux-kernel-modules/).

