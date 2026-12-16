/**
 * prifly's iPhone app and iPad app, each in a window of its own (`panel/`): the app's own page at
 * the device's size, behind a server that stands in for the app around it (`shell/`), with a
 * screenshot button and a tool for sessions (`capture/`, `screenshot-tool.ts`).
 */

import { homedir } from "node:os";
import { join } from "node:path";
import type { ExtensionApi, PanelRequest } from "@prifly/extension-api";
import { APP_DEVTOOLS_PORT, takeShot } from "./capture/take";
import { OpenPanels } from "./open-panels";
import { answerPanel, Choices, type PanelHost } from "./panel-api";
import { isDevice, screenshotTool } from "./screenshot-tool";
import { type HostAccess, hostAccess } from "./shell/host-address";
import { startServer } from "./shell/server";

type Running = { host: PanelHost; choices: Choices };

/** What a test puts in place of this computer's own. */
export type Surroundings = { access: HostAccess; devtoolsPort: number; pictures: string };

let running: Running | null = null;

const here = (): Surroundings => ({
  access: hostAccess(),
  devtoolsPort: APP_DEVTOOLS_PORT,
  pictures: join(homedir(), "Pictures", "prifly"),
});

export async function start(api: ExtensionApi, around: Surroundings): Promise<() => Promise<void>> {
  const server = await startServer(around.access);
  const open = new OpenPanels();
  const shot = { owns: server.owns, port: around.devtoolsPort };
  const host: PanelHost = {
    api,
    server,
    open,
    pictures: around.pictures,
    shootPanel: (panel) =>
      takeShot({ ...shot, pick: (found) => found.find((each) => each.panel === panel) }),
  };
  const mine: Running = { host, choices: new Choices(api) };
  running = mine;
  api.tools?.register([
    screenshotTool({
      shoot: (device) => takeShot({ ...shot, pick: (found) => open.latest(device, found) }),
      isOpen: (device) => open.isOpen(device),
      cwdOf: (session) => api.session(session)?.cwd ?? null,
    }),
  ]);
  api.log("started", { port: server.port });
  return async () => {
    if (running === mine) running = null;
    await server.stop();
  };
}

export const activate = (api: ExtensionApi) => start(api, here());

export function panel(id: string, request: PanelRequest): Promise<unknown> {
  if (running === null) throw new Error("The preview is not running.");
  if (!isDevice(id)) throw new Error("There is an iPhone and an iPad, no other.");
  return answerPanel(running.host, running.choices, id, request);
}
