import { expect, test } from "vitest";
import { readFamilyPhoto } from "components/VideoCall/familyPhoto";

const photo = { type: "family-photo.show", image: "data:image/jpeg;base64,/9j/AAAA", question: "Wo?", answer: "" };
test("the call supports plain photos and quiz answers after the reveal", () => {
  expect(readFamilyPhoto(JSON.stringify(photo))?.question).toBe("Wo?");
  expect(readFamilyPhoto(JSON.stringify({ ...photo, answer: "Am Meer" }))?.answer).toBe("Am Meer");
});

test("viewers reject URLs, other message types, oversized photos and interactive images", () => {
  for (const image of ["https://example.invalid", "data:image/svg+xml;base64,/9j/AA", photo.image + "a".repeat(42000)]) {
    expect(readFamilyPhoto(JSON.stringify({ ...photo, image }))).toBeNull();
  }
  expect(readFamilyPhoto(JSON.stringify({ ...photo, type: "remote-control.click" }))).toBeNull();
  expect(readFamilyPhoto("not JSON")).toBeNull();
});
