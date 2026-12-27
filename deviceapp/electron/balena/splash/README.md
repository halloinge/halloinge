# Omat boot splash

`omat-boot.png` is the white Omat logo on an opaque black background. The
1920 × 1280 canvas matches the Dell Latitude 7320 Detachable's internal 3:2
display. `omat-boot.svg` is the editable, font-independent source. Its device
symbol, Arial Bold outlines and spacing reproduce the Omat website logo shown
in the supplied reference.

The boot splash belongs to **balenaOS**, before the kiosk container starts.
Set `BALENA_HOST_SPLASH_IMAGE` as a fleet/device **configuration variable**;
putting it in the service's Compose environment does not configure the host.
No application release or image rebuild is needed for this change.

## Apply

From the repository root, with an authenticated Balena CLI, replace the fleet
slug below with the intended target. Applying the configuration can
automatically reboot its devices. A device-specific splash variable takes
precedence over the fleet setting; inspect existing overrides first.

```bash
balena env list --fleet your-org/your-fleet --config
```

```bash
node - your-org/your-fleet <<'NODE'
const { readFileSync } = require('node:fs');
const { spawnSync } = require('node:child_process');
const png = readFileSync('deviceapp/electron/balena/splash/omat-boot.png');
const result = spawnSync('balena', [
  'env', 'set', 'BALENA_HOST_SPLASH_IMAGE',
  '--fleet', process.argv[2], '--quiet',
], {
  stdio: 'inherit',
  env: { ...process.env, BALENA_HOST_SPLASH_IMAGE: `data:image/png;base64,${png.toString('base64')}` },
});
if (result.error) throw result.error;
process.exit(result.status ?? 1);
NODE
```

For a single device, use `--device` and its UUID instead of `--fleet` and the
fleet slug. After the supervisor applies the setting, compare the SHA-256 of
the local PNG with `/mnt/boot/splash/balena-logo.png` on the host. Verify that
the device reconnects and the kiosk is healthy after any reboot.

## Regenerate and other displays

```bash
rsvg-convert deviceapp/electron/balena/splash/omat-boot.svg \
  -o deviceapp/electron/balena/splash/omat-boot.png
```

Balena's Plymouth theme fits the complete PNG into the display and paints
uncovered space white. For a display with a different aspect ratio, change the
SVG canvas and recenter the logo before rendering its PNG; do not stretch the
logo. For 1920 × 1080, set the SVG height/viewBox/background height to `1080`
and the group's translation to `translate(502 425)`. The image must have an
opaque black background, including every edge.

References: [Balena configuration variables](https://docs.balena.io/reference/supervisor/configuration-list/generic-amd64),
[supervisor splash backend](https://github.com/balena-os/balena-supervisor/blob/master/src/config/backends/splash-image.ts),
[Plymouth scaling](https://github.com/balena-os/meta-balena/blob/master/meta-balena-common/recipes-core/plymouth/plymouth-balena-theme/balena.script).
