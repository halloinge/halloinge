import { readPackageCodes } from "./readPackageCodes";

self.onmessage = async (event: MessageEvent<ImageData[]>) => {
  try {
    const codes = [];
    for (const pixels of event.data)
      codes.push(...(await readPackageCodes(pixels)));
    self.postMessage({ codes });
  } catch {
    self.postMessage({ error: true });
  }
};
