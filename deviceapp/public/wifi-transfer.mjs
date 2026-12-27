/* global crypto, TextEncoder, location, document, history, window, navigator, atob */
const service = "d92c171a-bb70-481c-a264-b4673beaf6f3";
const write = "d92c171b-bb70-481c-a264-b4673beaf6f3";
const encoder = new TextEncoder();

export async function encodeWifi(key, input) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const secret = await crypto.subtle.importKey("raw", key, "AES-GCM", false, ["encrypt"]);
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, secret, encoder.encode(JSON.stringify(input)));
  const message = new Uint8Array(12 + encrypted.byteLength);
  message.set(iv);
  message.set(new Uint8Array(encrypted), 12);
  if (message.length > 320) throw new Error();
  // One byte for sequence and the end marker, even with the default ATT MTU.
  const packets = [];
  for (let offset = 0; offset < message.length; offset += 19) {
    const last = offset + 19 >= message.length;
    packets.push(Uint8Array.of(packets.length | (last ? 128 : 0), ...message.slice(offset, offset + 19)));
  }
  return packets;
}

function setup() {
  const match = /^#(Inge[A-F0-9]{4})\.([\w-]{43})$/.exec(location.hash);
  history.replaceState(null, "", location.pathname);
  const form = document.querySelector("form");
  const button = form.querySelector("button");
  const status = document.getElementById("status");
  if (!match || window.top !== window) return;
  if (!navigator.bluetooth?.requestDevice || !crypto.subtle) {
    status.textContent = "Dieser Browser unterstützt die Übertragung nicht. Öffne den Code zum Beispiel mit Chrome auf einem Android-Handy.";
    return;
  }
  const name = match[1];
  const key = Uint8Array.from(atob(match[2].replace(/-/g, "+").replace(/_/g, "/") + "="), char => char.charCodeAt(0));
  const hint = "Wähle im Bluetooth-Fenster „" + name + "“. Prüfe den Namen vorher auf dem Bildschirm von Hallo Inge.";
  status.textContent = hint;
  form.hidden = false;
  let closed = false;
  let device;
  function end(text) {
    if (closed) return;
    closed = true;
    form.reset();
    form.hidden = true;
    key.fill(0);
    status.textContent = text;
    device?.gatt?.disconnect();
  }
  const expire = () => end("Öffne am Gerät einen neuen QR-Code und scanne ihn erneut.");
  window.addEventListener("pagehide", expire, { once: true });
  window.setTimeout(expire, 120000);

  form.onsubmit = async event => {
    event.preventDefault();
    if (closed || button.disabled) return;
    const ssid = document.getElementById("ssid").value;
    const passphrase = document.getElementById("password").value;
    const security = document.getElementById("security").value;
    if (!ssid.trim() || encoder.encode(ssid).length > 32) {
      status.textContent = "Prüfe den WLAN-Namen. Er darf höchstens 32 Byte lang sein.";
      return;
    }
    const length = encoder.encode(passphrase).length;
    if (length > 64 || (security === "wpa" && (length < 8 || length > 63) && !/^[a-f0-9]{64}$/i.test(passphrase))) {
      status.textContent = "Prüfe die Länge des WLAN-Passworts. WPA2 benötigt 8 bis 63 Byte oder 64 Hex-Zeichen.";
      return;
    }
    button.disabled = true;
    try {
      device = await navigator.bluetooth.requestDevice({ filters: [{ services: [service], name }] });
      if (closed) return;
      status.textContent = "Übertragung an " + name + " läuft …";
      const server = await device.gatt.connect();
      const receiver = await (await server.getPrimaryService(service)).getCharacteristic(write);
      const packets = await encodeWifi(key, { ssid, security, passphrase });
      for (const packet of packets) {
        if (closed) return;
        await receiver.writeValueWithResponse(packet);
      }
      end("Gesendet. Prüfe den WLAN-Namen auf dem Gerät und tippe dort auf „Verbinden“.");
    } catch (error) {
      if (!closed) status.textContent = error.name === "NotFoundError" ? hint :
        "Prüfe, ob das WLAN auf dem Gerät angezeigt wird. Falls nicht, schalte Bluetooth ein und versuche es erneut.";
    } finally {
      device?.gatt?.disconnect();
      button.disabled = false;
    }
  };
}

if (typeof document !== "undefined") setup();
