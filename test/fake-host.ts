/** A stand-in for prifly's host: its page, a few routes, its socket, and a record of what reached it. */

import type { Server, ServerWebSocket } from "bun";
import type { HostAccess } from "../shell/host-address";

export const TOKEN = "fake-host-token-0123456789abcdef";

const PAGE = `<!doctype html><html lang="en"><head><meta charset="UTF-8">
<script>window.first = typeof window.priflyPhone;</script>
<style>html { padding: env(safe-area-inset-top) }</style>
<script type="module" crossorigin src="BASE/ui/assets/index-1.js"></script></head><body></body></html>`;
const CSS =
  ".pt-\\[env\\(safe-area-inset-top\\)\\]{padding-top:env(safe-area-inset-top)}@media (hover:hover){a:hover{color:red}}";

export type FakeHost = {
  port: number;
  access: HostAccess;
  /** Every request that reached it, its socket's included. */
  seen: { method: string; path: string; headers: Headers }[];
  heard: string[];
  sockets: Set<ServerWebSocket<undefined>>;
  closes: { code: number; reason: string }[];
  /** Sent on each socket as it opens, as the host greets a window. */
  greeting: string[];
  token: string;
  stop(): void;
};

function answer(path: string, port: number): Response {
  const base = `http://127.0.0.1:${port}`;
  const headers = { "set-cookie": "prifly-host-4201=hostcookie; Path=/", "x-own": "host" };
  const send = (body: string, type: string) =>
    new Response(body, { headers: { ...headers, "content-type": type } });
  if (path === "/ui/") return send(PAGE.replaceAll("BASE", base), "text/html; charset=utf-8");
  if (path === "/ui/assets/index-1.js") return send(`load("${base}/ui/b.js")`, "text/javascript");
  if (path === "/ui/assets/index-1.css") return send(CSS, "text/css");
  if (path.startsWith("/media/")) return send("0123456789", "text/plain");
  return new Response("not found", { status: 404, headers });
}

export function fakeHost(): FakeHost {
  const made: Omit<FakeHost, "port" | "access" | "stop"> = {
    seen: [],
    heard: [],
    sockets: new Set(),
    closes: [],
    greeting: [],
    token: TOKEN,
  };
  const server: Server<undefined> = Bun.serve<undefined>({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request, self) {
      const url = new URL(request.url);
      const path = url.pathname + url.search;
      made.seen.push({ method: request.method, path, headers: request.headers });
      if (request.headers.get("x-prifly-host-token") !== made.token) {
        return new Response("prifly's host token is missing or wrong", { status: 401 });
      }
      if (url.pathname === "/ws") {
        return self.upgrade(request) ? undefined : new Response("no", { status: 400 });
      }
      return answer(url.pathname, self.port ?? 0);
    },
    websocket: {
      open(socket) {
        made.sockets.add(socket);
        for (const text of made.greeting) socket.send(text);
      },
      message: (_, data) => void made.heard.push(String(data)),
      close(socket, code, reason) {
        made.sockets.delete(socket);
        made.closes.push({ code, reason });
      },
    },
  });
  const port = server.port ?? 0;
  return Object.assign(made, {
    port,
    access: { authority: () => `127.0.0.1:${port}`, token: async () => TOKEN },
    stop: () => void server.stop(true),
  });
}

export async function until(what: string, holds: () => boolean): Promise<void> {
  const end = Date.now() + 3_000;
  while (!holds()) {
    if (Date.now() > end) throw new Error(`never happened: ${what}`);
    await Bun.sleep(5);
  }
}
