# Memory diagnostics in the companion app

The Electron main process samples `/dev/shm`, system RAM (Linux `MemAvailable`),
Electron working-set memory and process count once per minute. Sampling does not
require a working renderer or an open companion app. Unsupported measurements are
reported as unavailable, never as zero.

The last 48 hours (at most 2,881 samples) are kept in memory and written atomically
every five minutes to `memory-history.json` in Electron's existing user-data
folder (`/data/electron` on Balena). A sudden shutdown may lose the last five
minutes. Each Electron start gets a new session identifier. No page contents,
process arguments, credentials or patient data are collected.

The existing authorized `diagnostics:get` IPC and companion state channel carry
at most 289 ten-minute snapshots, including the latest measurement. The companion
API already relays this state under existing device/patient authorization; no
new public endpoint or permission is required. While the renderer or connection
is down, local collection continues but the remote display is stale. History is
sent again after reconnection. History is not stored on the companion server.

Under **Gerätediagnose**, the companion app offers 6/24/48-hour charts, current
values, a table and a CSV export of the transmitted ten-minute snapshots. Gaps
and Electron restarts break chart lines and trend comparisons. A shared-memory
utilization of at least 85% produces a pressure warning. A growth hint requires
at least two hours of continuous samples from one session, more than 64 MiB
increase between the first/last quarter averages, and increases in at least 70%
of successive samples (up to six hours considered). This heuristic neither
proves nor excludes a leak. Summed Electron RSS can double-count shared pages.

Deploy the Electron kiosk, hosted device frontend and companion frontend together
to enable the complete feature. Older devices show an unavailable explanation.
For validation, first record idle use, then repeat identical camera/call/menu
cycles and compare the baseline after closing each feature. Do not infer a leak
from a one-time warm-up or from total system RAM alone.

Graphics memory is collected through Linux DRM `mem_info_vram_used` and
`mem_info_vram_total` counters (bytes), summed only when every DRM card exposes
valid counters. The companion shows used, available (total minus used), and total
VRAM. Unsupported drivers and older devices show unavailable, never zero.
See the [kernel counter documentation](https://docs.kernel.org/gpu/amdgpu/driver-misc.html).

`CmaTotal` and `CmaFree` from `/proc/meminfo` are also collected (KiB converted to
bytes) and displayed separately as the shared graphics/camera buffer pool. CMA
usage is not total GPU usage: other allocations can use the pool and GPU memory
can live outside it. In particular, a Raspberry Pi with shared RAM must not show
CMA or `/dev/shm` as dedicated VRAM. See the
[Raspberry Pi camera memory documentation](https://www.raspberrypi.com/documentation/computers/legacy_config_txt.html).
Both optional counter pairs are included in CSV exports and tolerate old history
files. The Electron kiosk and both frontends need updating to carry these fields.
