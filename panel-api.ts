/** What the panel's page asks at `api/…`: how to reach the preview, its choices, a screenshot. */

import type { ExtensionApi, PanelRequest } from "@prifly/extension-api";
import { CaptureProblem } from "./capture/problem";
import { saveShot, shotName } from "./capture/save";
import type { Shot } from "./capture/take";
import type { OpenPanels } from "./open-panels";
import { type Choice, choiceOf } from "./panel/devices.js";
import type { Device } from "./screenshot-tool";
import type { PreviewServer } from "./shell/server";

export type PanelHost = {
  api: ExtensionApi;
  server: PreviewServer;
  open: OpenPanels;
  shootPanel(panel: string): Promise<Shot>;
  /** Where the reader's own pictures go. */
  pictures: string;
};

/** Choices are kept in prifly's database: the server's port, and with it the page's storage, can change at each start. */
export class Choices {
  private readonly kept = new Map<Device, Choice>();
  private readonly api: ExtensionApi;

  constructor(api: ExtensionApi) {
    this.api = api;
  }

  async get(device: Device): Promise<Choice> {
    const saved = this.kept.get(device) ?? (await this.api.state?.get(`choice-${device}`));
    return choiceOf(device, saved);
  }

  async set(device: Device, given: unknown): Promise<Choice> {
    const choice = choiceOf(device, given);
    this.kept.set(device, choice);
    await this.api.state?.set(`choice-${device}`, choice);
    return choice;
  }
}

const fieldOf = (body: unknown, name: string): string => {
  const value =
    typeof body === "object" && body !== null ? (body as Record<string, unknown>)[name] : null;
  return typeof value === "string" ? value : "";
};

async function screenshot(host: PanelHost, panel: string) {
  let shot: Shot;
  try {
    shot = await host.shootPanel(panel);
  } catch (error) {
    if (!(error instanceof CaptureProblem)) throw error;
    return { ok: false, message: error.message };
  }
  const { png, width, height, model } = shot;
  const picture = { ok: true, png: Buffer.from(png).toString("base64"), width, height };
  try {
    const path = await saveShot(host.pictures, shotName(model.label, new Date()), png);
    return { ...picture, path };
  } catch (error) {
    // The picture is there for the clipboard all the same.
    return { ...picture, notSaved: error instanceof Error ? error.message : String(error) };
  }
}

async function openLink(api: ExtensionApi, url: string): Promise<{ ok: boolean }> {
  const web = URL.canParse(url) && /^https?:$/.test(new URL(url).protocol);
  return { ok: web && (await api.openUrl(url)) };
}

export async function answerPanel(
  host: PanelHost,
  choices: Choices,
  device: Device,
  request: PanelRequest,
): Promise<unknown> {
  switch (request.path) {
    case "preview":
      host.open.note(device, request.query["panel"] ?? "");
      return { port: host.server.port, key: host.server.key, choice: await choices.get(device) };
    case "choice":
      return choices.set(device, request.body);
    case "screenshot":
      return screenshot(host, fieldOf(request.body, "panel"));
    case "link":
      return openLink(host.api, fieldOf(request.body, "url"));
    default:
      throw new Error(`The preview has no api/${request.path}.`);
  }
}
