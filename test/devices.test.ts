import { expect, test } from "bun:test";
import {
  bezelOf,
  choiceOf,
  fitScale,
  frameName,
  MODELS,
  modelById,
  modelsOf,
  readFrameName,
  screenOf,
} from "../panel/devices.js";

const model = (id: string) => {
  const found = modelById(id);
  if (found === undefined) throw new Error(`no ${id}`);
  return found;
};

test("the screens are the devices' own", () => {
  expect(MODELS.map(({ id, width, height, scale }) => [id, width, height, scale])).toEqual([
    ["iphone-17", 402, 874, 3],
    ["iphone-17-pro-max", 440, 956, 3],
    ["iphone-se", 375, 667, 2],
    ["ipad-11", 820, 1180, 2],
    ["ipad-mini", 744, 1133, 2],
    ["ipad-pro-13", 1032, 1376, 2],
  ]);
  expect(screenOf(model("iphone-se"), false).insets.bottom).toBe(0);
});

test("an iPad turns and an iPhone does not", () => {
  expect(screenOf(model("ipad-11"), true)).toMatchObject({ width: 1180, height: 820 });
  expect(screenOf(model("iphone-17"), true)).toMatchObject({ width: 402, height: 874 });
});

test("every device fits its place, outline and all, and is never enlarged", () => {
  for (const each of MODELS) {
    for (const landscape of [false, true]) {
      for (const place of [
        { width: 456, height: 840 },
        { width: 836, height: 840 },
        { width: 4000, height: 4000 },
      ]) {
        const fit = fitScale(each, landscape, place);
        const screen = screenOf(each, landscape);
        const bezel = bezelOf(each);
        expect(fit).toBeLessThanOrEqual(1);
        expect((screen.width + 2 * bezel.side) * fit).toBeLessThanOrEqual(place.width + 0.001);
        expect((screen.height + bezel.top + bezel.bottom) * fit).toBeLessThanOrEqual(
          place.height + 0.001,
        );
      }
    }
  }
  expect(fitScale(model("iphone-17"), false, { width: 4000, height: 4000 })).toBe(1);
});

test("a saved choice is read tolerantly", () => {
  const first = { model: "iphone-17", landscape: false, look: "window" };
  for (const saved of [null, undefined, "x", {}, { model: "ipad-11", landscape: true, look: 3 }]) {
    expect(choiceOf("iphone", saved)).toEqual(first as ReturnType<typeof choiceOf>);
  }
  const kept = { model: "ipad-mini", landscape: true, look: "dark" as const };
  expect(choiceOf("ipad", kept)).toEqual(kept);
  expect(modelsOf("ipad")).toHaveLength(3);
});

test("a frame's name says its model and its window", () => {
  expect(readFrameName(frameName("ipad-mini", "w1"))).toMatchObject({
    model: { id: "ipad-mini" },
    panel: "w1",
  });
  for (const name of ["", "prifly-ios:ipad-mini", "other:ipad-mini:w1", "prifly-ios:nokia:w1"]) {
    expect(readFrameName(name)).toBeNull();
  }
});
