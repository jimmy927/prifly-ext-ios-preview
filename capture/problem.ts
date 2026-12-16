/** Why there is no picture: what the reader or the session can do something about. */

export type ProblemKind = "no-app-window" | "not-found" | "failed";

export class CaptureProblem extends Error {
  readonly kind: ProblemKind;

  constructor(kind: ProblemKind, message: string) {
    super(message);
    this.kind = kind;
  }
}
