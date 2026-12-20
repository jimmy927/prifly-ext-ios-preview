/**
 * What a phone may read from the host, as prifly's own `remote/phone-routes.ts` has it: GET, only
 * the routes below, the path normalised first, and only these headers either way.
 */

const ROUTES = [
  "/ui/",
  "/media/",
  "/mockup-page/",
  "/mockup-picture/",
  "/delegate-file/",
  "/artifact-file/",
  "/artifact-source/",
  "/extension-file/",
  "/font-file/",
  "/branches/",
  "/session-prefix/",
  "/commit-exists/",
] as const;

const FORWARDED = ["range", "if-none-match", "accept"] as const;

const ANSWERED = [
  "content-type",
  "content-length",
  "content-range",
  "accept-ranges",
  "content-disposition",
  "content-security-policy",
  "etag",
  "last-modified",
  "cache-control",
  "x-content-type-options",
] as const;

const NOWHERE = "http://phone.invalid";

const climbs = (path: string): boolean => /[\\\0]/.test(path) || path.split("/").includes("..");

/** The path, and what is left as each layer of its encoding comes off; null when it is no valid path. */
function undone(path: string): string[] | null {
  const layers: string[] = [path];
  try {
    for (let at = 0; at < 3; at += 1) layers.push(decodeURIComponent(layers.at(-1) ?? ""));
  } catch (error) {
    if (!(error instanceof URIError)) throw error;
    if (layers.length === 1) return null;
  }
  return layers;
}

/** The path and query to ask the host for, or null for one a phone may not read. */
export function phonePath(asked: string): string | null {
  if (!asked.startsWith("/") || asked.startsWith("//") || asked.includes("\\")) return null;
  if (!URL.canParse(asked, NOWHERE)) return null;
  const url = new URL(asked, NOWHERE);
  if (url.origin !== NOWHERE) return null;
  const layers = undone(url.pathname);
  if (layers === null || layers.some(climbs)) return null;
  return ROUTES.some((route) => url.pathname.startsWith(route)) ? url.pathname + url.search : null;
}

/** Where the host serves the native app's web build; the old page is at `/ui/`. */
export const MOBILE_ROOT = "/ui/mobile/";

/**
 * Whether a path that passed is the native app's web page: its index, or a deep link, which the host
 * answers with that index. A path with an extension in its last segment is one of the build's files.
 */
export function isMobilePage(path: string): boolean {
  if (!URL.canParse(path, NOWHERE)) return false;
  const { pathname } = new URL(path, NOWHERE);
  if (pathname !== MOBILE_ROOT.slice(0, -1) && !pathname.startsWith(MOBILE_ROOT)) return false;
  const layers = undone(pathname);
  if (layers === null) return false;
  const lasts = layers.map((layer) => layer.split("/").at(-1) ?? "");
  return lasts.every((last) => last === "index.html" || !last.includes("."));
}

/** Whether a path that passed is an app's page itself, the old one's or the native one's, not one of its files. */
export const isUiPage = (path: string): boolean =>
  /^\/ui\/(index\.html)?(\?|$)/.test(path) || isMobilePage(path);

function only(headers: Headers, names: readonly string[]): Headers {
  const kept = new Headers();
  for (const name of names) {
    const value = headers.get(name);
    if (value !== null) kept.set(name, value);
  }
  return kept;
}

export const forwardedHeaders = (headers: Headers): Headers => only(headers, FORWARDED);
export const answeredHeaders = (headers: Headers): Headers => only(headers, ANSWERED);
