// The same-origin check of every route under /__onsite/. The trust boundary
// is the dev server's own origin (ADR 0001): only its own page may call the
// routes. Ported from Loupe (T-194, T-195).

/** The request fields that the checks read. */
export interface RequestLike {
  method?: string | undefined;
  headers: Record<string, string | string[] | undefined>;
  socket?: object | undefined;
}

const header = (req: RequestLike, k: string) => {
  const v = req.headers[k];
  return Array.isArray(v) ? v[0] : v;
};

/**
 * Says whether a request comes from the dev server's own page. A browser
 * sends Origin on a cross-site request and on every POST, and
 * Sec-Fetch-Site on every fetch. Any other origin is refused, so another
 * page on localhost cannot drive the agent.
 */
export function sameOrigin(req: RequestLike): boolean {
  // Over HTTPS, Vite serves HTTP/2, which names the host in :authority, not Host.
  const host = header(req, "host") ?? header(req, ":authority");
  if (!host) return false;
  const origin = header(req, "origin");
  // A dev server may run on http or https (such as with mkcert); the host and
  // port must match either way.
  if (origin !== undefined && origin !== `http://${host}` && origin !== `https://${host}`) return false;
  const site = header(req, "sec-fetch-site");
  if (site !== undefined && site !== "same-origin") return false;
  // A POST must prove where it comes from.
  if (req.method !== "GET" && req.method !== "HEAD" && origin === undefined) return false;
  return true;
}

/**
 * Returns the dev server's origin as the browser names it, such as
 * https://local.example.dev:3000, or "" when the request names no host.
 * Over HTTPS, Vite serves HTTP/2, which names the host in :authority.
 */
export function appOrigin(req: RequestLike): string {
  const host = header(req, "host") ?? header(req, ":authority");
  if (!host) return "";
  // A TLS socket says encrypted; a plain one has no such field.
  const tls = (req.socket as { encrypted?: boolean } | undefined)?.encrypted === true;
  return `${tls ? "https" : "http"}://${host}`;
}
