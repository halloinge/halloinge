// Device hosts are assigned by the Hallo Inge relay. Never navigate to an
// arbitrary QR URL and never reuse a setup invitation as a login address.
export type ConnectTarget = { id: string; invite?: string };

export function parseTarget(value: string): ConnectTarget | null {
  const input = value.trim();
  const portal = /^https:\/\/web\.halloinge\.com\/#([a-f0-9]{24})(?:\/([\w-]{43}))?$/.exec(input);
  const setup = /^https:\/\/([a-f0-9]{24})\.connect\.halloinge\.com\/einrichten#([\w-]{43})$/.exec(input);
  const login = /^(?:https:\/\/)?([a-f0-9]{24})\.connect\.halloinge\.com\/?$/.exec(input);
  const match = portal || setup || login || /^([a-f0-9]{24})$/i.exec(input);
  if (!match) return null;
  const id = match[1].toLowerCase();
  return match[2] ? { id, invite: match[2] } : { id };
}

export function deviceLink({ id, invite }: ConnectTarget) {
  if (!/^[a-f0-9]{24}$/.test(id) || (invite !== undefined && !/^[\w-]{43}$/.test(invite))) {
    throw Error("Invalid Connect link");
  }
  const origin = "https://" + id + ".connect.halloinge.com";
  return origin + (invite ? "/einrichten#" + invite : "/");
}

export function inputError(value: string) {
  if (value.trim().startsWith("INGE:1:")) {
    return "Das ist der Aufkleber. Aktiviere damit den Fernzugriff am Gerät und scanne dann den QR-Code auf dem Bildschirm.";
  }
  if (value.includes("pairingId")) {
    return "Dieser Code gehört zu einer separaten Installation. Öffne deren Begleit-App und wähle „Gerät hinzufügen“.";
  }
  return "Dieser Code passt nicht. Scanne den QR-Code auf dem Bildschirm deines Geräts mit Hallo Inge Connect.";
}
