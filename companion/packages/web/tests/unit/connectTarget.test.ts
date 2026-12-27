import { describe, expect, it } from "vitest";
import { deviceLink, inputError, parseTarget } from "../../src/connect/target";

const id = "0123456789abcdef01234567";
const invite = "aB_-" + "0".repeat(39);
const origin = "https://" + id + ".connect.halloinge.com";
const portal = "https://web.halloinge.com/#" + id;

describe("Companion Connect", () => {
  it("opens existing login addresses and the new portal format", () => {
    for (const value of [id, id.toUpperCase(), portal, origin, origin + "/", origin.slice(8)]) {
      expect(parseTarget(value)).toEqual({ id });
      expect(deviceLink(parseTarget(value)!)).toBe(origin + "/");
    }
  });
  it("carries setup invitations only in the fragment", () => {
    const direct = origin + "/einrichten#" + invite;
    for (const value of [direct, portal + "/" + invite]) {
      expect(parseTarget(value)).toEqual({ id, invite });
      expect(deviceLink(parseTarget(value)!)).toBe(direct);
    }
  });
  it("rejects foreign sites, unexpected paths, regular pairing codes and malformed invitations", () => {
    for (const value of [
      origin + ".example.org", origin + ":8080", origin + "/login", origin + "/v1/session",
      "https://user@" + origin.slice(8), origin.replace("https:", "http:"),
      origin + "/einrichten?invite=" + invite, origin + "/einrichten#" + invite + "x",
      portal + "/short", portal + "/../", portal + "/https://example.org", id + "\n" + id,
      "INGE:1:ABCDEFGH23456789", '{"pairingId":"sample"}', "https://localhost/", "",
    ]) expect(parseTarget(value)).toBeNull();
    expect(() => deviceLink({ id: "example.org/" })).toThrow();
    expect(inputError("INGE:1:ABCDEFGH23456789")).toContain("Aufkleber");
    expect(inputError('{"pairingId":"sample"}')).toContain("Gerät hinzufügen");
  });
});
