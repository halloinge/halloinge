export type Point = { x: number; y: number };

export function point(x: number, y: number): Point {
  return { x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) };
}

// Rasterize locally before upload. This also strips location and camera metadata.
export async function storyImage(file: File, map: boolean) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 12 * 1024 * 1024) throw new Error();
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const scale = Math.min(1200 / bitmap.width, 960 / bitmap.height, 1);
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.width = map ? 1200 : width;
    canvas.height = map ? 960 : height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error();
    context.fillStyle = '#edece5';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
    const data = canvas.toDataURL('image/jpeg', .8);
    if (data.length > 1500000) throw new Error();
    return data;
  } finally { bitmap.close(); }
}
