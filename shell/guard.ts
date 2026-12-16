/**
 * Who may use the preview's server. It can drive sessions, and every program and page on this
 * machine reaches loopback, so: a key made at each start, handed only to the panel's page (over
 * the host's own guarded route); shown once at `/enter`, where it becomes a cookie no script
 * reads and no other site sends. A cookie reaches every port of a host name, hence the port in its
 * name, and a page on another loopback port sends it too, hence the socket's own `Origin`.
 */

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

const digest = (text: string) => createHash("sha256").update(text).digest();
const same = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));

function cookieIn(header: string | null, name: string): string | null {
  for (const part of (header ?? "").split(";")) {
    const at = part.indexOf("=");
    if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
  return null;
}

export class Guard {
  readonly key = randomBytes(32).toString("hex");
  private readonly cookie = randomBytes(32).toString("hex");
  private readonly port: number;

  constructor(port: number) {
    this.port = port;
  }

  private get cookieName(): string {
    return `prifly-ios-${this.port}`;
  }

  /** The names a page on this computer reaches the server by; any other is a rebound name. */
  hostOk(request: Request): boolean {
    const host = request.headers.get("host");
    return host === `127.0.0.1:${this.port}` || host === `localhost:${this.port}`;
  }

  keyOk(given: string | null): boolean {
    return given !== null && same(given, this.key);
  }

  cookieOk(request: Request): boolean {
    const given = cookieIn(request.headers.get("cookie"), this.cookieName);
    return given !== null && same(given, this.cookie);
  }

  /** Only the preview's own page, by the very name it was loaded from. */
  originOk(request: Request): boolean {
    return request.headers.get("origin") === `http://${request.headers.get("host")}`;
  }

  setCookie(): string {
    return `${this.cookieName}=${this.cookie}; Path=/; HttpOnly; SameSite=Strict`;
  }
}
