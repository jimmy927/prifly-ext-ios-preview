import { expect, test } from "bun:test";
import { allowedPorts, listenWhereAllowed } from "../shell/port";
import { startServer } from "../shell/server";

const HOST = "127.0.0.1:4201";
const taken = () => Object.assign(new Error("in use"), { code: "EADDRINUSE" });

test("every port for the host's address passes the app's rule for it", () => {
  const ports = allowedPorts(HOST);
  expect(ports).toEqual([42010, 42011, 42012, 42013, 42014, 42015, 42016, 42017, 42018, 42019]);
  for (const port of ports) expect(`http://127.0.0.1:${port}/ui/`).toStartWith(`http://${HOST}`);
});

test("a host port with no room for one more digit has none", () => {
  expect(allowedPorts("127.0.0.1:49683")).toEqual([]);
  expect(allowedPorts("127.0.0.1")).toEqual([]);
});

test("a taken port is passed over, and with all of them taken any free one will do", () => {
  const tried: number[] = [];
  const free = (from: number) => (port: number) => {
    tried.push(port);
    if (port !== 0 && port < from) throw taken();
    return port;
  };
  expect(listenWhereAllowed(HOST, free(42012))).toBe(42012);
  expect(listenWhereAllowed(HOST, free(50000))).toBe(0);
  expect(tried.slice(0, 3)).toEqual([42010, 42011, 42012]);
});

test("another failure to listen is not hidden", () => {
  const fails = () => {
    throw new Error("no such interface");
  };
  expect(() => listenWhereAllowed(HOST, fails)).toThrow("no such interface");
});

test("two servers for one host listen side by side, each where the app allows", async () => {
  const access = { authority: () => "127.0.0.1:5987", token: async () => null };
  const [one, two] = [await startServer(access), await startServer(access)];
  try {
    expect(allowedPorts(access.authority())).toContain(one.port);
    expect(allowedPorts(access.authority())).toContain(two.port);
    expect(one.port).not.toBe(two.port);
  } finally {
    await one.stop();
    await two.stop();
  }
});
