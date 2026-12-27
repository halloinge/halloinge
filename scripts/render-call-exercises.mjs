// From the repository root, run FFMPEG=/path/to/ffmpeg node scripts/render-call-exercises.mjs.
// Both peers play the same silent MP4 locally. No media or external links cross the call channel.
import { createRequire } from "node:module";
import { copyFile, mkdir } from "node:fs/promises";
import { spawn } from "node:child_process";
import { once } from "node:events";
const sharp = createRequire(new URL("../companion/package.json", import.meta.url))("sharp");
const dirs = ["deviceapp/public/exercises", "companion/packages/web/public/exercises"];
for (const dir of dirs) await mkdir(dir, { recursive: true });

const exercises = {
  open: ["Hände öffnen und schließen", "Hände öffnen", "Finger locker einrollen"],
  wave: ["Abwechselnd winken", "Links winken", "Rechts winken"],
  tap: ["Finger bewegen", "Zeigefinger anheben", "Zeigefinger senken"],
};
const fps = 20;
const seconds = 32;
function hand(x, sign, t, kind) {
  const phase = (1 - Math.cos(Math.PI * t / 4)) / 2;
  const wave = kind === "wave" ? 9 * Math.sin(t * Math.PI) * (sign === 1 ? 1 - phase : phase) : 0;
  let fingers = "";
  for (const [i, length] of [74, 94, 103, 90].entries()) {
    const bend = kind === "open" || (kind === "tap" && i === 3) ? phase : 0;
    const dx = (i - 1.5) * 32;
    const tip = -83 - length * (1 - 1.34 * bend);
    const color = kind === "tap" && i === 3 ? "#ffb249" : "#ffd3a6";
    fingers += `<g transform="translate(${dx},0) rotate(${(i-1.6)*6*(1-bend)},0,-83)">
      <path d="M0 -77 V${tip}" stroke="#142f51" stroke-width="33"/>
      <path d="M0 -77 V${tip}" stroke="${color}" stroke-width="26"/>
      <path d="M-7 ${tip+17} h14" stroke="#ad6353" stroke-width="2.5" opacity="${1-bend}"/>
    </g>`;
  }
  return `<g transform="translate(${x},351) scale(${sign},1) rotate(${wave})" stroke-linecap="round">
    <path d="M-42 70 L-41 0 Q-69 -20 -64 -90 L64 -90 L63 -52 Q89 -111 105 -86 Q115 -78 98 -55 L70 0 Q60 17 42 21 V70Z" fill="#ffd3a6" stroke="#142f51" stroke-width="5"/>
    ${fingers}
    <path d="M-35 -24 Q-10 -36 21 -20 M55 -40 Q24 -33 27 4" stroke="#ad6353" fill="none" stroke-width="4"/>
    <rect x="-53" y="33" width="104" height="48" rx="14" fill="#288f93"/>
  </g>`;
}
function frame(kind, t) {
  const [title, a, b] = exercises[kind];
  const cue = kind === "wave" ? (t % 8 < 4 ? a : b) : ((t + 2) % 8 < 4 ? a : b);
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540">
    <rect width="960" height="540" fill="#f3f8ff"/>
    <g font-family="Arial,sans-serif" fill="#142f51" font-weight="bold" text-anchor="middle">
      <text x="480" y="59" font-size="41">${title}</text>
      <text x="480" y="105" font-size="28" font-weight="normal">Im eigenen Tempo · jederzeit pausieren</text>
      ${hand(258,1,t,kind)}${hand(702,-1,t,kind)}
      <text x="480" y="491" font-size="43">${cue}</text>
    </g>
    <rect y="524" width="${960*t/seconds}" height="16" fill="#177876"/>
  </svg>`);
}
for (const kind of Object.keys(exercises)) {
  const filename = "/exercise-" + kind + ".mp4";
  const proc = spawn(process.env.FFMPEG || "ffmpeg", ["-loglevel","error","-y","-f","image2pipe","-vcodec","png","-r",String(fps),"-i","pipe:0","-an","-c:v","libx264","-pix_fmt","yuv420p","-crf","20","-movflags","+faststart",dirs[0]+filename], { stdio: ["pipe","ignore","inherit"] });
  const result = once(proc, "exit");
  for (let n = 0; n < seconds * fps; n++) {
    const png = await sharp(frame(kind, n/fps)).png({ compressionLevel: 1 }).toBuffer();
    if (!proc.stdin.write(png)) await once(proc.stdin, "drain");
  }
  proc.stdin.end();
  if ((await result)[0]) throw new Error("Encoding failed");
  await copyFile(dirs[0]+filename,dirs[1]+filename);
  console.log(filename);
}
