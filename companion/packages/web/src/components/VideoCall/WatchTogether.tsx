import { useCallback, useEffect, useRef, useState } from "react";
import { appsApi } from "ducks/appsApi";
import { devicesApi } from "ducks/devices";
import { CallButton } from "ui/CallButton";
import styles from "./watchTogether.module.scss";

type Media = { id: string; description?: string; caption?: string; contentType: string };
const exercises: Media[] = [
  { id: "exercise-open", description: "Hände öffnen und schließen", contentType: "video/mp4" },
  { id: "exercise-wave", description: "Abwechselnd winken", contentType: "video/mp4" },
  { id: "exercise-tap", description: "Zeigefinger bewegen", contentType: "video/mp4" },
];
type Session = { channel: RTCDataChannel; patientId: string };

export default function WatchTogether({ deviceId, channel, close }: { channel: RTCDataChannel; deviceId: string; close: () => void }) {
  const device = devicesApi.useGetSingleDevicesQuery(deviceId, { refetchOnMountOrArgChange: true });
  const patient = device.currentData?.patient;
  const patientId = typeof patient === "string" ? patient : patient?.id;
  return <section className={styles.media} aria-label="Gemeinsam ansehen" data-sentry-block="">
    <header>
      <strong>Gemeinsam ansehen</strong>
      <CallButton type="button" intent="tool" onClick={close}>Schließen</CallButton>
    </header>
    {device.isFetching ? <p>Sammlung wird geladen …</p> :
      !device.isError && /^[a-f0-9]{24}$/i.test(patientId || "") ?
      <Collection key={patientId} patientId={patientId} channel={channel} /> :
      <p>Für dieses Gerät ist keine Sammlung verfügbar.</p>}
  </section>;
}

function Collection({ patientId, channel }: Session) {
  const media = appsApi.useGetPhotosQuery({ patientId });
  const [selected, select] = useState<Media>();
  const [filter, setFilter] = useState("all");
  if (selected) return <Player item={selected} patientId={patientId} channel={channel} />;
  const items = (media.currentData || []) as Media[];
  const visible = items.filter(item => /^(video|image)\//.test(item.contentType) &&
    (filter === "all" || (item.contentType.startsWith("video/") &&
      (filter === "video" || /^(übung|uebung|bewegung|gymnastik)\b/i.test(item.description?.trim() || "")))));
  return <div className={styles.list}>
    {Object.entries({ all: "Fotos und Videos", video: "Videos", exercise: "Übungen" }).map(([value, name]) =>
      <CallButton type="button" key={value} intent="tool" aria-pressed={filter === value} onClick={() => setFilter(value)}>{name}</CallButton>)}
    {filter === "exercise" && <>
      <p>Gemeinsam im eigenen Tempo mitmachen. Ihr könnt jederzeit pausieren.</p>
      <ul>{exercises.map(item => <li key={item.id}>
        <CallButton type="button" intent="tool" onClick={() => select(item)}>{item.description} · 32 Sek.</CallButton>
      </li>)}</ul>
      <strong>Eigene Übungen</strong>
      <p>Beginne die Beschreibung eines Videos in der Familienpost mit „Übung“.</p>
    </>}
    {media.isLoading ? <p>Beiträge werden geladen …</p> : media.isError ? <p>Sammlung nicht verfügbar.</p>
      : !visible.length ? <p>Noch keine passenden Beiträge.</p> :
      <ul>{visible.map((item, index) => <li key={item.id}>
        <CallButton type="button" intent="tool" onClick={() => select(item)}>
          {item.contentType.startsWith("video/") ? "Video" : "Foto"} {item.description || item.caption || index + 1}
        </CallButton>
      </li>)}</ul>}
  </div>;
}

function Player({ patientId, channel, item }: Session & { item: Media }) {
  const [load] = appsApi.useGetPhotoContentMutation();
  const [url, setUrl] = useState("");
  const [status, setStatus] = useState<"waiting" | "ready" | "failed" | "stopped">("waiting");
  const [playing, setPlaying] = useState(false);
  const player = useRef<HTMLVideoElement>(null);
  const isVideo = item.contentType.startsWith("video/");
  const id = item.id;
  const finished = status === "failed" || status === "stopped";
  useEffect(() => {
    if (finished) return;
    let source = "";
    let disposed = false;
    const timeout = window.setTimeout(() => setStatus(value => value === "waiting" ? "failed" : value), 30000);
    const receive = (event: MessageEvent) => {
      if (typeof event.data !== "string" || event.data.length > 150) return;
      try {
        const data = JSON.parse(event.data);
        if (data.id !== id) return;
        if (data.type === "watch.ready") setStatus(value => value === "waiting" ? "ready" : value);
        if (data.type === "watch.failed") setStatus("failed");
        if (data.type === "watch.stopped") setStatus("stopped");
      } catch { /* Unrelated channel message. */ }
    };
    channel.addEventListener("message", receive);
    const builtin = exercises.some(item => item.id === id);
    const request = builtin ? null : load({ patientId, photoId: id });
    const asset = request ? request.unwrap() : Promise.resolve("/exercises/" + id + ".mp4");
    void asset.then((result: string) => {
      if (disposed) { if (!builtin) URL.revokeObjectURL(result); return; }
      source = result;
      setUrl(source);
      channel.send(JSON.stringify({ type: "watch.open", id }));
    }).catch(() => { if (!disposed) setStatus("failed"); });
    return () => {
      disposed = true;
      channel.removeEventListener("message", receive);
      window.clearTimeout(timeout);
      request?.abort();
      if (source) {
        if (!builtin) URL.revokeObjectURL(source);
        try { channel.send(JSON.stringify({ type: "watch.close", id })); } catch { /* Call closed. */ }
      }
    };
  }, [channel, finished, id, load, patientId]);

  const sync = useCallback(() => {
    const video = player.current;
    if (!video || status !== "ready") return;
    try {
      channel.send(JSON.stringify({ type: "watch.sync", id, seconds: video.currentTime, playing: !video.paused }));
    } catch { setStatus("failed"); }
  }, [channel, id, status]);
  useEffect(() => {
    if (!playing || status !== "ready") return;
    const timer = window.setInterval(sync, 3000);
    return () => window.clearInterval(timer);
  }, [playing, status, sync]);
  if (finished) return <p role="status">{status === "failed"
    ? "Beitrag konnte nicht auf beiden Seiten geladen werden." : "Die gemeinsame Ansicht wurde beendet."}</p>;
  const play = () => { void player.current?.play().catch(() => setStatus("failed")); };
  return <div className={styles.player}>
    {url && (isVideo ?
      <video playsInline src={url} ref={player} onLoadedMetadata={event => { event.currentTarget.volume = 0.35; }}
        onPlay={() => { setPlaying(true); sync(); }} onPause={() => { setPlaying(false); sync(); }}
        onSeeked={sync} onError={() => setStatus("failed")} /> :
      <img src={url} alt={item.description || "Familienfoto"} onError={() => setStatus("failed")} />)}
    {status === "waiting" ? <p role="status">Warte auf das Tablet …</p> : isVideo &&
      <div>
        <CallButton type="button" intent="tool" onClick={() => playing ? player.current?.pause() : play()}>{playing ? "Pause" : "Start"}</CallButton>
        <CallButton type="button" intent="tool" onClick={() => { const video = player.current; if (video) video.currentTime = Math.max(0, video.currentTime - 10); }}>10 Sek. zurück</CallButton>
        <CallButton type="button" intent="tool" onClick={() => { if (player.current) player.current.currentTime = 0; play(); }}>Wiederholen</CallButton>
      </div>}
  </div>;
}
