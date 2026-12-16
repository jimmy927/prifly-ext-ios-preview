// The devices the windows can be, in CSS pixels held upright: their screens' size, pixel scale and
// safe area. The iPhones' numbers are useyourloaf.com's, measured in the Simulator; the iPads' are
// its 24 px status bar and 20 px home bar, which later iPadOS versions may have changed.

/**
 * @typedef {{ id: string, device: "iphone" | "ipad", label: string, width: number, height: number,
 *   scale: number, top: number, bottom: number, radius: number, island: boolean, homeBar: boolean }} Model
 * @typedef {{ model: string, landscape: boolean, look: "window" | "light" | "dark" }} Choice
 */

/** @type {readonly Model[]} */
export const MODELS = [
  {
    id: "iphone-17",
    device: "iphone",
    label: "iPhone 17",
    width: 402,
    height: 874,
    scale: 3,
    top: 62,
    bottom: 34,
    radius: 55,
    island: true,
    homeBar: true,
  },
  {
    id: "iphone-17-pro-max",
    device: "iphone",
    label: "iPhone 17 Pro Max",
    width: 440,
    height: 956,
    scale: 3,
    top: 62,
    bottom: 34,
    radius: 55,
    island: true,
    homeBar: true,
  },
  {
    id: "iphone-se",
    device: "iphone",
    label: "iPhone SE",
    width: 375,
    height: 667,
    scale: 2,
    top: 20,
    bottom: 0,
    radius: 0,
    island: false,
    homeBar: false,
  },
  {
    id: "ipad-11",
    device: "ipad",
    label: 'iPad 11"',
    width: 820,
    height: 1180,
    scale: 2,
    top: 24,
    bottom: 20,
    radius: 25,
    island: false,
    homeBar: true,
  },
  {
    id: "ipad-mini",
    device: "ipad",
    label: "iPad mini",
    width: 744,
    height: 1133,
    scale: 2,
    top: 24,
    bottom: 20,
    radius: 22,
    island: false,
    homeBar: true,
  },
  {
    id: "ipad-pro-13",
    device: "ipad",
    label: 'iPad Pro 13"',
    width: 1032,
    height: 1376,
    scale: 2,
    top: 24,
    bottom: 20,
    radius: 30,
    island: false,
    homeBar: true,
  },
];

/** @param {string} device */
export const modelsOf = (device) => MODELS.filter((model) => model.device === device);

/** @param {string} id */
export const modelById = (id) => MODELS.find((model) => model.id === id);

/**
 * The screen as it is held. An iPhone stays upright: its app is upright only.
 * @param {Model} model
 * @param {boolean} landscape
 */
export function screenOf(model, landscape) {
  const turned = landscape && model.device === "ipad";
  return {
    width: turned ? model.height : model.width,
    height: turned ? model.width : model.height,
    insets: { top: model.top, right: 0, bottom: model.bottom, left: 0 },
  };
}

/**
 * The outline round the screen. One without a home bar has its button under the screen.
 * @param {Model} model
 */
export function bezelOf(model) {
  if (!model.homeBar) return { side: 14, top: 56, bottom: 72 };
  const side = model.device === "ipad" ? 20 : 12;
  return { side, top: side, bottom: side };
}

/**
 * The scale that fits the device, outline included, in a place; never larger than life.
 * @param {Model} model
 * @param {boolean} landscape
 * @param {{ width: number, height: number }} place
 */
export function fitScale(model, landscape, place) {
  const screen = screenOf(model, landscape);
  const bezel = bezelOf(model);
  const across = place.width / (screen.width + 2 * bezel.side);
  const down = place.height / (screen.height + bezel.top + bezel.bottom);
  return Math.max(0.1, Math.min(1, across, down));
}

/**
 * What was saved, read tolerantly: anything that no longer fits becomes the default.
 * @param {string} device
 * @param {unknown} saved
 * @returns {Choice}
 */
export function choiceOf(device, saved) {
  const given = typeof saved === "object" && saved !== null ? saved : {};
  const models = modelsOf(device);
  const model = models.find((each) => "model" in given && each.id === given.model) ?? models[0];
  const look = "look" in given ? given.look : undefined;
  return {
    model: model?.id ?? "",
    landscape: device === "ipad" && "landscape" in given && given.landscape === true,
    look: look === "light" || look === "dark" ? look : "window",
  };
}

const PREFIX = "prifly-ios";

/**
 * The preview frame's name: how a screenshot finds the right frame among the window's pages.
 * @param {string} model
 * @param {string} panel an id of the open panel's own
 */
export const frameName = (model, panel) => `${PREFIX}:${model}:${panel}`;

/**
 * @param {string} name
 * @returns {{ model: Model, panel: string } | null}
 */
export function readFrameName(name) {
  const [prefix, id = "", panel = ""] = name.split(":");
  const model = prefix === PREFIX ? modelById(id) : undefined;
  return model === undefined || panel === "" ? null : { model, panel };
}
