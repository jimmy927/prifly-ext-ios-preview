import { expect, test } from "bun:test";
import { isMobilePage, isUiPage, phonePath } from "../shell/phone-paths";

test("the native app's index and its deep links are its page, its files are not", () => {
  const pages = [
    "/ui/mobile/",
    "/ui/mobile",
    "/ui/mobile/?a=1",
    "/ui/mobile/index.html",
    "/ui/mobile/session/abc",
    "/ui/mobile/session/abc?x=1.5",
    "/ui/mobile/session/a.b/",
  ];
  const files = [
    "/ui/mobile/_expo/static/js/web/entry-1.js",
    "/ui/mobile/assets/icon.png",
    "/ui/mobile/session/a.b",
    "/ui/mobile/session/a%2Eb",
    "/ui/mobile/session/a%252Eb",
    "/ui/mobilex/",
    "/ui/",
    "/media/x",
  ];
  for (const path of pages) expect([path, isMobilePage(path)]).toEqual([path, true]);
  for (const path of files) expect([path, isMobilePage(path)]).toEqual([path, false]);
});

test("the old page is still a page, and the native one's paths are a phone's to read", () => {
  expect(isUiPage("/ui/")).toBe(true);
  expect(isUiPage("/ui/index.html?x=1")).toBe(true);
  expect(isUiPage("/ui/mobile/session/abc")).toBe(true);
  expect(isUiPage("/ui/assets/index-1.js")).toBe(false);
  expect(isUiPage("/ui/mobile/assets/icon.png")).toBe(false);
  for (const path of ["/ui/mobile/", "/ui/mobile/session/abc?x=1"]) {
    expect(phonePath(path)).toBe(path);
  }
});
