import { describe, expect, it } from "vitest";
import { invitationText } from "../../src/helpers/invitationText";
const origin = "https://app.example.org";
const token = "B_-a".repeat(16);
const path = "/" + "f".repeat(24) + "/invite/" + token;
describe("invitations pasted from a message", () => {
  it("extracts a single trusted link or bare code", () => {
    expect(invitationText("Eine Einladung (" + origin + path + ").", origin)).toEqual({ token, path });
    expect(invitationText("Dein Code ist " + token, origin)).toEqual({ token });
  });
  it("rejects foreign sites, ambiguous or malformed tokens and extra parameters", () => {
    for (const input of ["https://bad.example" + path, origin + path + "?code=abc", origin + path + " " + origin + path,
      token + "a", token + " " + token, origin + path + "#x", origin + path + "/more"]) {
      expect(invitationText(input, origin)).toBeNull();
    }
  });
});
