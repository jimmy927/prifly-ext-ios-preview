// The device drawn round the page: its size, outline, status bar and the scale that fits it.

import { bezelOf, fitScale, modelById, screenOf } from "./devices.js";
import { statusSigns } from "./icons.js";

const $ = (id) => document.getElementById(id);
const px = (value) => `${value}px`;

/** Lays the chosen device out in the middle of its place. */
export function layDevice({ model: id, landscape }) {
  const model = modelById(id);
  const stage = $("stage").getBoundingClientRect();
  const place = { width: stage.width - 24, height: stage.height - 20 };
  const { width, height } = screenOf(model, landscape);
  const bezel = bezelOf(model);
  const whole = { width: width + 2 * bezel.side, height: height + bezel.top + bezel.bottom };
  const fit = fitScale(model, landscape, place);

  const device = $("device");
  device.toggleAttribute("data-island", model.island);
  device.toggleAttribute("data-home", model.homeBar);
  device.style.setProperty("--radius", px(model.radius));
  device.style.setProperty("--bezel", px(bezel.side));
  device.style.setProperty("--top", px(model.top));
  device.style.width = px(whole.width);
  device.style.height = px(whole.height);
  device.style.transform = `scale(${fit})`;
  device.style.left = px(Math.round((stage.width - whole.width * fit) / 2));
  device.style.top = px(Math.round((place.height - whole.height * fit) / 2) + 4);

  const screen = $("screen");
  screen.style.left = px(bezel.side);
  screen.style.top = px(bezel.top);
  screen.style.width = px(width);
  screen.style.height = px(height);
}

export function drawStatusBar(device) {
  $("signs").innerHTML = statusSigns(device);
  const tick = () => {
    const now = new Date();
    const time = now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    const day = now.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
    $("time").textContent = device === "ipad" ? `${time}  ${day}` : time.replace(/\s?[AP]M$/i, "");
  };
  tick();
  setInterval(tick, 5_000);
}

/** The page says which it draws: the status bar's words and the screen behind it follow. */
export function drawMode(mode) {
  $("screen").dataset.mode = mode;
}
