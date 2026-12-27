type FrameCandidate = {
  frameIndex: number;
  relevance: number;
};

export type SelectedEvidenceFrame = FrameCandidate & {
  quality: number;
  selectionReason?: string;
};

type FrameMetrics = {
  quality: number;
  signature: number[];
};

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () =>
      reject(new Error("Evidence frame could not be decoded"));
    image.src = dataUrl;
  });
}

async function frameMetrics(dataUrl: string): Promise<FrameMetrics> {
  const image = await loadImage(dataUrl);
  const width = 48;
  const height = 36;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return { quality: 0, signature: [] };

  context.drawImage(image, 0, 0, width, height);
  const pixels = context.getImageData(0, 0, width, height).data;
  const gray = new Float32Array(width * height);
  let brightness = 0;
  for (let index = 0; index < gray.length; index += 1) {
    const offset = index * 4;
    const value =
      pixels[offset] * 0.299 +
      pixels[offset + 1] * 0.587 +
      pixels[offset + 2] * 0.114;
    gray[index] = value;
    brightness += value;
  }
  brightness /= gray.length;

  let edgeEnergy = 0;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const index = y * width + x;
      const horizontal = Math.abs(gray[index + 1] - gray[index - 1]);
      const vertical = Math.abs(gray[index + width] - gray[index - width]);
      edgeEnergy += horizontal + vertical;
    }
  }
  edgeEnergy /= (width - 2) * (height - 2) * 2;

  const exposure = 1 - clamp(Math.abs(brightness - 128) / 128, 0, 1);
  const sharpness = clamp(edgeEnergy / 30, 0, 1);
  const signature: number[] = [];
  for (let blockY = 0; blockY < 3; blockY += 1) {
    for (let blockX = 0; blockX < 4; blockX += 1) {
      let total = 0;
      let count = 0;
      for (
        let y = Math.floor((blockY * height) / 3);
        y < Math.floor(((blockY + 1) * height) / 3);
        y += 1
      ) {
        for (
          let x = Math.floor((blockX * width) / 4);
          x < Math.floor(((blockX + 1) * width) / 4);
          x += 1
        ) {
          total += gray[y * width + x];
          count += 1;
        }
      }
      signature.push(count ? total / count / 255 : 0);
    }
  }

  return { quality: sharpness * 0.75 + exposure * 0.25, signature };
}

function signatureDistance(left: number[], right: number[]): number {
  if (!left.length || left.length !== right.length) return 1;
  const distance = left.reduce(
    (total, value, index) => total + Math.abs(value - right[index]),
    0,
  );
  return clamp(distance / left.length / 0.35, 0, 1);
}

export async function selectEvidenceFrames(input: {
  images: string[];
  candidates: FrameCandidate[];
  minFrames?: number;
  maxFrames?: number;
}): Promise<SelectedEvidenceFrame[]> {
  const minFrames = Math.max(1, input.minFrames ?? 3);
  const maxFrames = Math.max(minFrames, input.maxFrames ?? 6);
  const candidates = input.candidates.filter(({ frameIndex }) =>
    Boolean(input.images[frameIndex]),
  );
  const usableCandidates = candidates.length
    ? candidates
    : input.images.map((_, frameIndex) => ({ frameIndex, relevance: 0 }));
  const uniqueCandidates = Array.from(
    new Map(
      usableCandidates.map((candidate) => [candidate.frameIndex, candidate]),
    ).values(),
  );
  const measured = await Promise.all(
    uniqueCandidates.map(async (candidate) => {
      try {
        return {
          ...candidate,
          metrics: await frameMetrics(input.images[candidate.frameIndex]),
        };
      } catch {
        return {
          ...candidate,
          metrics: { quality: 0, signature: [] },
        };
      }
    }),
  );

  const selected: typeof measured = [];
  const desiredCount = Math.min(maxFrames, measured.length);
  while (selected.length < desiredCount) {
    const remaining = measured.filter(
      (candidate) =>
        !selected.some(({ frameIndex }) => frameIndex === candidate.frameIndex),
    );
    if (!remaining.length) break;

    const next = remaining.reduce(
      (best, candidate) => {
        const normalizedRelevance = clamp(candidate.relevance, 0, 1);
        const diversity = selected.length
          ? Math.min(
              ...selected.map((entry) =>
                signatureDistance(
                  candidate.metrics.signature,
                  entry.metrics.signature,
                ),
              ),
            )
          : 1;
        const temporalDistance = selected.length
          ? Math.min(
              ...selected.map((entry) =>
                clamp(
                  Math.abs(candidate.frameIndex - entry.frameIndex) /
                    Math.max(input.images.length / maxFrames, 1),
                  0,
                  1,
                ),
              ),
            )
          : 1;
        const score =
          normalizedRelevance * 0.5 +
          candidate.metrics.quality * 0.25 +
          diversity * 0.15 +
          temporalDistance * 0.1;

        if (!best || score > best.score) return { candidate, score };
        return best;
      },
      null as { candidate: (typeof measured)[number]; score: number } | null,
    );

    if (!next) break;
    selected.push(next.candidate);
  }

  if (selected.length < minFrames) {
    measured
      .filter(
        (candidate) =>
          !selected.some(
            ({ frameIndex }) => frameIndex === candidate.frameIndex,
          ),
      )
      .sort((left, right) => left.frameIndex - right.frameIndex)
      .slice(0, minFrames - selected.length)
      .forEach((candidate) => selected.push(candidate));
  }

  return selected
    .sort((left, right) => left.frameIndex - right.frameIndex)
    .map(({ frameIndex, relevance, metrics }) => ({
      frameIndex,
      relevance,
      quality: metrics.quality,
    }));
}
