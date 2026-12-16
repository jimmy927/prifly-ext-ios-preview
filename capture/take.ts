/**
 * A picture of the device's screen alone, at the device's own pixels, taken over the DevTools port
 * prifly's app opens for itself (`CEF_DEBUG_PORT` in its `app-emulation/emulator.ts`). Only the
 * page that holds the preview is drawn from, and nothing set on it outlives the picture.
 */

import { CdpConnection, type CdpSession, debuggerWsUrl } from "@jimmy927/devwire";
import type { Model } from "../panel/devices.js";
import { clipOf, pngSize, type Quad } from "./clip";
import { type FoundPage, findPreviews } from "./find-frame";
import { CaptureProblem } from "./problem";

export const APP_DEVTOOLS_PORT = 13219;

const PORT_WAIT_MS = 1_500;
const PICTURE_MS = 20_000;

export type Shot = { png: Uint8Array; width: number; height: number; model: Model };

export type ShotOptions = {
  owns: (url: string) => boolean;
  /** Which of the open previews; the first answer that holds is taken. */
  pick: (found: FoundPage[]) => FoundPage | undefined;
  port?: number;
};

const NO_WINDOW =
  "No picture: prifly's app window did not answer on its DevTools port. A screenshot works only in prifly's own app, not in a browser.";
const NOT_FOUND =
  "No picture: this preview is not in one of prifly's own app windows. Open it from prifly's status bar.";

async function connect(port: number): Promise<CdpConnection> {
  try {
    return await CdpConnection.connect(await debuggerWsUrl(port, PORT_WAIT_MS));
  } catch {
    throw new CaptureProblem("no-app-window", NO_WINDOW);
  }
}

/** Runs in the panel's own page, in a world apart from its scripts. */
async function panelWorld(found: FoundPage) {
  const { executionContextId: contextId } = await found.page.send<{ executionContextId: number }>(
    "Page.createIsolatedWorld",
    { frameId: found.panelFrameId, worldName: "prifly-ios-shot" },
  );
  return async (expression: string): Promise<unknown> => {
    const answer = await found.page.send<{ result: { value?: unknown } }>("Runtime.evaluate", {
      expression,
      contextId,
      awaitPromise: true,
      returnByValue: true,
    });
    return answer.result.value;
  };
}

/** The panel drops what no screenshot shows (round corners, the island), and is drawn again. */
const SHOOTING = `new Promise((done) => {
  document.documentElement.classList.add("shooting");
  setTimeout(done, 400);
  requestAnimationFrame(() => requestAnimationFrame(done));
}).then(() => window.devicePixelRatio)`;
const SHOT_OVER = `document.documentElement.classList.remove("shooting")`;

async function boxOf(page: CdpSession, frameId: string): Promise<{ quad: Quad; height: number }> {
  const { backendNodeId } = await page.send<{ backendNodeId: number }>("DOM.getFrameOwner", {
    frameId,
  });
  const { model } = await page.send<{ model: { content: Quad; width: number; height: number } }>(
    "DOM.getBoxModel",
    { backendNodeId },
  );
  return { quad: model.content, height: model.height };
}

async function draw(found: FoundPage): Promise<Shot> {
  const { page, model } = found;
  await page.send("DOM.enable");
  const run = await panelWorld(found);
  try {
    const pixelRatio = Number(await run(SHOOTING));
    const { visualViewport } = await page.send<{ visualViewport: { zoom?: number } }>(
      "Page.getLayoutMetrics",
    );
    const { quad, height } = await boxOf(page, found.frameId);
    const landscape = height !== model.height;
    const width = (landscape ? model.height : model.width) * model.scale;
    const tall = (landscape ? model.width : model.height) * model.scale;
    const clip = clipOf(quad, { width, zoom: visualViewport.zoom ?? 1, pixelRatio });
    if (clip === null)
      throw new CaptureProblem("failed", "No picture: the device is not on screen.");
    const { data } = await page.send<{ data: string }>(
      "Page.captureScreenshot",
      { format: "png", clip },
      PICTURE_MS,
    );
    const png = new Uint8Array(Buffer.from(data, "base64"));
    const size = pngSize(png);
    if (size?.width !== width || size.height !== tall) {
      const came = size === null ? "no PNG" : `${size.width}x${size.height}`;
      throw new CaptureProblem(
        "failed",
        `No picture: the window gave ${came}, not the device's ${width}x${tall}.`,
      );
    }
    return { png, width, height: tall, model };
  } finally {
    await run(SHOT_OVER);
  }
}

export async function takeShot({ owns, pick, port = APP_DEVTOOLS_PORT }: ShotOptions) {
  const connection = await connect(port);
  try {
    const found = pick(await findPreviews(connection, owns));
    if (found === undefined) throw new CaptureProblem("not-found", NOT_FOUND);
    return await draw(found);
  } catch (error) {
    if (error instanceof CaptureProblem) throw error;
    const why = error instanceof Error ? error.message : String(error);
    throw new CaptureProblem("failed", `No picture: ${why}.`);
  } finally {
    // Lets go of every page, and of all that was set on them.
    connection.close();
  }
}
