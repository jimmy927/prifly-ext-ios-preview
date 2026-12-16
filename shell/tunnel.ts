/**
 * One page's `/ws`, carried to the host and back as the phone's link carries it: text only, past
 * the phone's filter (`phone-frames.ts`). The host's side opens first, so a host that is gone is a
 * refused socket and the page waits longer before each new try, instead of one that opens and dies.
 */

import type { ServerWebSocket } from "bun";
import { downFrame, refusalFrame, upFrame } from "./phone-frames";

const OPEN_MS = 10_000;

export type TunnelData = { tunnel: Tunnel };
type PageSocket = ServerWebSocket<TunnelData>;
type Closing = { code: number; reason: string };

/** What a close says on; the codes no side may send become one it may. */
export function closingOf(code: number, reason: string): Closing {
  if (code === 1005) return { code: 1000, reason: "" };
  const unsendable = code === 1006 || code === 1015 || code < 1000 || code > 4999;
  return unsendable ? { code: 1011, reason: "prifly's host went away" } : { code, reason };
}

export class Tunnel {
  private readonly host: WebSocket;
  private page: PageSocket | null = null;
  /** What the host said before the page's side was open. */
  private early: string[] = [];
  private ended: Closing | null = null;
  private readonly onEnd: () => void;

  private constructor(host: WebSocket, onEnd: () => void) {
    this.host = host;
    this.onEnd = onEnd;
    host.addEventListener("message", (event) => this.down(event.data));
    host.addEventListener("close", (event) => this.hostClosed(closingOf(event.code, event.reason)));
  }

  /** Null when the host did not take the socket. */
  static open(
    url: string,
    headers: Record<string, string>,
    onEnd: (tunnel: Tunnel) => void,
  ): Promise<Tunnel | null> {
    return new Promise((resolve) => {
      const host = new WebSocket(url, { headers });
      const tunnel: Tunnel = new Tunnel(host, () => onEnd(tunnel));
      const timer = setTimeout(() => host.close(), OPEN_MS);
      const settle = (opened: Tunnel | null) => {
        clearTimeout(timer);
        resolve(opened);
      };
      host.addEventListener("open", () => settle(tunnel), { once: true });
      host.addEventListener("error", () => settle(null), { once: true });
      host.addEventListener("close", () => settle(null), { once: true });
    });
  }

  attach(page: PageSocket): void {
    this.page = page;
    for (const text of this.early) page.send(text);
    this.early = [];
    if (this.ended !== null) page.close(this.ended.code, this.ended.reason);
  }

  up(data: string | Buffer): void {
    if (typeof data !== "string") {
      this.page?.close(1003, "the phone's link carries text");
      return;
    }
    const verdict = upFrame(data);
    if (verdict === "refuse") this.page?.send(refusalFrame);
    if (verdict === "send" && this.host.readyState === WebSocket.OPEN) this.host.send(data);
  }

  pageClosed(code: number, reason: string): void {
    this.page = null;
    const passes = code === 1000 || (code >= 3000 && code <= 4999);
    this.host.close(passes ? code : 1000, passes ? reason : "");
    this.onEnd();
  }

  /** Both sides, at once. */
  end(): void {
    this.page?.close(1001, "the preview stopped");
    this.host.close();
  }

  private down(data: unknown): void {
    if (typeof data !== "string") return;
    const text = downFrame(data);
    if (text === null) return;
    if (this.page === null) this.early.push(text);
    else this.page.send(text);
  }

  private hostClosed(closing: Closing): void {
    this.ended = closing;
    this.page?.close(closing.code, closing.reason);
    this.onEnd();
  }
}
