// The same script works on both surfaces. Only the companion view has a reset control.
const script = `
let busy = false;
async function execute(action) {
  if (busy) return;
  busy = true;
  omat.text("status", "Wird geladen …");
  try {
    const { count } = await omat.invoke({ action });
    omat.text("count", count);
    omat.text("status", count === 1 ? "Ein Glas ist eingetragen." : count + " Gläser sind eingetragen.");
  } catch {
    omat.text("status", "Bitte neu laden und den Stand prüfen.");
  } finally { busy = false; }
}
omat.onAction(execute);
execute("read");`;

function screen(companion) {
  const reset = companion ? '<button data-action="reset">Zurücksetzen</button>' : '';
  return {
    type: "iframe",
    html: `<main><strong id="count">–</strong>
      <p id="status" aria-live="polite">Wird geladen …</p>
      <button data-action="increment">Ein Glas hinzufügen</button>
      <button data-action="read">Neu laden</button>${reset}</main>`,
    css: `main { text-align:center; max-width:32em; margin:auto }
      strong { display:block; font-size:3em; line-height:1.15; color:${companion ? "#155eb5" : "#6fdbfd"} }
      p { margin:.5em 0 } button { display:block; width:100%; margin:.35em auto }
      button:not(:first-of-type) { color:inherit; background:transparent }`,
    script,
  };
}

export function counterPackage(image) {
  return {
    manifest: {
      id: "community.wasserglaeser", version: "1.0.0", name: "Wassergläser", sdkVersion: 2,
      permissions: { device: ["backend.invoke"], companion: ["backend.invoke"] },
      network: [], backend: { image },
    },
    device: screen(false), companion: screen(true),
  };
}
