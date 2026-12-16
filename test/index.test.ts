import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExtensionModule, ExtensionTool, PanelRequest } from "@prifly/extension-api";
import { CaptureProblem } from "../capture/problem";
import { pathFor, shotName } from "../capture/save";
import * as extension from "../index";
import { modelById } from "../panel/devices.js";
import manifest from "../prifly-extension.json";
import { screenshotTool } from "../screenshot-tool";
import { fakeApi } from "./fake-api";
import { type FakePage, fakeDevtools, pngOf } from "./fake-devtools";
import { type FakeHost, fakeHost, TOKEN } from "./fake-host";

// The module is what prifly imports: it must fit the contract as a whole.
const module: ExtensionModule = extension;

let host: FakeHost;
let folder: string;
let stop: () => void;
let fake: ReturnType<typeof fakeApi>;
let devtools: ReturnType<typeof fakeDevtools>;
const pages: FakePage[] = [];

const ask = (id: string, request: Partial<PanelRequest>) =>
  extension.panel(id, { path: "preview", query: {}, body: null, ...request });

type Preview = { port: number; key: string; choice: unknown };
const preview = (id = "iphone", panel = "w1") => ask(id, { query: { panel } }) as Promise<Preview>;

/** One window of prifly's app with the preview `panel` in it. */
const windowOf = (port: number, model: string, panel: string): FakePage => ({
  id: panel,
  url: "http://127.0.0.1:4202/",
  tree: {
    frame: { id: "top", url: "http://127.0.0.1:4202/" },
    childFrames: [
      {
        frame: {
          id: "d",
          url: `http://127.0.0.1:${port}/ui/`,
          name: `prifly-ios:${model}:${panel}`,
        },
      },
    ],
  },
  box: { x: 0, y: 0, width: 201, height: 437, cssHeight: 874 },
});

beforeEach(async () => {
  pages.length = 0;
  host = fakeHost();
  devtools = fakeDevtools(pages);
  folder = await mkdtemp(join(tmpdir(), "ios-preview-"));
  fake = fakeApi();
  stop = await extension.start(fake.api, {
    access: host.access,
    devtoolsPort: devtools.port,
    pictures: join(folder, "pictures"),
  });
});
afterEach(async () => {
  stop();
  host.stop();
  devtools.stop();
  await rm(folder, { recursive: true });
});

test("the module is what prifly imports, with a panel for each the manifest names", () => {
  expect(typeof module.activate).toBe("function");
  expect(manifest.panels.map(({ id }) => id)).toEqual(["iphone", "ipad"]);
  expect(fake.tools().map((tool) => tool.name)).toEqual(["ios_screenshot"]);
});

test("the panel's page gets the way in, and the log never does", async () => {
  const { port, key } = await preview();
  const entered = await fetch(`http://127.0.0.1:${port}/enter?key=${key}`, { redirect: "manual" });
  expect(entered.status).toBe(303);
  const logged = JSON.stringify(fake.logs);
  expect(logged).toContain(String(port));
  expect(logged).not.toContain(key);
  expect(JSON.stringify(await preview())).not.toContain(TOKEN);
});

test("a choice is kept in prifly's state, for each window its own", async () => {
  const chosen = { model: "ipad-mini", landscape: true, look: "dark" };
  await ask("ipad", { path: "choice", body: chosen });
  expect(fake.documents.get("choice-ipad")).toEqual(chosen);
  expect((await preview("ipad")).choice).toEqual(chosen);
  expect((await preview("iphone")).choice).toMatchObject({ model: "iphone-17" });
});

test("Screenshot gives the picture and saves it", async () => {
  const { port } = await preview();
  pages.push(windowOf(port, "iphone-17", "w1"), windowOf(port, "iphone-se", "w2"));
  const shot = (await ask("iphone", { path: "screenshot", body: { panel: "w1" } })) as Record<
    string,
    string
  >;
  expect(shot).toMatchObject({ ok: true, width: 1206, height: 2622 });
  expect(shot["path"]).toStartWith(join(folder, "pictures", "iPhone 17 "));
  const file = await Bun.file(shot["path"] ?? "").bytes();
  expect(Buffer.from(file).toString("base64")).toBe(shot["png"] ?? "");
});

test("a picture that cannot be saved still comes, and says so", async () => {
  const { port } = await preview();
  pages.push(windowOf(port, "iphone-17", "w1"));
  await writeFile(join(folder, "pictures"), "a file where the folder should be");
  const shot = (await ask("iphone", { path: "screenshot", body: { panel: "w1" } })) as object;
  expect(shot).toMatchObject({ ok: true, notSaved: expect.any(String), png: expect.any(String) });
  expect(shot).not.toHaveProperty("path");
});

test("only web links are opened, and unknown asks are refused", async () => {
  for (const url of ["file:///etc/passwd", "javascript:1", "", "whatsapp://send"]) {
    expect(await ask("iphone", { path: "link", body: { url } })).toEqual({ ok: false });
  }
  expect(ask("iphone", { path: "nope" })).rejects.toThrow("no api/nope");
  expect(() => ask("watch", {})).toThrow("no other");
});

test("the tool saves the open preview's picture where the session reads it", async () => {
  const { port } = await preview("iphone", "w1");
  pages.push(windowOf(port, "iphone-17", "w1"));
  const said = await fake.callTool("ios_screenshot", { device: "iphone" });
  const path = /: (\/\S+\.png)\n/.exec(said)?.[1] ?? "";
  expect(said).toContain("iPhone 17, 1206x2622 px");
  expect(said).toContain("Read that file");
  expect(Buffer.from(await Bun.file(path).bytes()).equals(pngOf(1206, 2622))).toBe(true);
});

test("the tool names the button to press when the window is not open", async () => {
  expect(await fake.callTool("ios_screenshot", { device: "ipad" })).toBe(
    "The iPad window is not open: ask the user to press the iPad button in prifly's status bar, then call this again.",
  );
  expect(await fake.callTool("ios_screenshot", { device: "watch" })).toContain(
    '"iphone" or "ipad"',
  );
});

test("the tool says a window open in a browser cannot be pictured", async () => {
  await preview("ipad", "w9");
  expect(await fake.callTool("ios_screenshot", { device: "ipad" })).toContain(
    "not in one of prifly's own app windows",
  );
});

test("a failed capture is said as it is, and a fault of ours is thrown", async () => {
  const model = modelById("iphone-17");
  if (model === undefined) throw new Error("no iphone-17");
  const toolOf = (error: Error): ExtensionTool =>
    screenshotTool({ shoot: () => Promise.reject(error), isOpen: () => false, cwdOf: () => null });
  const context = { session: "s", scratchpad: folder } as Parameters<ExtensionTool["call"]>[1];
  const args = { device: "iphone" };
  expect(
    await toolOf(new CaptureProblem("failed", "No picture: timed out.")).call(args, context),
  ).toBe("No picture: timed out.");
  expect(toolOf(new Error("a fault")).call(args, context)).rejects.toThrow("a fault");
});

test("a stopped extension answers nothing more", async () => {
  const { port } = await preview();
  stop();
  expect(() => ask("iphone", {})).toThrow("not running");
  expect(fetch(`http://127.0.0.1:${port}/ui/`)).rejects.toThrow();
});

test("a Windows host's file is named as a WSL session opens it", () => {
  const path = "C:\\Users\\j\\AppData\\Local\\Temp\\claude\\p\\s\\scratchpad\\iPhone.png";
  expect(pathFor(path, "/home/j/src")).toBe(
    "/mnt/c/Users/j/AppData/Local/Temp/claude/p/s/scratchpad/iPhone.png",
  );
  expect(pathFor(path, "C:\\src")).toBe(path);
  expect(pathFor(path, null)).toBe(path);
  expect(pathFor("/tmp/claude/a.png", "/home/j")).toBe("/tmp/claude/a.png");
});

test("a picture's name holds nothing Windows refuses", () => {
  const name = shotName('iPad Pro 13"', new Date(2026, 11, 6, 5, 4, 3, 21));
  expect(name).toBe("iPad Pro 13 inch 2026-12-06 05.04.03.021.png");
});
