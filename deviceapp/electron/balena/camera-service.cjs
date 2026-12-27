// Dell's raw IPU6 nodes need an ISP before Chromium can use them as a webcam.
// Keep a cheap placeholder producer for enumeration and start the sensor only
// while another process holds the loopback device. No frames are stored here.
const fs = require("node:fs/promises");
const { spawn, execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { once } = require("node:events");
const intel = require("./camera-intel.cjs");
const CAMERAS = {
  front: { device: "/dev/video100", acpi: "OVTI5678:00", driver: "ov5675", label: "OMAT Frontkamera", source: "ov5675-uf" },
  rear: { device: "/dev/video101", acpi: "OVTI8856:00", driver: "ov8856", label: "OMAT Rückkamera", source: "ov8856-uf" },
};
const DEVICE = CAMERAS.front.device;
const PREFIX = "/opt/omat-camera";
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

function pipeline(real, backend = "software", camera = CAMERAS.front) {
  const DEVICE = camera.device;
  if (camera === CAMERAS.rear && backend !== "intel") throw new Error("The rear camera requires its Intel ISP profile.");
  if (backend === "intel") return real
    ? ["-q", "-e", "icamerasrc", `device-name=${camera.source}`, "buffer-count=7", "color-range=reduced", "!", "video/x-raw,format=NV12,width=1920,height=1080,framerate=30/1,colorimetry=bt709", "!", "videoconvert", "!", "video/x-raw,format=YUY2,colorimetry=bt709", "!", "filesink", `location=${DEVICE}`]
    : ["-q", "-e", "videotestsrc", "is-live=true", "pattern=black", "!", "video/x-raw,format=YUY2,width=1920,height=1080,framerate=30/1,colorimetry=bt709", "!", "filesink", `location=${DEVICE}`];
  return real
    ? ["-q", "-e", "libcamerasrc", "camera-name=\\\\_SB_.PC00.LNK0", "contrast=1.08", "saturation=1.08", "gamma=2.4", "!", "video/x-raw,width=1280,height=720", "!", "videoconvert", "!", "video/x-raw,format=YUY2", "!", "filesink", `location=${DEVICE}`]
    : ["-q", "-e", "videotestsrc", "is-live=true", "pattern=black", "!", "video/x-raw,format=YUY2,width=1280,height=720,framerate=30/1", "!", "filesink", `location=${DEVICE}`];
}

async function consumers(producerPid, { readdir = fs.readdir, readlink = fs.readlink, device = DEVICE } = {}) {
  const pids = (await readdir("/proc")).filter(pid => /^\d+$/.test(pid) && Number(pid) !== producerPid);
  const matches = await Promise.all(pids.map(async pid => {
    const directory = `/proc/${pid}/fd`;
    const fds = await readdir(directory).catch(() => []);
    const links = await Promise.all(fds.map(fd => readlink(`${directory}/${fd}`).catch(() => "")));
    return links.includes(device);
  }));
  return matches.some(Boolean);
}

async function runCamera(camera) {
  const DEVICE = camera.device;
  // A missing/failed optional bundle must not advertise a permanent black camera.
  const [sensor, ipu, loopback] = await Promise.all([
    fs.readlink(`/sys/bus/i2c/devices/i2c-${camera.acpi}/driver`),
    fs.readlink("/sys/bus/pci/devices/0000:00:05.0/driver"),
    fs.readFile(`/sys/class/video4linux/${DEVICE.split("/").at(-1)}/name`, "utf8"),
  ]);
  if (!sensor.endsWith(`/${camera.driver}`) || !ipu.endsWith("/intel-ipu6") || loopback.trim() !== camera.label) throw new Error("Expected Dell camera and loopback are not ready.");
  if (!(await fs.lstat(DEVICE)).isCharacterDevice()) throw new Error("Loopback path is not a character device.");
  let backend = "software";
  try { if (await intel.activate()) backend = "intel"; }
  catch (error) { console.warn(`[camera] Intel ISP unavailable: ${error.message}; using the software fallback.`); }
  if (camera === CAMERAS.rear && backend !== "intel") throw new Error("Rear camera ISP unavailable.");
  if (backend === "software") await fs.access(`${PREFIX}/lib/libcamera.so.0.7`);
  const size = backend === "intel" ? "width=1920,height=1080" : "width=1280,height=720";
  // Match the ISP output, GStreamer conversion and Chromium's YUV decoding.
  const colour = backend === "intel" ? ",colorspace=rec709,xfer=709,ycbcr=709,quantization=lim-range" : "";
  // GStreamer 1.22's mmap sink reuses buffers which its capture source rejects;
  // its rw sink waits for stream-on before the first write. Set a fixed format
  // explicitly, then filesink uses v4l2loopback's ordinary write() frame path.
  await promisify(execFile)("v4l2-ctl", ["-d", DEVICE,
    `--set-fmt-video-out=${size},pixelformat=YUYV${colour}`, "--set-output-parm=30"], { timeout: 5000 });
  const env = {
    ...process.env,
    LD_LIBRARY_PATH: `${PREFIX}/lib`,
    GST_PLUGIN_PATH: `${PREFIX}/lib/gstreamer-1.0`,
    LIBCAMERA_RGBIR: "1", LIBCAMERA_SOFTISP_MODE: "cpu",
    RGBIR_IRSUB: "1.0", RGBIR_IRSUB_ADAPT: "1", RGBIR_SHARPNESS: "0.0",
    RGBIR_DENOISE: "0.35", RGBIR_DENOISE_THR: "40", RGBIR_CHROMA_BLUR: "1", RGBIR_CCM_HIGHLIGHT: "0.85",
  };
  let child, real = false, stopping = false, lastConsumer = 0, failures = 0;
  async function stopProducer() {
    const current = child;
    child = undefined;
    if (!current || current.exitCode !== null || current.signalCode !== null) return;
    const exited = once(current, "exit");
    current.kill("SIGINT");
    await Promise.race([exited, delay(backend === "intel" ? 7000 : 1500)]);
    if (current.exitCode === null && current.signalCode === null) {
      current.kill("SIGKILL");
      await exited;
    }
  }
  async function startProducer(next) {
    await stopProducer();
    if (stopping) return;
    real = next;
    const command = backend === "intel" ? intel.launch(pipeline(real, backend, camera)) : { command: "gst-launch-1.0", args: pipeline(real), env };
    child = spawn(command.command, command.args, { env: command.env, stdio: ["ignore", "ignore", "inherit"] });
    child.on("error", error => console.error(`[camera] Producer failed: ${error.message}`));
    console.info(`[camera] ${camera.label} ${real ? "active" : "idle"} (${backend}, ${size}).`);
  }
  const stop = () => { stopping = true; };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
  try {
    await startProducer(false);
    while (!stopping) {
      await delay(1000);
      if (stopping) break;
      if (!child?.pid || child.exitCode !== null || child.signalCode !== null) {
        if (++failures > 3) throw new Error("Camera producer repeatedly failed; stopping the camera service.");
        await startProducer(false);
        continue;
      }
      const watching = await consumers(child.pid, { device: DEVICE });
      if (watching) {
        lastConsumer = Date.now();
        if (!real) await startProducer(true);
      } else if (real && Date.now() - lastConsumer >= 2000) {
        await startProducer(false);
      }
    }
  } finally {
    await stopProducer();
    process.off("SIGTERM", stop);
    process.off("SIGINT", stop);
  }
}

async function main() {
  const cameras = [CAMERAS.front];
  try {
    // Old front-only bundles remain valid. Advertise the rear camera only when
    // its complete verified profile and sensor driver are available.
    if (await intel.hasRearProfile() &&
        (await fs.readlink("/sys/bus/i2c/devices/i2c-OVTI8856:00/driver")).endsWith("/ov8856")) cameras.push(CAMERAS.rear);
  } catch (error) { console.warn(`[camera] Rear camera unavailable: ${error.message}`); }
  await Promise.all(cameras.map(camera => runCamera(camera).catch(error => {
    console.error(`[camera] ${camera.label}: ${error.message}`);
    process.exitCode = 1;
  })));
}

if (require.main === module) main().catch(error => { console.error(`[camera] ${error.message}`); process.exitCode = 1; });
module.exports = { CAMERAS, pipeline, consumers };
