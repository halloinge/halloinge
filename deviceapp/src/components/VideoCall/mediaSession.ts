export const VIDEO_CALL_PAUSE_CAMERA_EVENT =
  "avatarmediki:video-call-pause-camera";
export const VIDEO_CALL_RESUME_CAMERA_EVENT =
  "avatarmediki:video-call-resume-camera";

export type PauseCameraEventDetail = {
  claimed: boolean;
  complete: () => void;
};

export async function pauseBackgroundCamera() {
  await new Promise<void>((resolve) => {
    let finished = false;
    const complete = () => {
      if (finished) return;
      finished = true;
      window.clearTimeout(timeoutId);
      resolve();
    };
    const detail: PauseCameraEventDetail = {
      claimed: false,
      complete,
    };
    const timeoutId = window.setTimeout(complete, 2000);

    window.dispatchEvent(
      new CustomEvent<PauseCameraEventDetail>(VIDEO_CALL_PAUSE_CAMERA_EVENT, {
        detail,
      }),
    );

    if (!detail.claimed) complete();
  });
}

export function resumeBackgroundCamera() {
  window.dispatchEvent(new Event(VIDEO_CALL_RESUME_CAMERA_EVENT));
}
