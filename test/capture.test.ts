import { afterEach, expect, test } from "bun:test";
import { clipOf, pngSize } from "../capture/clip";
import { type FrameTree, previewsIn } from "../capture/find-frame";
import type { CaptureProblem } from "../capture/problem";
import { takeShot } from "../capture/take";
import { fitScale, MODELS, screenOf } from "../panel/devices.js";
import { type FakePage, fakeDevtools, pngOf } from "./fake-devtools";

const OWN = "http://127.0.0.1:5555";
const owns = (url: string) => url.startsWith(`${OWN}/`);

const windowWith = (name: string, url = `${OWN}/ui/`): FrameTree => ({
  frame: { id: "top", url: "http://127.0.0.1:4202/" },
  childFrames: [
    {
      frame: { id: "panel", url: "http://127.0.0.1:4201/extension-panel/ios-preview/iphone/" },
      childFrames: [{ frame: { id: "device", url, name } }],
    },
  ],
});

const IPHONE: FakePage = {
  id: "phone-window",
  url: "http://127.0.0.1:4202/",
  tree: windowWith("prifly-ios:iphone-17:w1"),
  box: { x: 33, y: 112, width: 402 * 0.87, height: 874 * 0.87, cssHeight: 874 },
};
const OTHER: FakePage = {
  id: "main-window",
  url: "http://127.0.0.1:4202/",
  tree: { frame: { id: "m", url: "http://127.0.0.1:4202/" } },
};
const WEBSITE: FakePage = { ...OTHER, id: "website", url: "https://example.com/" };

let devtools: ReturnType<typeof fakeDevtools> | undefined;
afterEach(() => {
  devtools?.stop();
  devtools = undefined;
});

const shoot = (pages: FakePage[], panel = "w1") => {
  devtools = fakeDevtools(pages);
  const { port } = devtools;
  return takeShot({ owns, port, pick: (found) => found.find((each) => each.panel === panel) });
};

const problem = (shot: Promise<unknown>) =>
  shot.then(
    () => Promise.reject(new Error("there was a picture")),
    (error: CaptureProblem) => error,
  );

const boxQuad = (x: number, y: number, width: number, height: number) => [
  ...[x, y, x + width, y],
  ...[x + width, y + height, x, y + height],
];

test("the clip is in the window's own pixels when the page is zoomed", () => {
  const plain = clipOf(boxQuad(10, 20, 200, 400), { width: 1200, zoom: 1, pixelRatio: 2 });
  const zoomed = clipOf(boxQuad(10, 20, 200, 400), { width: 1200, zoom: 1.25, pixelRatio: 2 });
  expect(plain).toEqual({ x: 10.5, y: 21, width: 199, height: 398, scale: 1200 / 398 });
  expect(zoomed).toEqual({ x: 13.125, y: 26.25, width: 248.75, height: 497.5, scale: 1200 / 398 });
});

test("a box with no room for a picture has no clip", () => {
  const wanted = { width: 1, zoom: 1, pixelRatio: 1 };
  expect(clipOf(boxQuad(0, 0, 0, 0), wanted)).toBeNull();
  expect(clipOf(boxQuad(5, 5, 2, 2), wanted)).toBeNull();
});

test("every device's clip keeps a window pixel off the outline and gives the exact size", () => {
  for (const model of MODELS) {
    for (const landscape of [false, true]) {
      for (const pixelRatio of [1, 1.25, 1.5, 1.75, 2]) {
        const screen = screenOf(model, landscape);
        const fit = fitScale(model, landscape, { width: 820, height: 870 });
        const [x, y, width, height] = [37.4, 112.7, screen.width * fit, screen.height * fit];
        const wanted = { width: screen.width * model.scale, zoom: 1, pixelRatio };
        const clip = clipOf(boxQuad(x, y, width, height), wanted);
        if (clip === null) throw new Error("no clip");
        const inside = [
          clip.x - x,
          clip.y - y,
          x + width - (clip.x + clip.width),
          y + height - (clip.y + clip.height),
        ];
        for (const gap of inside) {
          expect(gap * pixelRatio).toBeGreaterThan(0.999);
          expect(gap * pixelRatio).toBeLessThan(2.3);
        }
        const drawn = clip.scale * pixelRatio;
        expect(clip.width * drawn).toBeCloseTo(screen.width * model.scale, 6);
        expect(clip.height * drawn).toBeCloseTo(screen.height * model.scale, 6);
      }
    }
  }
});

test("a PNG's size is read from its header, and only a PNG's", () => {
  expect(pngSize(pngOf(1206, 2622))).toEqual({ width: 1206, height: 2622 });
  expect(pngSize(new Uint8Array(40))).toBeNull();
  expect(pngSize(new Uint8Array(3))).toBeNull();
});

test("the preview is found by its name and this server's address, both", () => {
  expect(previewsIn(windowWith("prifly-ios:iphone-17:w1"), owns)).toMatchObject([
    { frameId: "device", panelFrameId: "panel", panel: "w1", model: { id: "iphone-17" } },
  ]);
  expect(previewsIn(windowWith("something"), owns)).toEqual([]);
  expect(previewsIn(windowWith("prifly-ios:iphone-17:w1", "http://127.0.0.1:1/"), owns)).toEqual(
    [],
  );
});

test("a picture is the device's exact size, whatever the window's scale and zoom", async () => {
  for (const [pixelRatio, zoom] of [
    [1, 1],
    [1.25, 1],
    [2.2, 1.1],
  ] as const) {
    const shot = await shoot([OTHER, { ...IPHONE, pixelRatio, zoom }]);
    expect([shot.width, shot.height]).toEqual([1206, 2622]);
    devtools?.stop();
  }
});

test("a turned iPad's picture is turned", async () => {
  const shot = await shoot([
    {
      ...IPHONE,
      tree: windowWith("prifly-ios:ipad-11:w1"),
      box: { x: 5, y: 5, width: 590, height: 410, cssHeight: 820 },
    },
  ]);
  expect([shot.width, shot.height]).toEqual([2360, 1640]);
});

test("other pages are only looked at, websites not even that, and the panel is put back", async () => {
  await shoot([OTHER, WEBSITE, IPHONE]);
  const on = (page: string) => devtools?.sent.filter((each) => each.page === page) ?? [];
  expect(on("main-window").map(({ method }) => method)).toEqual([
    "Target.attachToTarget",
    "Page.getFrameTree",
  ]);
  expect(on("website")).toEqual([]);
  const run = on("phone-window").filter(({ method }) => method === "Runtime.evaluate");
  expect(run.map(({ params }) => String(params["expression"]))).toEqual([
    expect.stringContaining('classList.add("shooting")'),
    expect.stringContaining('classList.remove("shooting")'),
  ]);
  expect(devtools?.sent.some(({ method }) => method.startsWith("Emulation."))).toBe(false);
});

test("a picture of the wrong size is refused, and the panel put back all the same", async () => {
  const bent = { ...IPHONE, box: { x: 0, y: 0, width: 200, height: 300, cssHeight: 874 } };
  const why = await problem(shoot([bent]));
  expect(why.kind).toBe("failed");
  expect(why.message).toContain("not the device's 1206x2622");
  expect(devtools?.sent.at(-1)?.params["expression"]).toContain("remove");
});

test("no window, and no app at all, are told apart", async () => {
  expect((await problem(shoot([OTHER]))).kind).toBe("not-found");
  expect((await problem(shoot([IPHONE], "another"))).kind).toBe("not-found");
  const port = devtools?.port ?? 0;
  devtools?.stop();
  const none = await problem(takeShot({ owns, port, pick: () => undefined }));
  expect(none.kind).toBe("no-app-window");
  expect(none.message).toContain("not in a browser");
});
