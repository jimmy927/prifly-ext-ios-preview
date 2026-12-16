/**
 * Where prifly's host is, and its token. This module runs in the host's own process, so its
 * environment is the host's: `PRIFLY_HOST_PORT` (which the host sets to the port it took, 4201
 * without one), `PRIFLY_HOST_ADDR`, and `PRIFLY_DB`, whose folder holds the token. The rules are
 * those of prifly's `platform/user-ports.ts`, `config.ts` and `platform/data-dir.ts`.
 */

import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { posix, win32 } from "node:path";

export type Env = Record<string, string | undefined>;

const set = (value: string | undefined): string | null =>
  value === undefined || value === "" ? null : value;

/** Every address: a host listening there is reached on this machine's own. */
const WILDCARDS = new Set(["0.0.0.0", "::"]);

/** `127.0.0.1:4201`, as a URL carries it. */
export function hostAuthority(env: Env): string {
  const given = set(env["PRIFLY_HOST_ADDR"]);
  const address = given === null || WILDCARDS.has(given) ? "127.0.0.1" : given;
  const port = set(env["PRIFLY_HOST_PORT"]) ?? "4201";
  return `${address.includes(":") ? `[${address}]` : address}:${port}`;
}

export function tokenPath(env: Env, platform: NodeJS.Platform, home: string): string {
  const path = platform === "win32" ? win32 : posix;
  const db = set(env["PRIFLY_DB"]);
  if (db !== null) return path.join(path.dirname(db), "host-token");
  if (platform === "win32") {
    const local = env["LOCALAPPDATA"] ?? win32.join(home, "AppData", "Local");
    return win32.join(local, "prifly", "host", "host-token");
  }
  if (platform === "darwin") {
    return posix.join(home, "Library", "Application Support", "prifly", "host-token");
  }
  const data = set(env["XDG_DATA_HOME"]) ?? posix.join(home, ".local", "share");
  return posix.join(data, "prifly", "host-token");
}

export type HostAccess = {
  authority(): string;
  /** Null when the host has written none: one from before the token. */
  token(): Promise<string | null>;
};

/** Both read at each use: every host start writes a new token. */
export function hostAccess(env: Env = Bun.env): HostAccess {
  return {
    authority: () => hostAuthority(env),
    async token() {
      const home = process.platform === "win32" ? homedir() : (set(env["HOME"]) ?? homedir());
      try {
        const text = await readFile(tokenPath(env, process.platform, home), "utf8");
        return set(text.trim());
      } catch (error) {
        if (error instanceof Error && "code" in error && error.code === "ENOENT") return null;
        throw error;
      }
    },
  };
}
