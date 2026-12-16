// Lucide's shapes (ISC licence), drawn inline: the panel loads nothing from elsewhere.

const SHAPES = {
  monitor:
    '<rect width="20" height="14" x="2" y="3" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
  moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  reload:
    '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  // A tablet with a turning arrow, so that it is not taken for Reload.
  rotate:
    '<rect width="12" height="16" x="2" y="6" rx="2"/><path d="M14 2a7 7 0 0 1 7 7v2"/><path d="m17.5 8.5 3.5 3.5 2-3.5"/>',
  camera:
    '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
};

const svg = (box, shapes) => `<svg viewBox="${box}" aria-hidden="true">${shapes}</svg>`;

export function drawIcons() {
  for (const at of document.querySelectorAll("[data-icon]")) {
    at.insertAdjacentHTML("afterbegin", svg("0 0 24 24", SHAPES[at.dataset.icon]));
  }
}

const SIGNAL = svg(
  "0 0 18 12",
  '<rect x="0" y="8" width="3" height="4" rx="1"/><rect x="5" y="5.5" width="3" height="6.5" rx="1"/><rect x="10" y="3" width="3" height="9" rx="1"/><rect x="15" y="0" width="3" height="12" rx="1"/>',
);
const WIFI = svg(
  "0 0 17 12",
  '<g style="fill:none;stroke:currentColor;stroke-width:1.9"><path d="M1.2 4.4a10.4 10.4 0 0 1 14.6 0"/><path d="M4 7.3a6.4 6.4 0 0 1 9 0"/></g><circle cx="8.5" cy="10.3" r="1.5"/>',
);
const BATTERY = svg(
  "0 0 27 12",
  '<path fill-rule="evenodd" d="M3.5 0h17A3.5 3.5 0 0 1 24 3.500v5a3.5 3.5 0 0 1-3.5 3.500h-17A3.5 3.5 0 0 1 0 8.500v-5A3.5 3.5 0 0 1 3.5 0Zm0 1A2.5 2.5 0 0 0 1 3.500v5A2.5 2.5 0 0 0 3.5 11h17A2.5 2.5 0 0 0 23 8.500v-5A2.5 2.5 0 0 0 20.5 1Z"/><rect x="2" y="2" width="20" height="8" rx="1.8"/><path d="M25.2 4v4c.8-.3 1.3-1.1 1.3-2s-.5-1.7-1.3-2Z"/>',
);

/** The right end of the status bar; an iPad here is on Wi-Fi alone. */
export const statusSigns = (device) =>
  device === "ipad" ? WIFI + BATTERY : SIGNAL + WIFI + BATTERY;
