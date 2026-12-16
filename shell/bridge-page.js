// What the iOS app puts in the page before it loads (prifly's `apps/ios/App/BridgeScript.swift`):
// `window.priflyPhone`. The app also swaps in a `WebSocket` of its own for `/ws`; here the page's
// plain one reaches the preview's server, which carries it on.
//
// The rest makes a desktop Chromium answer as the device's web view does where the page asks. The
// panel says which device through the frame's `name` (`panel/devices.js`), and its insets and look
// through the address's fragment: both are there before the page's first script.

(() => {
  const tell = (message) => window.parent.postMessage({ type: "prifly-ios", ...message }, "*");
  const asked = new URLSearchParams(window.location.hash.slice(1));
  window.history.replaceState(window.history.state, "", window.location.pathname);

  const sides = ["top", "right", "bottom", "left"];
  const layInsets = (values) => {
    sides.forEach((side, at) => {
      const px = Number(values[at]) || 0;
      document.documentElement.style.setProperty(`--prifly-ios-${side}`, `${px}px`);
    });
  };
  layInsets((asked.get("insets") ?? "").split(","));
  window.addEventListener("message", (event) => {
    if (event.source !== window.parent || event.data?.type !== "prifly-ios-insets") return;
    layInsets(event.data.insets);
  });

  // The key the page keeps the reader's light or dark under (`theme/use-theme.ts`).
  const themeKey = "prifly.theme";
  const look = asked.get("look");
  if (look !== null) window.localStorage.setItem(themeKey, look);

  Object.defineProperty(window, "priflyPhone", {
    value: Object.freeze({
      app: "ios",
      version: "preview",
      lastSeenAt: Date.now(),
      openSettings: () => tell({ op: "settings" }),
      // After the page has stored the reader's choice, which a theme with one mode overrules.
      setTheme: (mode) =>
        setTimeout(() => {
          tell({ op: "theme", mode, chosen: window.localStorage.getItem(themeKey) });
        }, 0),
    }),
  });

  const ipad = window.name.includes(":ipad");
  const system = ipad ? "iPad; CPU OS 26_0" : "iPhone; CPU iPhone OS 26_0";
  const answers = {
    userAgent: `Mozilla/5.0 (${system} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148`,
    platform: ipad ? "iPad" : "iPhone",
    maxTouchPoints: 5,
  };
  for (const [name, value] of Object.entries(answers)) {
    Object.defineProperty(window.navigator, name, { get: () => value });
  }

  // The mouse is the finger: a press is a touch's, and nothing waits for a pointer that rests.
  const kind = Object.getOwnPropertyDescriptor(PointerEvent.prototype, "pointerType");
  Object.defineProperty(PointerEvent.prototype, "pointerType", {
    configurable: true,
    get() {
      const said = kind.get.call(this);
      return said === "mouse" ? "touch" : said;
    },
  });

  // A scrollbar takes no width on iOS.
  const style = document.createElement("style");
  style.textContent =
    "*{scrollbar-width:none!important}*::-webkit-scrollbar{display:none!important}";
  document.head.append(style);

  // Links out of the page open in the browser, as the app sends them to Safari.
  const outside = (address) => {
    if (!URL.canParse(address, window.location.href)) return null;
    const url = new URL(address, window.location.href);
    const web = url.protocol === "http:" || url.protocol === "https:";
    return web && url.origin !== window.location.origin ? url.href : null;
  };
  const onClick = (event) => {
    const url = outside(event.target?.closest?.("a[href]")?.href ?? "");
    if (url === null) return;
    event.preventDefault();
    tell({ op: "link", url });
  };
  window.addEventListener("click", onClick, true);
  window.addEventListener("auxclick", onClick, true);
  window.open = (address) => {
    const url = outside(String(address ?? ""));
    if (url !== null) tell({ op: "link", url });
    return null;
  };

  tell({ op: "loaded" });
})();
