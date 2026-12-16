/**
 * The preview's frame among the pages of prifly's windows. It is a frame in the panel's frame in
 * a window's page, all on one host name, so it is no DevTools target of its own: each page's
 * frame tree is read, and one without the preview is let go of untouched.
 */

import type { CdpConnection, CdpSession } from "@jimmy927/devwire";
import { type Model, readFrameName } from "../panel/devices.js";

type Frame = { id: string; url: string; name?: string };
export type FrameTree = { frame: Frame; childFrames?: FrameTree[] };

/** A preview's frame: which device, the open panel it is in, and that panel's own frame. */
export type Found = { frameId: string; panelFrameId: string; model: Model; panel: string };
export type FoundPage = Found & { page: CdpSession };

const ATTACH_MS = 3_000;

export function previewsIn(tree: FrameTree, owns: (url: string) => boolean): Found[] {
  const here = (tree.childFrames ?? []).flatMap(({ frame }) => {
    const name = owns(frame.url) ? readFrameName(frame.name ?? "") : null;
    return name === null ? [] : [{ ...name, frameId: frame.id, panelFrameId: tree.frame.id }];
  });
  return [...here, ...(tree.childFrames ?? []).flatMap((child) => previewsIn(child, owns))];
}

type Target = { targetId: string; type: string; url: string };

async function previewsOf(
  connection: CdpConnection,
  target: Target,
  owns: (url: string) => boolean,
): Promise<FoundPage[]> {
  let page: CdpSession | null = null;
  try {
    page = await connection.attach(target.targetId);
    const { frameTree } = await page.send<{ frameTree: FrameTree }>(
      "Page.getFrameTree",
      {},
      ATTACH_MS,
    );
    const attached = page;
    const found = previewsIn(frameTree, owns).map((each) => ({ ...each, page: attached }));
    if (found.length === 0) await page.detach();
    return found;
  } catch {
    // A page that closed meanwhile, or is stopped at a breakpoint, is not the preview's.
    await page?.detach().catch(() => undefined);
    return [];
  }
}

export async function findPreviews(
  connection: CdpConnection,
  owns: (url: string) => boolean,
): Promise<FoundPage[]> {
  const { targetInfos } = await connection.send<{ targetInfos: Target[] }>("Target.getTargets");
  const pages = targetInfos.filter(
    ({ type, url }) => type === "page" && /^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url),
  );
  return (await Promise.all(pages.map((page) => previewsOf(connection, page, owns)))).flat();
}
