import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";
import wasmUrl from "zxing-wasm/reader/zxing_reader.wasm?url";
import { pznFromBarcode } from "./packageCodes";
import type { PackageCode } from "./packageEvidence";

// Serve the decoder with the app, never from the library's default external CDN.
prepareZXingModule({ overrides: { locateFile: () => wasmUrl } });
export async function readPackageCodes(
  pixels: ImageData
): Promise<PackageCode[]> {
  const results = await readBarcodes(pixels, {
    formats: ["Code39", "DataMatrix"],
    tryHarder: true,
    maxNumberOfSymbols: 4,
    textMode: "Plain",
  });
  return results.map((result) => ({
    format: result.format,
    raw: result.text,
    pzn: pznFromBarcode(result.text, result.format),
  }));
}
