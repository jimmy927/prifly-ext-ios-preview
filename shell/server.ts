/**
 * The preview's own server, on loopback and a port prifly's app allows (`port.ts`): the part of the
 * iOS app around the page. It serves the host's page with the app's script in it, reads for the
 * page what a phone may read, and carries its socket to the host with the host's token, which the
 * page never gets.
 */

import { join } from "node:path";
import { Guard } from "./guard";
import type { HostAccess } from "./host-address";
import { noticePage } from "./notice-page";
import { rewriteBase, rewriteCss, rewriteMobilePage, rewritePage } from "./page-rewrite";
import {
  answeredHeaders,
  forwardedHeaders,
  isMobilePage,
  isUiPage,
  MOBILE_ROOT,
  phonePath,
} from "./phone-paths";
import { listenWhereAllowed } from "./port";
import { Tunnel, type TunnelData } from "./tunnel";

const TOKEN_HEADER = "x-prifly-host-token";
/** The host holds this socket to a phone's gate and counts no window; one from before it ignores the query. */
const PHONE_SOCKET = "/ws?phone=1";
/** As the host's own socket: a prompt can carry pictures. */
const LARGEST_FRAME = 64 * 1024 * 1024;
/** The phone page that came before the native build, kept for a host without it. */
const OLD_PAGE = "/ui/";
const FRAME_BY_LOOPBACK = "frame-ancestors 'self' http://127.0.0.1:* http://localhost:*";

export const UNREACHABLE = "prifly's host does not answer.";
export const NOT_BUILT = "prifly's host has no page to serve yet: it is still being built.";
export const REFUSED = "prifly's host refused the preview: its token was not accepted.";
export const NO_TOKEN = "prifly's host token could not be read from its data folder.";
export const NO_COOKIE = "The preview's cookie was not accepted. Reload to ask for a new one.";

export type PreviewServer = {
  port: number;
  key: string;
  /** Whether `url` is a page of this server's. */
  owns(url: string): boolean;
  stop(): Promise<void>;
};

const plain = (status: number, text: string) => new Response(text, { status });

function guarded(response: Response): Response {
  response.headers.append("content-security-policy", FRAME_BY_LOOPBACK);
  response.headers.set("cross-origin-resource-policy", "same-origin");
  response.headers.set("referrer-policy", "no-referrer");
  return response;
}

function failedPage(status: number): Response {
  if (status === 404) return noticePage(503, NOT_BUILT);
  if (status === 401 || status === 403) return noticePage(502, REFUSED);
  return noticePage(502, `prifly's host answered ${status}.`);
}

export async function startServer(host: HostAccess): Promise<PreviewServer> {
  // The native app's web page gets `preview-boot.js`; the old page, the fallback, `bridge-page.js`.
  const bootScript = await Bun.file(join(import.meta.dir, "preview-boot.js")).text();
  const script = await Bun.file(join(import.meta.dir, "bridge-page.js")).text();
  const tunnels = new Set<Tunnel>();
  let stopped = false;

  /** `headers` with the host's token; null when its file cannot be read. */
  const withToken = async (headers: Headers): Promise<Headers | null> => {
    const token = await host.token().catch(() => undefined);
    if (token === undefined) return null;
    if (token !== null) headers.set(TOKEN_HEADER, token);
    return headers;
  };

  async function read(request: Request, path: string): Promise<Response> {
    const page = isUiPage(path);
    const headers = await withToken(forwardedHeaders(request.headers));
    if (headers === null) return page ? noticePage(502, NO_TOKEN) : plain(502, NO_TOKEN);
    // Its bytes are passed on or rewritten as they are.
    headers.set("accept-encoding", "identity");
    const authority = host.authority();
    let answer: Response;
    try {
      answer = await fetch(`http://${authority}${path}`, {
        headers,
        redirect: "manual",
        signal: request.signal,
      });
    } catch {
      // Its words can hold the address; the page needs only that nothing answered.
      return page ? noticePage(502, UNREACHABLE) : plain(502, UNREACHABLE);
    }
    if (page && !answer.ok) return unavailable(path, answer.status);
    return rewritten(answer, path, authority, page);
  }

  /** A host without the native build answers 404 there: the old page is the fallback. */
  function unavailable(path: string, status: number): Response {
    // The panel's fragment is kept over this redirect, as over the one from `/enter`.
    return status === 404 && isMobilePage(path) ? redirect(OLD_PAGE) : failedPage(status);
  }

  async function rewritten(
    answer: Response,
    path: string,
    authority: string,
    page: boolean,
  ): Promise<Response> {
    const headers = answeredHeaders(answer.headers);
    const { pathname } = new URL(path, "http://phone.invalid");
    // The native build's files, its bundle among them, are passed on as the host sends them.
    const old = pathname.startsWith("/ui/") && !pathname.startsWith(MOBILE_ROOT);
    const kind = old ? /\.(m?js|css)$/.exec(pathname)?.[1] : undefined;
    if (!page && (kind === undefined || answer.status !== 200)) {
      return new Response(answer.body, { status: answer.status, headers });
    }
    for (const name of ["content-length", "etag", "last-modified", "accept-ranges"]) {
      headers.delete(name);
    }
    const text = await answer.text();
    if (isMobilePage(path)) return new Response(rewriteMobilePage(text, bootScript), { headers });
    if (page) return new Response(rewritePage(text, authority, script), { headers });
    const based = rewriteBase(text, authority);
    return new Response(kind === "css" ? rewriteCss(based) : based, { headers });
  }

  async function socket(request: Request, server: Bun.Server<TunnelData>) {
    if (!guard.originOk(request)) return plain(403, "not from this origin");
    const headers = await withToken(new Headers());
    if (headers === null) return plain(502, NO_TOKEN);
    const tunnel = await Tunnel.open(
      `ws://${host.authority()}${PHONE_SOCKET}`,
      Object.fromEntries(headers),
      (ended) => tunnels.delete(ended),
    );
    if (tunnel === null) return plain(502, UNREACHABLE);
    tunnels.add(tunnel);
    if (!stopped && server.upgrade(request, { data: { tunnel } })) return undefined;
    tunnel.end();
    return plain(400, "not a socket");
  }

  function redirect(location: string, cookie?: string): Response {
    const headers = new Headers({ location, "cache-control": "no-store" });
    if (cookie !== undefined) headers.set("set-cookie", cookie);
    return new Response(null, { status: 303, headers });
  }

  /** The key, once, for the cookie: then the address holds nothing. */
  function enter(url: URL): Response {
    if (!guard.keyOk(url.searchParams.get("key"))) return plain(403, "forbidden");
    return redirect(MOBILE_ROOT, guard.setCookie());
  }

  async function answer(request: Request, server: Bun.Server<TunnelData>) {
    if (!guard.hostOk(request) || request.method !== "GET") return plain(403, "forbidden");
    const url = new URL(request.url);
    if (url.pathname === "/enter") return enter(url);
    const asked = request.url.replace(/^[a-z]+:\/\/[^/]*/i, "");
    if (!guard.cookieOk(request)) {
      return isUiPage(asked) ? noticePage(401, NO_COOKIE) : plain(401, "unauthorized");
    }
    if (url.pathname === "/ws") return socket(request, server);
    const path = phonePath(asked);
    return path === null ? plain(403, "forbidden") : read(request, path);
  }

  const listen = (at: number) =>
    Bun.serve<TunnelData>({
      hostname: "127.0.0.1",
      port: at,
      // Bun 1.4.2 shares a port without `development`: a second server would then answer for this one.
      reusePort: false,
      development: false,
      idleTimeout: 255,
      async fetch(request, self) {
        const response = await answer(request, self);
        return response === undefined ? undefined : guarded(response);
      },
      error: () => plain(500, "The preview failed to answer."),
      websocket: {
        maxPayloadLength: LARGEST_FRAME,
        backpressureLimit: LARGEST_FRAME,
        closeOnBackpressureLimit: true,
        open: (page) => page.data.tunnel.attach(page),
        message: (page, data) => page.data.tunnel.up(data),
        close: (page, code, reason) => page.data.tunnel.pageClosed(code, reason),
      },
    });
  const server = listenWhereAllowed(host.authority(), listen);
  const port = server.port ?? 0;
  const guard = new Guard(port);

  return {
    port,
    key: guard.key,
    owns(url) {
      if (!URL.canParse(url)) return false;
      const { origin } = new URL(url);
      return origin === `http://127.0.0.1:${port}` || origin === `http://localhost:${port}`;
    },
    async stop() {
      stopped = true;
      for (const tunnel of tunnels) tunnel.end();
      tunnels.clear();
      await server.stop(true);
    },
  };
}
