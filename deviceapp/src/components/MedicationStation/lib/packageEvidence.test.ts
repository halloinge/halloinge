import test from "node:test";
import assert from "node:assert/strict";
import {
  emptyConfig,
  configSchema,
  type PackageReading,
} from "../../../lib/medicationStationSchema";
import { sameStrength, validPzn } from "../../../lib/medicationIdentity";
import {
  matchPackage,
  usablePackage,
  type ConfirmedPackage,
} from "./packageEvidence";
const medicine = {
  id: "m1",
  name: "Beispiel",
  strength: "2,5 mg",
  form: "Tablette",
  pzn: "03752864",
};
const config = { ...emptyConfig(), medicines: [medicine] };
const reading = (overrides: Partial<PackageReading> = {}): PackageReading => ({
  sourceImage: 0,
  name: medicine.name,
  strength: medicine.strength,
  form: medicine.form,
  manufacturer: "",
  visibleText: "Beispiel 2,5 mg Tablette",
  readable: true,
  confidence: 0.99,
  ...overrides,
});
const code = { format: "Code39", raw: "-03752864", pzn: "03752864" };

test("strength comparison preserves decimals, units, combinations and release modifiers", () => {
  for (const [a, b] of [
    ["2,5 mg", "2.50mg"],
    ["0,50 mg", "0.5 mg"],
    ["50 µg", "50 μg"],
    ["1 mg / 5 ml", "1mg/5ml"],
  ])
    assert.ok(sameStrength(a, b), `${a} = ${b}`);
  for (const [a, b] of [
    ["2,5 mg", "25 mg"],
    ["0,5 mg", "5 mg"],
    ["10 mg", "10 µg"],
    ["10 mg", "10 mg retard"],
    ["1/5 mg", "15 mg"],
    ["5+10 mg", "510 mg"],
    ["1 0 mg", "10 mg"],
    ["1.000 mg", "1 mg"],
    ["", ""],
  ])
    assert.equal(sameStrength(a, b), false, `${a} != ${b}`);
});
test("valid PZN includes leading zero and checksum; old plans remain valid", () => {
  assert.ok(validPzn("03752864"));
  assert.ok(validPzn("27580899"));
  assert.equal(validPzn("03752865"), false);
  assert.equal(validPzn("3752864"), false);
  assert.ok(configSchema.safeParse(config).success);
  assert.ok(
    configSchema.safeParse({
      ...config,
      medicines: [{ id: "m", name: "A", strength: "1mg", form: "Tablette" }],
    }).success
  );
  assert.equal(
    configSchema.safeParse({
      ...config,
      medicines: [{ ...medicine, pzn: "03752865" }],
    }).success,
    false
  );
});
test("code and complete text can each propose, never directly confirm, a plan match", () => {
  assert.equal(
    matchPackage({ codes: [code], readings: [] }, config).medicineId,
    "m1"
  );
  assert.equal(
    matchPackage(
      { codes: [], readings: [reading({ confidence: 0.1 })] },
      config
    ).medicineId,
    "m1"
  );
  assert.equal(
    matchPackage(
      { codes: [], readings: [reading({ readable: false })] },
      config
    ).medicineId,
    null
  );
});
test("wrong decimal strength was formerly punctuation-normalized into the plan; it now fails", () => {
  const wrongPlan = {
    ...config,
    medicines: [{ ...medicine, strength: "25 mg" }],
  };
  assert.equal(
    matchPackage({ codes: [], readings: [reading()] }, wrongPlan).medicineId,
    null
  );
});
test("code cannot override conflicting strength or dosage form, even in a partial second view", () => {
  for (const partial of [
    reading({ sourceImage: 1, strength: "25mg", readable: false }),
    reading({ form: "Retardtablette" }),
  ]) {
    assert.equal(
      matchPackage({ codes: [code], readings: [partial] }, config).medicineId,
      null
    );
  }
  assert.equal(
    matchPackage(
      {
        codes: [code],
        readings: [reading(), reading({ sourceImage: 1, strength: "25 mg" })],
      },
      config
    ).medicineId,
    null
  );
});
test("partial views are not fused; multiple packages in one view and unknown codes veto", () => {
  assert.equal(
    matchPackage(
      {
        codes: [],
        readings: [
          reading({ strength: "", readable: false }),
          reading({ sourceImage: 1, name: "", readable: false }),
        ],
      },
      config
    ).medicineId,
    null
  );
  assert.equal(
    matchPackage({ codes: [code], readings: [reading(), reading()] }, config)
      .medicineId,
    null
  );
  assert.equal(
    matchPackage(
      { codes: [{ ...code, pzn: null }], readings: [reading()] },
      config
    ).medicineId,
    null
  );
  assert.equal(
    matchPackage(
      { codes: [code, { ...code, pzn: "27580899" }], readings: [reading()] },
      config
    ).medicineId,
    null
  );
});
test("duplicate plan product IDs and code/text mismatch are not resolved by guessing", () => {
  assert.equal(
    matchPackage(
      { codes: [code], readings: [] },
      { ...config, medicines: [medicine, { ...medicine, id: "m2" }] }
    ).medicineId,
    null
  );
  assert.equal(
    matchPackage(
      { codes: [{ ...code, pzn: "27580899" }], readings: [reading()] },
      config
    ).medicineId,
    null
  );
});
test("confirmed evidence cannot cross medicine or camera session boundaries", () => {
  const evidence: ConfirmedPackage = {
    id: "p1",
    capturedAt: 1,
    sourceVersion: 2,
    crop: { x: 0, y: 0, w: 1, h: 1 },
    images: ["fixture"],
    codes: [code],
    readings: [],
    medicineId: "m1",
    medicine,
    confirmedAt: 2,
    confirmation: "human-package-check",
  };
  assert.equal(usablePackage(evidence, "m1", 2), evidence);
  assert.equal(usablePackage(evidence, "m1", 3), null);
  assert.equal(usablePackage(evidence, "m2", 2), null);
  assert.equal(usablePackage(null, "m1", 2), null);
});
