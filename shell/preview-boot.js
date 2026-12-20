// What the preview puts in the native app's web page before its bundle runs: `window.priflyPreview`,
// which the app reads in place of the native shell's own answers (device, safe area, look and the
// name of the host it is paired with).
//
// The panel says which device through the frame's `name` (`panel/devices.js`), and its insets, look
// and the host's name through the address's fragment: both are there before the page's first script.
// On a rotate the panel sends the new insets as a message; they are laid in `insets` and the page is
// told by a `prifly-preview-insets` event on the window.
//
// The rest makes a desktop Chromium answer as the device's web view does where the page asks. Its
// `/ws` and its reads are the page's own, at this origin: the server in front of it carries them.

(() => {
  const tell = (message) => window.parent.postMessage({ type: "prifly-ios", ...message }, "*");
  const asked = new URLSearchParams(window.location.hash.slice(1));
  // Kept: the page's own path and query, which the app's router reads.
  const { pathname, search } = window.location;
  window.history.replaceState(window.history.state, "", pathname + search);

  const insetsOf = (values) => [0, 1, 2, 3].map((at) => Number(values?.[at]) || 0);
  const ipad = window.name.includes(":ipad");
  window.priflyPreview = {
    hostName: asked.get("host") || "this PC",
    device: ipad ? "iPad" : "iPhone",
    insets: insetsOf((asked.get("insets") ?? "").split(",")),
    look: asked.get("look") === "dark" ? "dark" : "light",
  };

  window.addEventListener("message", (event) => {
    if (event.source !== window.parent || event.data?.type !== "prifly-ios-insets") return;
    window.priflyPreview.insets = insetsOf(event.data.insets);
    window.dispatchEvent(new Event("prifly-preview-insets"));
  });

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

  // A scrollbar takes no width on iOS. The script runs in the head, before the body is there.
  const style = document.createElement("style");
  style.textContent =
    "*{scrollbar-width:none!important}*::-webkit-scrollbar{display:none!important}";
  (document.head ?? document.documentElement).append(style);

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
