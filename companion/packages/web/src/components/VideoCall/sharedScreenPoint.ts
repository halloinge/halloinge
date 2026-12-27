export function sharedScreenPoint(
  video: HTMLVideoElement,
  clientX: number,
  clientY: number,
) {
  const rect = video.getBoundingClientRect();
  const sourceWidth = video.videoWidth;
  const sourceHeight = video.videoHeight;
  if (!Number.isFinite(clientX) || !Number.isFinite(clientY) ||
      !sourceWidth || !sourceHeight) return null;
  const scale = Math.min(rect.width / sourceWidth, rect.height / sourceHeight);
  if (!Number.isFinite(scale) || scale <= 0) return null;
  const contentWidth = sourceWidth * scale;
  const contentHeight = sourceHeight * scale;
  const sourceX = (clientX - rect.left - (rect.width - contentWidth) / 2) / scale;
  const sourceY = (clientY - rect.top - (rect.height - contentHeight) / 2) / scale;
  if (sourceX < 0 || sourceX > sourceWidth || sourceY < 0 || sourceY > sourceHeight) return null;
  return {
    x: Math.min(1, Math.max(0, sourceX / sourceWidth)),
    y: Math.min(1, Math.max(0, sourceY / sourceHeight)),
  };
}
