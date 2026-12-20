import { expect, test } from "bun:test";
import { join } from "node:path";
import { runInNewContext } from "node:vm";

const SCRIPT = await Bun.file(join(import.meta.dir, "../shell/preview-boot.js")).text();

type Listener = (event: unknown) => void;
type Preview = { hostName: string; device: string; insets: number[]; look: string };
type Message = Record<string, unknown>;

/** The page's window as far as the script reaches it. */
type PageWindow = {
  name: string;
  parent: { postMessage(message: Message): void };
  location: { hash: string; search: string; pathname: string; href: string; origin: string };
  history: { state: null; replaceState(state: null, title: string, to: string): void };
  navigator: { userAgent?: string; platform?: string; maxTouchPoints?: number };
  addEventListener(type: string, listener: Listener): void;
  dispatchEvent(event: { type: string }): void;
  open?: (address: string) => unknown;
  priflyPreview?: Preview;
  priflyPhone?: unknown;
  window?: PageWindow;
};

/** The script run against a stand-in for the page's window: there is no browser here. */
function boot(name: string, hash: string) {
  const sent: Message[] = [];
  const replaced: string[] = [];
  const heard = new Map<string, Listener[]>();
  const dispatched: string[] = [];
  const appended: string[] = [];
  class PointerEvent {
    get pointerType() {
      return "mouse";
    }
  }
  const window: PageWindow = {
    name,
    parent: { postMessage: (message) => void sent.push(message) },
    location: {
      hash,
      search: "?a=1",
      pathname: "/ui/mobile/session/abc",
      href: "http://127.0.0.1:1/x",
      origin: "http://127.0.0.1:1",
    },
    history: { state: null, replaceState: (_state, _title, to) => void replaced.push(to) },
    navigator: {},
    addEventListener: (type, listener) =>
      void heard.set(type, [...(heard.get(type) ?? []), listener]),
    dispatchEvent: (event) => void dispatched.push(event.type),
  };
  window.window = window;
  const document = {
    head: { append: (node: { textContent: string }) => void appended.push(node.textContent) },
    createElement: () => ({ textContent: "" }),
  };
  const Event = class {
    readonly type: string;
    constructor(type: string) {
      this.type = type;
    }
  };
  runInNewContext(SCRIPT, { window, document, PointerEvent, URL, URLSearchParams, Event });
  const tell = (type: string, event: unknown) => {
    for (const listener of heard.get(type) ?? []) listener(event);
  };
  return { window, sent, replaced, dispatched, appended, tell, PointerEvent };
}

const ask = "#insets=47,0,34,0&look=dark&host=Jimmys%20PC";
const rotated = { type: "prifly-ios-insets", insets: [0, 20, 20, 20] };

test("the page is told its device, safe area, look and host before it runs", () => {
  const { window, replaced } = boot("prifly-ios:iphone-17:p1", ask);
  expect(window.priflyPreview).toEqual({
    hostName: "Jimmys PC",
    device: "iPhone",
    insets: [47, 0, 34, 0],
    look: "dark",
  });
  // The fragment goes; the path and the query, which the router reads, stay.
  expect(replaced).toEqual(["/ui/mobile/session/abc?a=1"]);
});

test("an iPad, a missing host and a missing look are answered with the defaults", () => {
  const { window } = boot("prifly-ios:ipad-11:p1", "#insets=24,0,20,0");
  expect(window.priflyPreview).toEqual({
    hostName: "this PC",
    device: "iPad",
    insets: [24, 0, 20, 0],
    look: "light",
  });
});

test("a rotate from the panel changes the insets, and the page is told by an event", () => {
  const { window, dispatched, tell } = boot("prifly-ios:ipad-11:p1", ask);
  // A message from another window is not the panel's.
  tell("message", { source: {}, data: rotated });
  expect(window.priflyPreview?.insets).toEqual([47, 0, 34, 0]);
  expect(dispatched).toEqual([]);
  tell("message", { source: window.parent, data: rotated });
  expect(window.priflyPreview?.insets).toEqual([0, 20, 20, 20]);
  expect(dispatched).toEqual(["prifly-preview-insets"]);
});

test("it says it loaded, answers as an iOS web view, and leaves out the old page's keys", () => {
  const { window, sent, appended } = boot("prifly-ios:iphone-17:p1", ask);
  expect(sent).toEqual([{ type: "prifly-ios", op: "loaded" }]);
  expect(window.navigator.platform).toBe("iPhone");
  expect(window.navigator.maxTouchPoints).toBe(5);
  expect(window.navigator.userAgent).toContain("iPhone; CPU iPhone OS");
  expect(appended.join("")).toContain("scrollbar-width:none");
  expect(window.priflyPhone).toBeUndefined();
});

test("a mouse press is a touch, and a link out of the page goes to the panel", () => {
  const { window, sent, tell, PointerEvent } = boot("prifly-ios:iphone-17:p1", ask);
  expect(new PointerEvent().pointerType).toBe("touch");
  let prevented = false;
  tell("click", {
    target: { closest: () => ({ href: "https://example.com/a" }) },
    preventDefault: () => {
      prevented = true;
    },
  });
  expect(prevented).toBe(true);
  window.open?.("https://example.org/");
  // A link inside the page stays in it.
  tell("click", { target: { closest: () => ({ href: "http://127.0.0.1:1/other" }) } });
  expect(sent.slice(1)).toEqual([
    { type: "prifly-ios", op: "link", url: "https://example.com/a" },
    { type: "prifly-ios", op: "link", url: "https://example.org/" },
  ]);
});
