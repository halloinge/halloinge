export type Invitation = { token: string; path?: string };

export function invitationText(text: string, origin: string): Invitation | null {
  if (text.length > 4096) return null;
  const links = text.match(/https?:\/\/[^\s<>"']+/gi) || [];
  if (!links.length) {
    // A code without the group can be used to register but must not be used
    // to invent a group URL. The existing email check runs on the server.
    const codes = text.match(/(?:^|\s)[\w-]{64}(?=$|\s|[.,!?)])/g);
    return codes?.length === 1 ? { token: codes[0].trim() } : null;
  }
  if (links.length !== 1) return null;
  try {
    const url = new URL(links[0].replace(/[.,!?)]+$/, ""));
    if (url.origin !== new URL(origin).origin || url.username || url.password || url.search || url.hash) return null;
    const match = url.pathname.match(/^\/([a-f0-9]{24})\/invite\/([\w-]{64})\/?$/i);
    if (!match) return null;
    return { token: match[2], path: "/" + match[1] + "/invite/" + match[2] };
  } catch { return null; }
}
