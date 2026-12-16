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

/** Whether a path that passed is the app's page itself, not one of its files. */
export const isUiPage = (path: string): boolean => /^\/ui\/(index\.html)?(\?|$)/.test(path);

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
