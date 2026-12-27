// The supervisor key stays in the main process, never in the local dashboard.
function createBalenaSupervisor({ env = process.env, fetch = globalThis.fetch } = {}) {
  const available = !!(env.BALENA_SUPERVISOR_ADDRESS && env.BALENA_SUPERVISOR_API_KEY);
  const appId = Number(env.BALENA_APP_ID);
  const capabilities = { power: available, restart: available && Number.isSafeInteger(appId) && appId > 0 };
  async function act(action) {
    const paths = { shutdown: "/v1/shutdown", reboot: "/v1/reboot", restart: "/v1/restart" };
    if (!Object.hasOwn(paths, action)) throw new Error("Unbekannte Geräteaktion.");
    if (!capabilities[action === "restart" ? "restart" : "power"]) {
      throw new Error("Balena-Gerätesteuerung ist hier nicht verfügbar.");
    }
    try {
      const url = new URL(paths[action], env.BALENA_SUPERVISOR_ADDRESS);
      url.searchParams.set("apikey", env.BALENA_SUPERVISOR_API_KEY);
      const response = await fetch(url, {
        method: "POST", redirect: "error", signal: globalThis.AbortSignal.timeout(20_000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "restart" ? { appId } : {}),
      });
      if (!response.ok) throw new Error("Supervisor rejected request");
      return { accepted: true };
    } catch {
      // Fetch errors may include the URL (and thus the key). Do not forward them.
      throw new Error("Balena hat die Aktion nicht bestätigt. Eine laufende Aktualisierung kann sie vorübergehend sperren.");
    }
  }
  return { capabilities, act };
}
module.exports = { createBalenaSupervisor };
