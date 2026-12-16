import { afterEach, beforeEach, expect, test } from "bun:test";
import { request as rawRequest } from "node:http";
import { type PreviewServer, startServer } from "../shell/server";
import { type FakeHost, fakeHost, TOKEN } from "./fake-host";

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
  expect(answer.headers.get("location")).toBe("/ui/");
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
  const paths = ["/ui/", "/ui/assets/index-1.js", "/media/s/x", "/ws"];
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
    for (const path of ["/ui/", "/ui/assets/index-1.js", "/media/x", "/ui/none", "/nope", "/ws"]) {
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
