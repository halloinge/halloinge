const normalizeBaseUrl = (url: string) => (url.endsWith("/") ? url : `${url}/`);

export const requiresHttps = () =>
  import.meta.env.REACT_APP_SERVER_BASE_URL === "same-origin" &&
  window.location.protocol !== "https:" &&
  !["localhost", "127.0.0.1"].includes(window.location.hostname);

export const getEnvironmentCompanionBackendBaseUrl = (): string => {
  const url = import.meta.env.REACT_APP_SERVER_BASE_URL;
  if (url === "same-origin") return window.location.origin + "/v1/";
  if (!url && import.meta.env.PROD) throw new Error("Missing API endpoint");
  return normalizeBaseUrl(url || "http://localhost:9002/v1/");
};

export const getCompanionBackendBaseUrl = getEnvironmentCompanionBackendBaseUrl;

export const buildCompanionBackendUrl = (path: string): string => {
  const base = getCompanionBackendBaseUrl();
  const url = new URL(path.replace(/^\/+/, ""), base);
  if (!url.href.startsWith(base)) throw new Error("Unexpected API destination");
  return url.href;
};

export const companionSocketUrl = (channel: "sync" | "calls"): string => {
  const url = new URL(buildCompanionBackendUrl("companion/ws/" + channel));
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return url.href;
};
