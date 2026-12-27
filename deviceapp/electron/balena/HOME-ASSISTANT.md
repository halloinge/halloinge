# Optional Home Assistant OS VM on the Omat device

The optional installation now runs **Home Assistant OS in a KVM virtual
machine**, including Supervisor and the Home Assistant app/add-on store. The
former Home Assistant Container installation and separate MQTT, Zigbee,
Z-Wave and Matter sidecars have been removed. Install those services inside
Home Assistant when needed.

Nothing is deployed by preparing this option. The default `docker-compose.yml`
and `npm run deploy` remain Omat-only. They add no HA service, disk, downloaded
HAOS image, open port, polling, or local Home Assistant button. The existing
hosted “Zuhause” REST integration continues to work as before.

## Architecture and requirements

`docker-compose.home-assistant.yml` adds an independent `home-assistant-vm`
service and enables the existing native Home Assistant button on `next-pwa`.
QEMU uses hardware acceleration only; it refuses to start without working
`/dev/kvm`. Omat has no startup or health dependency on the VM. The runner does
not change host firmware, load host kernel modules, or reconfigure host network
interfaces. KVM must already be enabled and available on the target BalenaOS.

Supported image architectures are amd64 (HAOS OVA) and arm64 (HAOS generic
aarch64), with UEFI and VirtIO storage/network devices. This does not guarantee
KVM support on every Raspberry Pi or Balena image. Verify it on the actual
host. Prefer an 8 GiB or larger host with SSD storage; defaults allocate 4 GiB
RAM, 2 vCPUs and a 64 GiB virtual disk to HAOS. Startup checks reserve at least
2 GiB of total host RAM for Omat/Balena and require available RAM of the guest
allocation plus 512 MiB. Initial import requires disk capacity plus 2 GiB free
on the data partition (66 GiB by default). The guest disk is sparse, but this
check avoids knowingly overcommitting storage. Other host services can still
consume resources later; monitor storage and RAM when adding apps.

The official HAOS 18.2 bootstrap images are pinned with SHA256 checksums in
`home-assistant/vm/images.json`, downloaded and verified during the VM image
build. No HAOS image is downloaded by the normal kiosk build. The seed is
imported only when `/data/haos.qcow2` does not exist. The separate
`home-assistant-vm:/data` volume holds the guest disk, UEFI variables and stable
MAC address. A lock prevents two VM runners from opening the same installation.
Existing disks are never replaced, shrunk or resized by a Balena update or a
changed `diskGb` option. The initial import uses an atomic rename and can be
retried after interruption.

HAOS, Core, Supervisor and apps update from inside Home Assistant. Balena
updates the QEMU runner independently. The health check checks that the guest
is running through a private QMP socket; it deliberately tolerates Home
Assistant restarts and updates. On service shutdown the runner requests ACPI
power-off and allows 150 seconds before forcing QEMU to stop, within Balena's
180-second grace period. Sudden power loss still needs ordinary backup/recovery
precautions. A guest shutdown is restarted by the service's `restart: always`.

The guest runs the normal HAOS software stack. Running its hypervisor inside
Balena is our custom integration and still requires a real-device acceptance
test; it is not a separately certified Home Assistant installation method.

## Prepare and review (does not deploy)

From the repository root, with Node.js and Docker Compose installed:

```bash
npm run balena:prepare:home-assistant -- /tmp/omat-with-home-assistant-vm
docker compose -f /tmp/omat-with-home-assistant-vm/docker-compose.yml config
```

Use a new absolute directory outside the repository. The command combines the
base and overlay into one Balena v2 Compose file and copies the build contexts,
excluding local environment files and dependencies. It never calls Balena,
starts containers, overwrites existing output, or edits the base Compose file.
Re-run into a new directory after changing source. The old sidecar options are
rejected rather than silently interpreted as VM options.

Optional configuration:

```bash
npm run balena:prepare:home-assistant -- /tmp/omat-with-home-assistant-vm-custom \
  --options deviceapp/electron/balena/home-assistant/options.example.json
```

| JSON option | VM service variable | Default | Meaning |
| --- | --- | --- | --- |
| `memoryMb` | `HAOS_VM_RAM_MB` | `4096` | Guest MiB, 2048–32768 |
| `cpus` | `HAOS_VM_CPUS` | `2` | Guest vCPUs, 2–16, no more than host count |
| `diskGb` | `HAOS_VM_DISK_GB` | `64` | Initial virtual disk GiB, 32–512; existing disks unchanged |
| `network` | `HAOS_VM_NETWORK` | `user` | `user` NAT or an existing `bridge` |
| `bindAddress` | `HAOS_VM_BIND_ADDRESS` | `127.0.0.1` | Host IPv4 on which to forward UI port 8123 |
| `guestPort` | `HAOS_VM_GUEST_PORT` | `80` | HA HTTP port inside the VM; use 8123 for older or explicitly configured installations |
| `bridge` | `HAOS_VM_BRIDGE` | empty | Existing host LAN bridge, required in bridge mode |
| `guestIp` | `HAOS_VM_GUEST_IP` | empty | Reserved guest LAN IPv4, required in bridge mode |
| `usbDevices` | `HAOS_VM_USB_DEVICES` | `[]` / empty | Explicit USB bus/device paths, up to 8 |

Use the preparation options for bridge and USB configuration: changing an env
variable alone cannot grant the associated device mappings or capabilities.

## Networking and hardware

The default uses QEMU user networking (NAT) and forwards only
`127.0.0.1:8123` to guest port 80. Current HAOS uses port 80 and redirects
requests arriving on guest port 8123 there. For an older installation configured
to serve on 8123, set `guestPort` to 8123. The kiosk endpoint stays unchanged.
It works without changing Omat's Wi-Fi or
routes. The guest can access the Internet; the local Omat UI and native entity
client use that loopback address. To administer it from another device, choose
`"bindAddress": "0.0.0.0"` explicitly and open
`http://<Omat-LAN-IP>:8123` in a browser. This exposes the HA login on host
interfaces; no Internet tunnel, TLS termination or reverse proxy is created.
The native Omat UI expects HA HTTP on port 8123; configure external TLS on a
separate proxy if needed.

NAT does **not** give the guest LAN multicast discovery. Some integrations
work with manually configured device addresses, but Matter/Thread and other
mDNS/IPv6-dependent integrations need appropriate LAN networking. Apps also
cannot receive arbitrary inbound LAN ports through this default: for example,
a Mosquitto app can serve HA internally, but LAN MQTT clients need bridge
networking. App UIs that use HA ingress are available through port 8123.

For full LAN access, first provision a suitable Ethernet LAN bridge on the
host as a separate, device-specific setup, then prepare for example:

```json
{
  "network": "bridge",
  "bridge": "br0",
  "guestIp": "192.168.1.90",
  "usbDevices": ["/dev/bus/usb/001/004"]
}
```

The VM runner creates its own TAP, connects it to that existing bridge and
removes only that TAP at shutdown. The preparation command grants `NET_ADMIN`
and maps `/dev/net/tun` only for this mode. It never creates a bridge, moves
physical interfaces, or changes NetworkManager connections. Reserve `guestIp`
in your DHCP server for the VM's persistent MAC, printed in the service log
(and stored in `/data/mac-address`). One setup route is to start in default
NAT mode first to obtain this MAC, then configure the reservation and switch
to the bridge release while preserving the volume. `guestIp` configures the
local UI TCP forwarder, **not** a static IP inside HAOS; DHCP/reservation must
actually deliver that address. Other clients reach HAOS at its own LAN IP.

An ordinary Wi-Fi client connection cannot simply be bridged like Ethernet.
Do not enable bridge mode on a Wi-Fi-only tablet without a validated network
plan. Matter additionally needs working IPv6/multicast and, for Thread devices,
a suitable Thread border router. The store alone does not supply those.

USB devices are exclusively assigned by explicit `/dev/bus/usb/BBB/DDD` paths
and individual device mappings. USB Zigbee/Z-Wave radios can then be used by
HAOS integrations/apps. Nothing automatically captures the tablet's camera,
audio, Bluetooth or other USB devices. Bus/device addresses can change after
replugging or rebooting; verify and regenerate mappings when that happens.
There is no automatic USB hotplug rebinding or whole-bus passthrough.

## Omat UI and optional device controls

Only a Balena kiosk with `ENABLE_HOME_ASSISTANT=true` exposes the optional
Electron bridge. The existing menu position opens **Home Assistant** at the
fixed local URL in a sandboxed native view, with **Zurück**, retry feedback and
persistent login. Calls, medication prompts and other priority overlays hide
that view. Both the updated hosted frontend and opt-in kiosk image are required
for the button; browsers and ordinary kiosks keep their previous behavior.

The guest receives no Omat preload or native controls. External popups,
permissions and navigation outside the fixed origin are blocked. Use a normal
browser for external OAuth, backup downloads, and other administration that
needs those browser features. Complete HA onboarding there or in the kiosk.

The **Omat-Steuerung** view and voice/entity controls can optionally use
`LOCAL_HOME_ASSISTANT_TOKEN` and `LOCAL_HOME_ASSISTANT_ENTITIES` on `next-pwa`.
The entities variable is a comma-separated allowlist, for example
`light.living_room,sensor.temperature`. Leave
them unset to use only the full HA UI. The local token stays in Electron's main
process; it is not sent to the hosted Omat server or renderer. The separate
hosted integration continues to use its existing server configuration.

## Later deployment, backups and removal

Use a dedicated opt-in fleet or explicitly selected local-mode test device.
A Balena release's service list applies to its fleet; a device environment
variable cannot prevent VM installation if the device follows that release.
Do not use the optional release in a mixed fleet. Balena does not support
modern Compose profiles, so this uses a separate prepared source directory.
Only when deployment is intended:

```bash
balena push <opt-in-fleet-or-local-device-ip> --source /tmp/omat-with-home-assistant-vm
```

Create backups through Home Assistant and export them off the device. A
Balena rollback does not roll back the guest disk or HAOS updates. Returning
to an Omat-only release removes the VM service; also remove any
`ENABLE_HOME_ASSISTANT=true` override. Setting the flag to false only hides
the UI. Neither the preparation script nor runner deletes persistent volumes.
Fleet moves/reprovisioning can lose data, so export backups first.

If an older Container installation was actually used, back it up before
switching and restore through HA onboarding. Its `home-assistant-config`
volume is not imported or deleted automatically; the VM uses a different
volume. Restore any separately managed service data explicitly.

Before rollout, validate KVM on the target, cold boot and onboarding, Supervisor
and store, guest reboot/update, persistent login/data, graceful Balena restart,
Omat return/priority overlays, resource usage and each required LAN/USB
integration. VM image builds and automated tests do not replace these hardware
checks. No target-device deployment is performed by this implementation.

References: [Home Assistant KVM installation](https://www.home-assistant.io/installation/linux/),
[official HAOS images](https://github.com/home-assistant/operating-system/releases/tag/18.2),
[Balena virtualization example](https://github.com/balena-io-experimental/balena-virt),
[QEMU networking](https://www.qemu.org/docs/master/system/invocation.html),
[Matter requirements](https://www.home-assistant.io/integrations/matter/).
