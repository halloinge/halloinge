import { Capacitor, CapacitorHttp } from "@capacitor/core";
import { buildCompanionBackendUrl, requiresHttps } from "./backendBaseUrl";

export async function identityRequest(
  path: string,
  body?: object,
  registrationCode?: string,
) {
  if (requiresHttps()) throw new Error("HTTPS required");
  const url = buildCompanionBackendUrl(path);
  const method = body ? "POST" : "GET";
  const headers = {
    "x-companion": "web",
    ...(body && { "content-type": "application/json" }),
    ...(registrationCode && { "x-registration-code": registrationCode }),
  };
  if (Capacitor.isNativePlatform()) {
    // The local WebView and the remote API have different sites. Keep the
    // HttpOnly session cookie in the native HTTP client across app launches.
    const response = await CapacitorHttp.request({
      url, method, data: body,
      headers: { ...headers, Origin: window.location.protocol + "//" + window.location.host },
      connectTimeout: 15000, readTimeout: 15000, disableRedirects: true,
    });
    if (response.status < 200 || response.status >= 300) throw new Error("Identity request failed");
    return response.data;
  }
  const response = await fetch(url, {
    method, headers, credentials: "include", cache: "no-store",
    redirect: path === "provider-keys" ? "error" : "follow",
    body: body && JSON.stringify(body),
  });
  if (!response.ok) throw new Error("Identity request failed");
  return response.json();
}
