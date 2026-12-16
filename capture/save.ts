/** Where a picture is saved, and its path as a session on the other side of WSL opens it. */

import { mkdir, writeFile } from "node:fs/promises";
import { posix, win32 } from "node:path";

const two = (value: number) => String(value).padStart(2, "0");

/** `iPhone 17 2026-12-16 05.12.33.120.png`: no character a file name may not have on Windows. */
export function shotName(label: string, at: Date): string {
  const day = `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
  const time = [at.getHours(), at.getMinutes(), at.getSeconds()].map(two).join(".");
  const ms = String(at.getMilliseconds()).padStart(3, "0");
  return `${label.replaceAll('"', " inch")} ${day} ${time}.${ms}.png`;
}

export async function saveShot(folder: string, name: string, png: Uint8Array): Promise<string> {
  await mkdir(folder, { recursive: true });
  const path = (process.platform === "win32" ? win32 : posix).join(folder, name);
  await writeFile(path, png, { flag: "wx" });
  return path;
}

/**
 * `path` as a session whose folder is `cwd` names it: a file of a host on Windows, `C:\…`, is
 * `/mnt/c/…` for a session in WSL, as prifly's own `pathSeenFrom` has it.
 */
export function pathFor(path: string, cwd: string | null): string {
  const drive = /^([A-Za-z]):[\\/]+(.*)$/.exec(path);
  if (drive === null || cwd?.startsWith("/") !== true) return path;
  return `/mnt/${(drive[1] ?? "").toLowerCase()}/${(drive[2] ?? "").split(/[\\/]+/).join("/")}`;
}
