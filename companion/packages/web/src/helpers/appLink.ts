// The registered app schemes accept invitations only. OAuth callbacks and
// arbitrary native URLs must never be treated as application routes.
export function nativeNavigation(value: unknown, origin: string): string | null {
  if (typeof value !== "string") return null;
  const invitation = /^com\.halloinge\.companion:\/\/invite\/([a-f0-9]{24})\/([\w-]{64})\/?$/i.exec(value);
  if (invitation) return "/" + invitation[1] + "/invite/" + invitation[2];
  return /^https:\/\//i.test(value) ? appLink(value, origin) : null;
}

// OAuth responses are handled by the identity service and must not enter navigation history.
export function appLink(value: unknown, origin: string): string | null {
  if (typeof value !== "string" || !value) return null;
  try {
    const allowed = new URL(origin);
    const link = new URL(value, allowed);
    if (link.origin !== allowed.origin || link.username || link.password || link.pathname.startsWith("//"))
      return null;
    const confidential = [
      "code",
      "state",
      "error",
      "access_token",
      "id_token",
      "token",
      "ticket",
      "pairingSecret",
    ];
    if (confidential.some((key) => link.searchParams.has(key))) return null;
    return link.pathname + link.search;
  } catch {
    return null;
  }
}
