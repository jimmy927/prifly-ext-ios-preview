/** `ios_screenshot`: a session sees the open iPhone or iPad preview, as a PNG in its scratchpad. */

import type { ExtensionTool } from "@prifly/extension-api";
import { CaptureProblem } from "./capture/problem";
import { pathFor, saveShot, shotName } from "./capture/save";
import type { Shot } from "./capture/take";

const NAMES = { iphone: "iPhone", ipad: "iPad" } as const;
export type Device = keyof typeof NAMES;

export const isDevice = (value: unknown): value is Device => value === "iphone" || value === "ipad";

export type ToolHost = {
  shoot(device: Device): Promise<Shot>;
  isOpen(device: Device): boolean;
  /** The calling session's folder, which says on which side of WSL it reads files. */
  cwdOf(session: string): string | null;
};

const notOpen = (device: Device) =>
  `The ${NAMES[device]} window is not open: ask the user to press the ${NAMES[device]} button in prifly's status bar, then call this again.`;

export function screenshotTool(host: ToolHost): ExtensionTool {
  return {
    name: "ios_screenshot",
    description:
      "A picture of prifly's iPhone or iPad app as the user has it open in its preview window on the desktop: a PNG of the device's screen at its own pixels, saved in this session's scratchpad. Answers with the file's path; Read it to see the picture. It only looks: it opens no window and presses nothing.",
    inputSchema: {
      type: "object",
      properties: { device: { type: "string", enum: ["iphone", "ipad"] } },
      required: ["device"],
      additionalProperties: false,
    },
    async call(args, context) {
      const device = args["device"];
      if (!isDevice(device)) return 'Give device as "iphone" or "ipad".';
      let shot: Shot;
      try {
        shot = await host.shoot(device);
      } catch (error) {
        if (!(error instanceof CaptureProblem)) throw error;
        return error.kind !== "failed" && !host.isOpen(device) ? notOpen(device) : error.message;
      }
      const name = shotName(shot.model.label, new Date()).replaceAll(" ", "-");
      const path = await saveShot(context.scratchpad, name, shot.png);
      const seen = pathFor(path, host.cwdOf(context.session));
      return `${shot.model.label}, ${shot.width}x${shot.height} px: ${seen}\nRead that file to see the picture.`;
    },
  };
}
