/* global document, window */
export function initializeSms({ shell, open }) {
  const byId = id => document.getElementById(id);
  const button = byId("sms-open");
  if (!button || !shell?.sms?.get) return;
  button.hidden = false;
  let messages = [];
  let selectedId;
  let busy = false;
  function render() {
    let index = messages.findIndex(message => message.id === selectedId);
    if (index < 0) index = 0;
    const message = messages[index];
    selectedId = message?.id;
    byId("sms-message").hidden = !message;
    byId("sms-page").textContent = message ? `${index + 1} von ${messages.length}` : "";
    byId("sms-previous").disabled = index === 0;
    byId("sms-next").disabled = index + 1 >= messages.length;
    if (!message) return;
    byId("sms-sender").textContent = message.sender || "Unbekannter Absender";
    byId("sms-date").textContent = message.receivedAt ? new Date(message.receivedAt).toLocaleString("de-DE") : "Empfangszeit unbekannt";
    byId("sms-text").textContent = message.text;
    byId("sms-truncated").hidden = !message.truncated;
  }
  async function refresh() {
    if (busy) return;
    busy = true;
    byId("sms-refresh").disabled = true;
    byId("sms-status").textContent = "SMS werden geladen …";
    try {
      const value = await shell.sms.get();
      messages = value.messages;
      render();
      byId("sms-status").textContent = value.status === "error" ? "Neue SMS können gerade nicht abgefragt werden. Gespeicherte Nachrichten bleiben sichtbar. Bitte erneut versuchen."
        : value.status === "unavailable" ? "Kein SMS-fähiges Modem verfügbar. Bitte SIM-Karte und Mobilfunkempfang prüfen."
        : messages.length ? "Empfangene SMS · neueste Nachricht zuerst" : "Noch keine SMS empfangen. Neue Nachrichten erscheinen hier automatisch.";
    } catch { byId("sms-status").textContent = "SMS konnten nicht geladen werden. Bitte erneut versuchen."; }
    finally { busy = false; byId("sms-refresh").disabled = false; }
  }
  button.onclick = async () => {
    try { await open(); byId("sms-title").focus(); await refresh(); }
    catch { byId("status").textContent = "SMS konnten nicht geöffnet werden. Bitte erneut versuchen."; }
  };
  byId("sms-refresh").onclick = refresh;
  for (const [id, offset] of [["sms-previous", -1], ["sms-next", 1]]) byId(id).onclick = () => {
    const index = Math.max(0, messages.findIndex(message => message.id === selectedId));
    selectedId = messages[index + offset]?.id || selectedId; render();
  };
  window.setInterval(() => { if (!byId("sms-step").hidden) void refresh(); }, 15_000);
}
