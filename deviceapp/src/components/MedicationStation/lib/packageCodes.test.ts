import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import {
  readBarcodes,
  prepareZXingModule as prepareReader,
} from "zxing-wasm/reader";
import {
  writeBarcode,
  prepareZXingModule as prepareWriter,
} from "zxing-wasm/writer";
import { pznFromBarcode } from "./packageCodes";
const require = createRequire(import.meta.url);
const ifa =
  "[)>\x1e06\x1d9N110375286414\x1d1TLOT123\x1dD291231\x1dSSERIAL\x1e\x04";
const gs1 = "01041501234567821729123110LOT123\x1d21SERIAL";
test("IFA and GS1 published checksum examples decode only the product field", () => {
  assert.equal(pznFromBarcode("-27580899", "Code39"), "27580899");
  assert.equal(pznFromBarcode(ifa, "DataMatrix"), "03752864");
  assert.equal(pznFromBarcode(gs1, "DataMatrix"), "12345678");
  assert.equal(pznFromBarcode("]d2" + gs1, "DataMatrix"), "12345678");
});
test("bad checksums, missing envelopes, URLs and numbers inside serials are rejected", () => {
  for (const raw of ["27580899", "-27580890", "PZN-27580899", "-3752864"])
    assert.equal(pznFromBarcode(raw, "Code39"), null);
  for (const raw of [
    ifa.replace("6414", "6415"),
    ifa.slice(7),
    gs1.replace("6782", "6783"),
    "21" + gs1,
    "https://example.com/" + gs1,
    gs1 + "\x1d0104150123456782",
    gs1.replace("04150", "04151"),
  ])
    assert.equal(pznFromBarcode(raw, "DataMatrix"), null, raw);
  assert.equal(pznFromBarcode(gs1, "QRCode"), null);
});
test("actual bundled WASM reads Code39 and DataMatrix pixels with control characters intact", async () => {
  prepareReader({
    overrides: {
      wasmBinary: readFileSync(
        require.resolve("zxing-wasm/reader/zxing_reader.wasm")
      ),
    },
  });
  prepareWriter({
    overrides: {
      wasmBinary: readFileSync(
        require.resolve("zxing-wasm/writer/zxing_writer.wasm")
      ),
    },
  });
  for (const [text, format, pzn] of [
    ["-27580899", "Code39", "27580899"],
    [ifa, "DataMatrix", "03752864"],
    [gs1, "DataMatrix", "12345678"],
  ] as const) {
    const written = await writeBarcode(text, { format, scale: 5 });
    assert.equal(written.error, "");
    assert.ok(written.image);
    const results = await readBarcodes(written.image, {
      formats: ["Code39", "DataMatrix"],
      textMode: "Plain",
      tryHarder: true,
    });
    assert.equal(results.length, 1);
    assert.equal(
      pznFromBarcode(results[0].text, results[0].format),
      pzn,
      JSON.stringify(results[0])
    );
  }
});
