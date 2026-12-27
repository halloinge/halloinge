/** Track actual camera streams across features, including overlapping requests. */
export function createCameraActivity() {
  const tracks = new Set<MediaStreamTrack>();
  const listeners = new Set<() => void>();
  let active = false;
  let timer: ReturnType<typeof setInterval> | undefined;

  const refresh = () => {
    for (const track of tracks) {
      if (track.readyState === "ended") {
        track.removeEventListener("ended", refresh);
        tracks.delete(track);
      }
    }
    const next = tracks.size > 0;
    if (next !== active) {
      active = next;
      listeners.forEach(listener => listener());
    }
  };

  return {
    track(stream: MediaStream) {
      for (const track of stream.getVideoTracks()) {
        if (track.readyState === "live" && !tracks.has(track)) {
          tracks.add(track);
          track.addEventListener("ended", refresh);
        }
      }
      refresh();
      return stream;
    },
    getSnapshot: () => active,
    subscribe(listener: () => void) {
      listeners.add(listener);
      refresh();
      // MediaStreamTrack.stop() does not fire an ended event. Also detect stops
      // performed by existing feature cleanup without changing their ownership.
      timer ??= setInterval(refresh, 250);
      return () => {
        listeners.delete(listener);
        if (!listeners.size) {
          clearInterval(timer);
          timer = undefined;
        }
      };
    },
  };
}

export const cameraActivity = createCameraActivity();

export async function getCameraUserMedia(constraints: MediaStreamConstraints) {
  const stream = await navigator.mediaDevices.getUserMedia(constraints);
  return cameraActivity.track(stream);
}
