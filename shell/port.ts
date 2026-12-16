/**
 * The ports prifly's app lets a page in its windows load from. Its navigation rules allow whatever
 * starts with the host's address (`ownPagesOnly` in prifly's `link-in.ts`: `http://127.0.0.1:4201*`),
 * so for a host on 4201 that is 42010 to 42019. Any other address is blocked, in a frame as well,
 * and handed to the reader's browser instead.
 */

const LAST_PORT = 65_535;

export function allowedPorts(authority: string): number[] {
  const host = Number(authority.slice(authority.lastIndexOf(":") + 1));
  const first = host * 10;
  return Number.isInteger(host) && host > 0 && first + 9 <= LAST_PORT
    ? Array.from({ length: 10 }, (_, at) => first + at)
    : [];
}

const isTaken = (error: unknown): boolean =>
  error instanceof Error && "code" in error && error.code === "EADDRINUSE";

/** On the first free port the app allows; on any free one when there is none, which a browser can still open. */
export function listenWhereAllowed<T>(authority: string, listen: (port: number) => T): T {
  for (const port of allowedPorts(authority)) {
    try {
      return listen(port);
    } catch (error) {
      if (!isTaken(error)) throw error;
    }
  }
  return listen(0);
}
