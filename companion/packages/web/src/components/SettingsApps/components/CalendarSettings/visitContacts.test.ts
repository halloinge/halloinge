import { expect, it } from "vitest";
import { visitContacts } from "./visitContacts";

it("offers only the patient's directory and does not expose phone numbers or fetch remote images", () => {
  const image = "data:image/png;base64,QQ==";
  expect(visitContacts([
    { id: "1", name: "Leo", image, phoneNumber: "+49123456789" },
    { id: "2", name: "Jo", image: "https://example.org/avatar" },
    null,
    { name: "Missing ID" },
  ])).toEqual([
    { value: "1", label: "Leo", image },
    { value: "2", label: "Jo" },
  ]);
  expect(visitContacts(undefined)).toEqual([]);
});
