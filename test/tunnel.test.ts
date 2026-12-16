import { afterEach, beforeEach, expect, test } from "bun:test";
import { REFUSAL } from "../shell/phone-frames";
import { type PreviewServer, startServer } from "../shell/server";
import { closingOf } from "../shell/tunnel";
import { type FakeHost, fakeHost, TOKEN, until } from "./fake-host";

let host: FakeHost;
let server: PreviewServer;
let cookie: string;

beforeEach(async () => {
  host = fakeHost();
  server = await startServer(host.access);
  const entered = await fetch(`http://127.0.0.1:${server.port}/enter?key=${server.key}`, {
    redirect: "manual",
  });
  cookie = (entered.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
});
afterEach(async () => {
  await server.stop();
  host.stop();
});

type Page = { socket: WebSocket; said: string[]; closed: { code: number; reason: string }[] };

function connect(headers: Record<string, string> = {}): Page {
  const origin = `http://127.0.0.1:${server.port}`;
  const socket = new WebSocket(`ws://127.0.0.1:${server.port}/ws`, {
    headers: { cookie, origin, ...headers },
  });
  const page: Page = { socket, said: [], closed: [] };
  socket.addEventListener("message", (event) => page.said.push(String(event.data)));
  socket.addEventListener("close", ({ code, reason }) => page.closed.push({ code, reason }));
  return page;
}

async function connected(): Promise<Page> {
  const page = connect();
  await until("the socket opens", () => page.socket.readyState === WebSocket.OPEN);
  return page;
}

const hostSide = () => {
  const [socket] = host.sockets;
  if (socket === undefined) throw new Error("no socket at the host");
  return socket;
};

test("the host gets the token in a header, and neither the cookie nor the page's origin", async () => {
  await connected();
  const [asked] = host.seen;
  expect(asked?.headers.get("x-prifly-host-token")).toBe(TOKEN);
  expect(asked?.headers.get("cookie")).toBeNull();
  expect(asked?.headers.get("origin")).toBeNull();
  expect(asked?.headers.get("sec-websocket-protocol")).toBeNull();
});

test("the host is told that the socket is a phone's", async () => {
  await connected();
  expect(host.seen.map(({ path }) => path)).toEqual(["/ws?phone=1"]);
});

test("what the host says before the page's side is open arrives, in order", async () => {
  host.greeting = ["status", "snapshot", "dialog"].map((type) => JSON.stringify({ type, at: 1 }));
  const page = await connected();
  await until("three messages", () => page.said.length === 3);
  expect(page.said.map((text) => JSON.parse(text).type)).toEqual(["status", "snapshot", "dialog"]);
});

test("messages go both ways as they are", async () => {
  const page = await connected();
  const prompt = '{"type":"prompt","sessionId":"s","text":"hej åäö"}';
  page.socket.send(prompt);
  await until("the host hears it", () => host.heard.length === 1);
  expect(host.heard).toEqual([prompt]);
  hostSide().send('{"type":"pong","at":2}');
  await until("the page hears it", () => page.said.length === 1);
  expect(page.said).toEqual(['{"type":"pong","at":2}']);
});

test("a phone's filter stands: refused with a line, dropped, withheld, redacted", async () => {
  const page = await connected();
  for (const type of ["restartHost", "attentionReport", "ping"]) {
    page.socket.send(JSON.stringify({ type }));
  }
  await until("the ping arrives", () => host.heard.length > 0);
  expect(host.heard).toEqual(['{"type":"ping"}']);
  expect(page.said.map((text) => JSON.parse(text))).toEqual([
    { type: "error", message: REFUSAL, sessionId: null },
  ]);
  hostSide().send('{"type":"vaultRevealed","value":"secret"}');
  hostSide().send('{"type":"status","helper":{"code":"123","on":true},"dictation":null}');
  await until("the status arrives", () => page.said.length === 2);
  expect(JSON.parse(page.said[1] ?? "")).toEqual({
    type: "status",
    helper: { code: null, on: true },
    dictation: null,
  });
});

test("only the preview's own page may open the socket", async () => {
  const own = `http://127.0.0.1:${server.port}`;
  const others = [
    { origin: "http://evil.example" },
    { origin: "http://127.0.0.1:3000" },
    { origin: `http://localhost:${server.port}` },
    { origin: "null" },
    { origin: `${own}/` },
    { cookie: "" },
  ];
  for (const headers of others) {
    const page = connect(headers);
    await until(`refused ${JSON.stringify(headers)}`, () => page.closed.length === 1);
    expect(page.said).toEqual([]);
  }
  expect(host.seen).toEqual([]);
});

test("a close goes through with its code and words, from either side", async () => {
  const first = await connected();
  hostSide().close(4001, "reloading");
  await until("the page's side closes", () => first.closed.length === 1);
  expect(first.closed).toEqual([{ code: 4001, reason: "reloading" }]);

  const second = await connected();
  host.closes.length = 0;
  second.socket.close(4002, "page left");
  await until("the host's side closes", () => host.closes.length === 1);
  expect(host.closes).toEqual([{ code: 4002, reason: "page left" }]);
});

test("codes no side may send become ones it may", () => {
  expect(closingOf(1005, "")).toEqual({ code: 1000, reason: "" });
  expect(closingOf(1006, "").code).toBe(1011);
  expect(closingOf(1012, "restart")).toEqual({ code: 1012, reason: "restart" });
});

test("a host that dies closes the page's socket, and one that is gone refuses it", async () => {
  const page = await connected();
  host.stop();
  await until("the page's side closes", () => page.closed.length === 1);
  expect(page.closed[0]?.code).not.toBe(1000);
  const late = connect();
  await until("the late one is refused", () => late.closed.length === 1);
  expect(late.said).toEqual([]);
});

test("stopping closes both sides and the port", async () => {
  const page = await connected();
  await server.stop();
  await until("the page's side closes", () => page.closed.length === 1);
  await until("the host's side closes", () => host.sockets.size === 0);
  expect(fetch(`http://127.0.0.1:${server.port}/ui/`)).rejects.toThrow();
});
