/** Which preview windows are open: each panel page asks for its state every few seconds. */

import type { FoundPage } from "./capture/find-frame";

/** Longer than a page asks, also one in the background. */
const GONE_MS = 10_000;

type Seen = { device: string; at: number };

export class OpenPanels {
  private readonly seen = new Map<string, Seen>();
  private readonly now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  note(device: string, panel: string): void {
    this.seen.delete(panel);
    this.seen.set(panel, { device, at: this.now() });
    for (const [id, each] of this.seen) if (this.now() - each.at > GONE_MS) this.seen.delete(id);
  }

  isOpen(device: string): boolean {
    return [...this.seen.values()].some(
      (each) => each.device === device && this.now() - each.at <= GONE_MS,
    );
  }

  /** Of several windows of one device, the one that asked last. */
  latest(device: string, found: readonly FoundPage[]): FoundPage | undefined {
    const order = [...this.seen.keys()];
    return found
      .filter((each) => each.model.device === device)
      .sort((a, b) => order.indexOf(b.panel) - order.indexOf(a.panel))[0];
  }
}
