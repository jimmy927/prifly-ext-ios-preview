/**
 * A stand-in for the DevTools port of prifly's app: pages with frame trees, and a picture for a
 * clip, its size worked out as Chromium does. Every command is kept, by the page it was sent to.
 */

import type { FrameTree } from "../capture/find-frame";

export type FakePage = {
  id: string;
  url: string;
  tree: FrameTree;
  /** The preview frame's box on the page, in CSS pixels. */
  box?: { x: number; y: number; width: number; height: number; cssHeight: number };
  pixelRatio?: number;
  zoom?: number;
};

type Command = { id: number; method: string; params: Record<string, unknown>; sessionId?: string };
type Clip = { width: number; height: number; scale: number };

/** A PNG's signature and size, which is all that is read of one. */
export function pngOf(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(24);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes;
}

function pictureOf(page: FakePage, clip: Clip): string {
  const ratio = (page.pixelRatio ?? 1) / (page.zoom ?? 1);
  const side = (length: number) => Math.round(length * clip.scale * ratio);
  return Buffer.from(pngOf(side(clip.width), side(clip.height))).toString("base64");
}

function answer(page: FakePage, { method, params }: Command): unknown {
  const { x = 0, y = 0, width = 0, height = 0, cssHeight = 0 } = page.box ?? {};
  switch (method) {
    case "Page.getFrameTree":
      return { frameTree: page.tree };
    case "Page.createIsolatedWorld":
      return { executionContextId: 7 };
    case "Runtime.evaluate":
      return { result: { value: page.pixelRatio ?? 1 } };
    case "Page.getLayoutMetrics":
      return { visualViewport: { zoom: page.zoom ?? 1 } };
    case "DOM.getFrameOwner":
      return { backendNodeId: 3 };
    case "DOM.getBoxModel": {
      const content = [x, y, x + width, y, x + width, y + height, x, y + height];
      return { model: { content, width: 0, height: cssHeight } };
    }
    case "Page.captureScreenshot":
      return { data: pictureOf(page, params["clip"] as Clip) };
    default:
      return {};
  }
}

export function fakeDevtools(pages: FakePage[]) {
  const sent: { page: string; method: string; params: Record<string, unknown> }[] = [];
  const overall = (command: Command): unknown => {
    if (command.method === "Target.getTargets") {
      return { targetInfos: pages.map(({ id, url }) => ({ targetId: id, type: "page", url })) };
    }
    return { sessionId: String(command.params["targetId"]) };
  };
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request, self) {
      if (self.upgrade(request)) return undefined;
      return Response.json({ webSocketDebuggerUrl: `ws://127.0.0.1:${self.port}/devtools` });
    },
    websocket: {
      message(socket, data) {
        const command = JSON.parse(String(data)) as Command;
        const page = pages.find(({ id }) => id === command.sessionId);
        sent.push({
          page: command.sessionId ?? String(command.params["targetId"] ?? ""),
          method: command.method,
          params: command.params,
        });
        const result = page === undefined ? overall(command) : answer(page, command);
        socket.send(JSON.stringify({ id: command.id, result }));
      },
    },
  });
  return { port: server.port ?? 0, sent, stop: () => void server.stop(true) };
}
