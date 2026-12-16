import { expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hostAccess, hostAuthority, tokenPath } from "../shell/host-address";

test("the host's port is the one it was given, else 4201", () => {
  expect(hostAuthority({})).toBe("127.0.0.1:4201");
  expect(hostAuthority({ PRIFLY_HOST_PORT: "4221" })).toBe("127.0.0.1:4221");
  expect(hostAuthority({ PRIFLY_HOST_PORT: "", PRIFLY_HOST_ADDR: "0.0.0.0" })).toBe(
    "127.0.0.1:4201",
  );
  expect(hostAuthority({ PRIFLY_HOST_ADDR: "::1" })).toBe("[::1]:4201");
});

test("the token is beside the database, on each system", () => {
  expect(tokenPath({ PRIFLY_DB: "/x/p.db" }, "linux", "/home/a")).toBe("/x/host-token");
  expect(tokenPath({ PRIFLY_DB: "D:\\p\\p.db" }, "win32", "C:\\Users\\a")).toBe(
    "D:\\p\\host-token",
  );
  expect(tokenPath({}, "win32", "C:\\Users\\a")).toBe(
    "C:\\Users\\a\\AppData\\Local\\prifly\\host\\host-token",
  );
  expect(tokenPath({ LOCALAPPDATA: "E:\\L" }, "win32", "C:\\Users\\a")).toBe(
    "E:\\L\\prifly\\host\\host-token",
  );
  expect(tokenPath({}, "linux", "/home/a")).toBe("/home/a/.local/share/prifly/host-token");
  expect(tokenPath({ XDG_DATA_HOME: "/d" }, "linux", "/home/a")).toBe("/d/prifly/host-token");
  expect(tokenPath({}, "darwin", "/Users/a")).toBe(
    "/Users/a/Library/Application Support/prifly/host-token",
  );
});

test("the token is read at each use, and a host without one has none", async () => {
  const folder = await mkdtemp(join(tmpdir(), "ios-preview-"));
  try {
    const access = hostAccess({ PRIFLY_DB: join(folder, "prifly.db") });
    expect(await access.token()).toBeNull();
    await writeFile(join(folder, "host-token"), "one\n");
    expect(await access.token()).toBe("one");
    await writeFile(join(folder, "host-token"), "two");
    expect(await access.token()).toBe("two");
  } finally {
    await rm(folder, { recursive: true });
  }
});
