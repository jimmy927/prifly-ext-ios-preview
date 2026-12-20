import { afterEach, beforeEach, expect, test } from "bun:test";
import { request as rawRequest } from "node:http";
import { type PreviewServer, startServer } from "../shell/server";
import { type FakeHost, fakeHost, TOKEN, until } from "./fake-host";

let host: FakeHost;
let server: PreviewServer;
let base: string;
let cookie: string;

const enter = (key: string) => fetch(`${base}/enter?key=${key}`, { redirect: "manual" });
const get = (path: string, headers: Record<string, string> = {}, method = "GET") =>
  fetch(base + path, { method, headers: { cookie, ...headers }, redirect: "manual" });

/** A request whose path goes out as it is written: `fetch` would tidy it first. */
function raw(path: string, headers: Record<string, string> = {}) {
  return new Promise<number>((resolve, reject) => {
    const asked = rawRequest(
      { host: "127.0.0.1", port: server.port, path, headers: { cookie, ...headers } },
      (response) => {
        response.resume();
        resolve(response.statusCode ?? 0);
      },
    );
    asked.on("error", reject);
    asked.end();
  });
}

beforeEach(async () => {
  host = fakeHost();
  server = await startServer(host.access);
  base = `http://127.0.0.1:${server.port}`;
  cookie = ((await enter(server.key)).headers.get("set-cookie") ?? "").split(";")[0] ?? "";
});
afterEach(async () => {
  await server.stop();
  host.stop();
});

test("the key becomes a cookie named with the port, and leaves the address", async () => {
  const answer = await enter(server.key);
  expect(answer.status).toBe(303);
  expect(answer.headers.get("location")).toBe("/ui/mobile/");
  const set = answer.headers.get("set-cookie") ?? "";
  expect(set).toMatch(
    new RegExp(`^prifly-ios-${server.port}=[0-9a-f]{64}; Path=/; HttpOnly; SameSite=Strict$`),
  );
  expect(set).not.toContain(server.key);
});

test("a wrong or missing key gives no cookie", async () => {
  for (const path of ["/enter", "/enter?key=", `/enter?key=${"0".repeat(64)}`]) {
    const answer = await fetch(base + path, { redirect: "manual" });
    expect(answer.status).toBe(403);
    expect(answer.headers.get("set-cookie")).toBeNull();
  }
});

test("without the cookie nothing is read, and the host is never asked", async () => {
  const paths = [
    "/ui/",
    "/ui/assets/index-1.js",
    "/ui/mobile/",
    "/ui/mobile/session/abc",
    "/ui/mobile/_expo/static/js/web/entry-1.js",
    "/media/s/x",
    "/ws",
  ];
  const tried = ["", `prifly-ios-${server.port}=wrong`, `prifly-ios=${cookie.split("=")[1]}`];
  for (const path of paths) {
    for (const given of tried) {
      expect((await get(path, { cookie: given })).status).toBe(401);
    }
  }
  expect(host.seen).toEqual([]);
});

test("a name of another machine is refused, key or cookie or not", async () => {
  for (const name of ["evil.example", `evil.example:${server.port}`, "127.0.0.1", "127.0.0.1:1"]) {
    expect(await raw("/ui/", { host: name })).toBe(403);
    expect(await raw(`/enter?key=${server.key}`, { host: name })).toBe(403);
  }
  expect(await raw("/ui/", { host: `localhost:${server.port}` })).toBe(200);
});

test("only GET, and only a phone's routes", async () => {
  for (const method of ["POST", "PUT", "DELETE", "HEAD", "OPTIONS"]) {
    expect((await get("/ui/", {}, method)).status).toBe(403);
  }
  for (const path of ["/", "/host-cookie", "/extension-panel/x/y/", "/speech", "/quit", "/mcp/x"]) {
    expect((await get(path)).status).toBe(403);
  }
  expect(host.seen).toEqual([]);
});

test("a path that climbs, however it is written, reaches no other route", async () => {
  const climbs = [
    "/ui/../speech",
    "/ui/%2e%2e/speech",
    "/ui/%2e%2e%2fspeech",
    "/ui/%252e%252e%252fspeech",
    "/ui/..%5cspeech",
    "/ui/..\\speech",
    "/ui/%00",
    "//evil.example/ui/",
  ];
  for (const path of climbs) expect([path, await raw(path)]).toEqual([path, 403]);
  expect(host.seen).toEqual([]);
});

test("the app's script is the page's first, and its files are this server's", async () => {
  const html = await (await get("/ui/")).text();
  const first = html.indexOf("<script");
  expect(html.indexOf("priflyPhone")).toBeGreaterThan(first);
  expect(html.indexOf("priflyPhone")).toBeLessThan(html.indexOf("window.first"));
  expect(html.indexOf("<script", first + 1)).toBeGreaterThan(html.indexOf('"priflyPhone"'));
  expect(html).toContain('src="/ui/assets/index-1.js"');
  expect(html).toContain("padding: var(--prifly-ios-top)");
  expect(html).not.toContain(String(host.port));
  expect(await (await get("/ui/assets/index-1.js")).text()).toBe('load("/ui/b.js")');
});

test("the native page has the preview's script first of all, and nothing else rewritten", async () => {
  const answer = await get("/ui/mobile/");
  const html = await answer.text();
  expect(answer.status).toBe(200);
  expect(answer.headers.get("content-type")).toContain("text/html");
  expect(html).toMatch(/<head><script>[\s\S]*priflyPreview[\s\S]*<\/script><meta charset/);
  expect(html.indexOf("priflyPreview")).toBeLessThan(html.indexOf("window.first"));
  expect(html.indexOf("priflyPreview")).toBeLessThan(html.indexOf("entry-1.js"));
  // Not the old page's script, nor the old page's rewriting of the style.
  expect(html).not.toContain("priflyPhone");
  expect(html).toContain("padding: env(safe-area-inset-top)");
  expect(html).toContain('src="/ui/mobile/_expo/static/js/web/entry-1.js"');
  expect(host.seen.map(({ path }) => path)).toEqual(["/ui/mobile/"]);
});

test("a deep link of the native app gets its page, as does a query on its index", async () => {
  for (const path of ["/ui/mobile/session/abc", "/ui/mobile/index.html", "/ui/mobile/?a=1"]) {
    const answer = await get(path);
    const html = await answer.text();
    expect([path, answer.status]).toEqual([path, 200]);
    expect(html).toContain("priflyPreview");
    expect(html).toContain("entry-1.js");
  }
  expect(host.seen.map(({ path }) => path)).toEqual([
    "/ui/mobile/session/abc",
    "/ui/mobile/index.html",
    "/ui/mobile/?a=1",
  ]);
});

test("the native build's files pass through as the host sends them", async () => {
  const answer = await get("/ui/mobile/_expo/static/js/web/entry-1.js");
  expect(answer.status).toBe(200);
  expect(answer.headers.get("content-type")).toContain("javascript");
  expect(await answer.text()).toBe(
    `window.safe="env(safe-area-inset-top)";window.at="http://127.0.0.1:${host.port}/ui/x";window.m="(hover:hover)";`,
  );
  const missing = await get("/ui/mobile/assets/none.png");
  expect(missing.status).toBe(404);
  expect(await missing.text()).toBe("not found");
});

test("a host without the native build sends the window to the old page, script and all", async () => {
  host.mobile = false;
  for (const path of ["/ui/mobile/", "/ui/mobile/session/abc"]) {
    const answer = await get(path);
    expect([path, answer.status, answer.headers.get("location")]).toEqual([path, 303, "/ui/"]);
  }
  const old = await (await get("/ui/")).text();
  expect(old).toContain("priflyPhone");
  expect(old).not.toContain("priflyPreview");
  expect(old).toContain('src="/ui/assets/index-1.js"');
  expect(await (await get("/ui/assets/index-1.js")).text()).toBe('load("/ui/b.js")');
});

test("another failure of the native page is said to the panel, not answered with the old page", async () => {
  host.token = "another";
  const refused = await get("/ui/mobile/");
  expect([refused.status, await refused.text()]).toEqual([
    502,
    expect.stringContaining('"op":"failed"'),
  ]);
});

test("the native page's socket is the tunnel to the host, as the old page's", async () => {
  host.greeting.push("hello");
  const socket = new WebSocket(`ws://127.0.0.1:${server.port}/ws`, {
    headers: { cookie, origin: base },
  });
  const said: string[] = [];
  socket.addEventListener("message", (event) => said.push(String(event.data)));
  await until("the greeting", () => said.length === 1);
  socket.send("from the page");
  await until("the host hears it", () => host.heard.length === 1);
  socket.close();
  expect(said).toEqual(["hello"]);
  expect(host.heard).toEqual(["from the page"]);
  expect(host.seen.map(({ path }) => path)).toEqual(["/ws?phone=1"]);
  expect(host.seen[0]?.headers.get("x-prifly-host-token")).toBe(TOKEN);
});

test("a read at the origin, as the native page makes it, reaches the host's route", async () => {
  const answer = await get("/media/s/x?path=a", { referer: `${base}/ui/mobile/` });
  expect(await answer.text()).toBe("0123456789");
  expect(host.seen.map(({ path }) => path)).toEqual(["/media/s/x?path=a"]);
});

test("the stylesheet's safe area is the device's, its class names untouched", async () => {
  const css = await (await get("/ui/assets/index-1.css")).text();
  expect(css).toBe(
    ".pt-\\[env\\(safe-area-inset-top\\)\\]{padding-top:var(--prifly-ios-top)}@media (max-width:0px){a:hover{color:red}}",
  );
});

test("the host gets its token and none of the browser's cookies, the browser none of the host's", async () => {
  const answer = await get("/media/s/x?path=a", { range: "bytes=0-3", "x-mine": "1" });
  const [asked] = host.seen;
  expect(asked?.path).toBe("/media/s/x?path=a");
  expect(asked?.headers.get("x-prifly-host-token")).toBe(TOKEN);
  expect(asked?.headers.get("range")).toBe("bytes=0-3");
  expect(asked?.headers.get("cookie")).toBeNull();
  expect(asked?.headers.get("x-mine")).toBeNull();
  expect(await answer.text()).toBe("0123456789");
  expect(answer.headers.get("set-cookie")).toBeNull();
  expect(answer.headers.get("x-own")).toBeNull();
  expect(answer.headers.get("content-security-policy")).toContain("frame-ancestors");
});

test("the token and the key are in no answer, the failed ones included", async () => {
  const said: string[] = [];
  const note = async (answer: Response) => {
    said.push(await answer.text(), JSON.stringify([...answer.headers]));
  };
  const all = async () => {
    const paths = ["/ui/", "/ui/assets/index-1.js", "/ui/mobile/", "/media/x", "/ui/none", "/nope"];
    for (const path of [...paths, "/ws"]) {
      await note(await get(path));
      await note(await get(path, { cookie: "" }));
    }
    await note(await enter(server.key));
    await note(await enter("wrong"));
  };
  await all();
  host.token = "another";
  await all();
  host.stop();
  await all();
  expect(said.length).toBeGreaterThan(80);
  for (const text of said) {
    expect(text).not.toContain(TOKEN);
    expect(text).not.toContain(server.key);
  }
});

test("a page that cannot come says why to the panel around it", async () => {
  expect(await (await get("/ui/", { cookie: "" })).text()).toContain("cookie was not accepted");
  host.token = "another";
  const refused = await get("/ui/");
  expect([refused.status, await refused.text()]).toEqual([
    502,
    expect.stringContaining('"op":"failed"'),
  ]);
  host.stop();
  expect(await (await get("/ui/")).text()).toContain("host does not answer");
});

test("a token that cannot be read is said without its path", async () => {
  const locked = await startServer({
    authority: host.access.authority,
    token: async () => {
      throw new Error("EACCES /secret/host-token");
    },
  });
  try {
    const entered = await fetch(`http://127.0.0.1:${locked.port}/enter?key=${locked.key}`, {
      redirect: "manual",
    });
    const mine = (entered.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
    const page = await fetch(`http://127.0.0.1:${locked.port}/ui/`, { headers: { cookie: mine } });
    const text = await page.text();
    expect(text).toContain("token could not be read");
    expect(text).not.toContain("secret");
  } finally {
    await locked.stop();
  }
});
