// An iPhone or iPad window: the toolbar, and the app's page in the device's screen. The page comes
// from the extension's own server, whose key, and at times port, is new at each host start, so they are
// asked for again every few seconds and a new server means a new page.

import { drawMode, drawStatusBar, layDevice } from "./device.js";
import { choiceOf, frameName, modelById, modelsOf, screenOf } from "./devices.js";
import { drawIcons } from "./icons.js";
import { followWindow, windowMode } from "./look.js";
import { screenshotToClipboard } from "./screenshot.js";
import { answerVoice } from "./voice.js";

const $ = (id) => document.getElementById(id);
const device = document.documentElement.dataset.device;
const named = device === "ipad" ? "iPad" : "iPhone";
/** This open window's own, so that its screenshot is of it and no other. */
const panelId = crypto.randomUUID();

const ASK_MS = 3_000;
const LOAD_MS = 15_000;
const NOTE_MS = 20_000;
const HOST_NAME = "this PC";
const LIVE = "This is your real prifly: what you send here is really sent.";
const NOT_LOADED =
  "The page did not load. If it opened in your browser instead, prifly's app does not allow its address.";
const NO_HOST = "prifly's host does not answer. It is tried again every few seconds.";

let choice = choiceOf(device, null);
let server = null;
let frame = null;
let loadTimer;
let noteTimer;

async function ask(path, body) {
  const sent = body === undefined ? {} : { method: "POST", body: JSON.stringify(body) };
  const response = await fetch(`api/${path}`, sent);
  const answer = await response.json();
  if (!response.ok) throw new Error(answer?.error ?? `prifly answered ${response.status}`);
  return answer;
}

function note(text, tone = "good") {
  clearTimeout(noteTimer);
  $("note").textContent = text;
  $("note").title = text;
  $("note").dataset.tone = tone;
  if (text !== LIVE) noteTimer = setTimeout(() => note(LIVE), NOTE_MS);
}

function cover(state, text = "") {
  clearTimeout(loadTimer);
  $("cover").dataset.state = state;
  $("cover-text").textContent = text;
  $("retry").disabled = state !== "failed";
}

const wantedMode = () => (choice.look === "window" ? windowMode() : choice.look);

function insets() {
  const { top, right, bottom, left } = screenOf(modelById(choice.model), choice.landscape).insets;
  return [top, right, bottom, left];
}

/** The app's page, anew: the key goes in the address once and is gone from it after. */
function loadPage() {
  const look = wantedMode();
  drawMode(look);
  cover("loading", `Opening prifly on the ${named}`);
  loadTimer = setTimeout(() => cover("failed", NOT_LOADED), LOAD_MS);
  frame = document.createElement("iframe");
  frame.name = frameName(choice.model, panelId);
  frame.title = `prifly on the ${named}`;
  frame.allow = "clipboard-write; microphone; autoplay";
  const { hostname } = window.location;
  // The app shows which computer it is paired with; the preview is this one, and its name is not at hand.
  const told = new URLSearchParams({ insets: insets().join(","), look, host: HOST_NAME });
  frame.src = `http://${hostname}:${server.port}/enter?key=${server.key}#${told}`;
  $("page").replaceChildren(frame);
}

function drawControls() {
  $("model").value = choice.model;
  for (const button of document.querySelectorAll("[data-look]")) {
    button.setAttribute("aria-pressed", String(button.dataset.look === choice.look));
  }
  layDevice(choice);
}

/** Drawn at once; a choice that could not be kept is said, and holds while the window is open. */
function choose(change) {
  choice = choiceOf(device, { ...choice, ...change });
  drawControls();
  ask("choice", choice).catch((error) => note(`Not remembered: ${error.message}`, "bad"));
}

function chooseModel(id) {
  choose({ model: id });
  if (server !== null) loadPage();
}

function chooseLook(look) {
  const before = wantedMode();
  choose({ look });
  if (server !== null && wantedMode() !== before) loadPage();
}

function sendInsets() {
  frame?.contentWindow?.postMessage({ type: "prifly-ios-insets", insets: insets() }, "*");
}

function rotate() {
  choose({ landscape: !choice.landscape });
  sendInsets();
}

async function screenshot() {
  $("shot").disabled = true;
  try {
    const said = await screenshotToClipboard(() => ask("screenshot", { panel: panelId }));
    note(said.text, said.tone);
  } catch (error) {
    note(`No picture: ${error.message}`, "bad");
  } finally {
    $("shot").disabled = false;
  }
}

async function openLink(url) {
  const { ok } = await ask("link", { url });
  note(ok ? "Opened in your browser, as the app does." : "The link could not be opened.");
}

const fromPage = {
  loaded: () => {
    cover("off");
    // A page that loaded itself again has lost what its address said.
    sendInsets();
  },
  failed: ({ text }) => cover("failed", String(text)),
  // The old page's, which a host without the native build still serves.
  settings: () =>
    note(`The app's own settings are a screen of the ${named}'s: they are not in this preview.`),
  link: ({ url }) => openLink(String(url)).catch((error) => note(error.message, "bad")),
  // Likewise: the native page reports no theme, it takes `look` from the address.
  theme: ({ mode, chosen }) => {
    drawMode(mode === "dark" ? "dark" : "light");
    const picked = chosen === mode && mode !== wantedMode();
    if (picked) choose({ look: mode });
  },
};

window.addEventListener("message", (event) => {
  if (frame === null || event.source !== frame.contentWindow) return;
  if (event.data?.type === "prifly-ios") fromPage[event.data.op]?.(event.data);
});

/** Where the server is now; the page is loaded when that is new, or asked for again. */
async function askServer() {
  try {
    const now = await ask(`preview?panel=${panelId}`);
    const moved = server === null || now.port !== server.port || now.key !== server.key;
    if (server === null) {
      choice = choiceOf(device, now.choice);
      drawControls();
    }
    server = { port: now.port, key: now.key };
    if ($("note").textContent === NO_HOST) note(LIVE);
    if (moved) loadPage();
  } catch {
    if (server === null) cover("failed", NO_HOST);
    else note(NO_HOST, "bad");
  }
}

function retry() {
  if (server !== null) loadPage();
  else {
    cover("loading", `Opening prifly on the ${named}`);
    askServer();
  }
}

function addRotate() {
  const button = document.createElement("button");
  button.type = "button";
  button.id = "rotate";
  button.className = "icon";
  button.dataset.icon = "rotate";
  button.setAttribute("aria-label", "Rotate");
  button.title = "Turn the iPad";
  button.addEventListener("click", rotate);
  $("model").after(button);
}

document.title = named;
if (device === "ipad") addRotate();
drawIcons();
$("model").append(...modelsOf(device).map(({ id, label }) => new Option(label, id)));
$("model").addEventListener("change", () => chooseModel($("model").value));
for (const button of document.querySelectorAll("[data-look]")) {
  button.addEventListener("click", () => chooseLook(button.dataset.look));
}
$("reload").addEventListener("click", retry);
$("retry").addEventListener("click", retry);
$("shot").addEventListener("click", screenshot);
new ResizeObserver(() => layDevice(choice)).observe($("stage"));
followWindow(() => {
  if (choice.look === "window" && server !== null) loadPage();
});
answerVoice([
  {
    id: "model",
    name: "model",
    at: $("model"),
    press: () => {
      const models = modelsOf(device);
      const at = models.findIndex(({ id }) => id === choice.model);
      chooseModel(models[(at + 1) % models.length].id);
    },
  },
  ...(device === "ipad" ? [{ id: "rotate", name: "rotate", at: $("rotate") }] : []),
  ...[...document.querySelectorAll("[data-look]")].map((at) => ({
    id: at.dataset.look,
    name: at.dataset.look === "window" ? "window look" : at.dataset.look,
    at,
  })),
  { id: "reload", name: "reload", at: $("reload") },
  { id: "screenshot", name: "screenshot", at: $("shot") },
]);

drawStatusBar(device);
drawControls();
note(LIVE);
cover("loading", `Opening prifly on the ${named}`);
askServer();
setInterval(askServer, ASK_MS);
