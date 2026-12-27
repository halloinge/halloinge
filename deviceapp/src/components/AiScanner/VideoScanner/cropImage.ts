export interface Box {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export const cropFromImage = (
  image: CanvasImageSource,
  box: Box,
  padding: number = 30 // Optional padding parameter
): string => {
  const { x1, y1, x2, y2 } = box;

  // Determine source image dimensions
  let imgWidth: number, imgHeight: number;
  if (image instanceof HTMLImageElement) {
    imgWidth = image.naturalWidth;
    imgHeight = image.naturalHeight;
  } else if (image instanceof HTMLVideoElement) {
    imgWidth = image.videoWidth;
    imgHeight = image.videoHeight;
  } else {
    imgWidth = (image as any).width;
    imgHeight = (image as any).height;
  }

  // Adjust dimensions and position based on padding, clamped to image boundaries
  const paddedX1 = Math.max(0, x1 - padding);
  const paddedY1 = Math.max(0, y1 - padding);
  const paddedX2 = Math.min(imgWidth, x2 + padding);
  const paddedY2 = Math.min(imgHeight, y2 + padding);
  const paddedWidth = paddedX2 - paddedX1;
  const paddedHeight = paddedY2 - paddedY1;

  const canvas = document.createElement("canvas");
  canvas.width = paddedWidth;
  canvas.height = paddedHeight;

  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not get 2D context");
  ctx.drawImage(
    image,
    paddedX1,
    paddedY1,
    paddedWidth,
    paddedHeight,
    0,
    0,
    paddedWidth,
    paddedHeight
  );

  return canvas.toDataURL("image/jpeg");
};

export const loadImage = (src: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
