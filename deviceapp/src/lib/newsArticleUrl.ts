// Keep aligned with electron/newsReader.cjs. Custom feeds need an explicit host review.
const NEWS_HOSTS = new Set([
  "tagesschau.de", "www.tagesschau.de", "deutschlandfunk.de", "www.deutschlandfunk.de",
  "nachrichtenleicht.de", "www.nachrichtenleicht.de", "mdr.de", "www.mdr.de", "br.de", "www.br.de",
]);
export function newsArticleUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.port && NEWS_HOSTS.has(url.hostname)
      ? url.href : null;
  } catch { return null; }
}
