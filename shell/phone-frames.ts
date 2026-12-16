/**
 * What a paired phone's socket is not sent, and may not send: prifly's `remote/phone-gate*.ts`,
 * applied here because the host takes this socket for a window's. One difference: a message type
 * neither list knows passes. These lists are a copy and a newer prifly has types of its own, and
 * the one looking sits at the computer, where nothing is secret from them.
 */

/** Secrets, and what the host asks of a window on the computer. */
const WITHHELD = new Set([
  "phonesState",
  "vaultRevealed",
  "vaultPersonalValues",
  "vaultDocumentRouted",
  "vaultDocumentReadDone",
  "vaultDocumentPhotosDone",
  "vaultSignedPdfDone",
  "mcpServers",
  "mcpSignIn",
  "shareCallToken",
  "helperCommands",
  "helperCommand",
  "mockupCheck",
  "mockupCheckDone",
  "openApp",
  "keepApp",
  "appPageOpen",
  "appPageClose",
  "setAppViewport",
  "openBrowser",
  "browserStepKey",
  "shotRegionsAsk",
  "windowMoveRefused",
  "scanExclusion",
  "scanExclusionResult",
  "defenderRecorder",
  "devSourceChecked",
  "devSourceInstalled",
]);

/** Answered with a line saying so. */
const REFUSED = new Set([
  "vaultReveal",
  "vaultPersonalValuesList",
  "vaultDocumentRead",
  "vaultDocumentRoute",
  "vaultDocumentPhotos",
  "vaultSignedPdf",
  "vaultSetMaster",
  "phonesAction",
  "pairPhone",
  "helperNewCode",
  "helperUnpair",
  "restartHost",
  "checkDevSource",
  "installDevSource",
  "handOffHost",
  "installTool",
  "installExtension",
  "updateExtensions",
  "helperRetryInstall",
  "licenceSignIn",
  "licenceCancel",
  "licenceSignOut",
  "listMcpServers",
  "saveMcpServer",
  "removeMcpServer",
  "toggleMcpServer",
  "reconnectMcpServer",
  "stopStrayServer",
  "switchOffElsewhere",
  "signInMcpServer",
  "mcpSignInCallback",
  "shareCallJoin",
  "helperCommandsList",
  "helperCommandOpen",
  "openFolder",
  "moveToWindow",
  "runScanExclusion",
  "recordDefender",
]);

/** Dropped: what a page sends by itself about the computer's own window. */
const QUIET = new Set([
  "attentionReport",
  "sidebarFilter",
  "paintArea",
  "mockupChecked",
  "shotRegions",
  "browserPagesOnScreen",
  "appPages",
  "appViewport",
  "diagramMisfit",
  "mockupCardError",
  "askScanExclusion",
  "dismissScanExclusion",
  "askDefenderRecorder",
]);

export const REFUSAL = "This can only be done in prifly on the computer itself.";

type Frame = Record<string, unknown>;

const isFrame = (value: unknown): value is Frame =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function parsed(text: string): Frame | null {
  try {
    const frame: unknown = JSON.parse(text);
    return isFrame(frame) ? frame : null;
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
}

const without = (value: unknown, blank: Frame): unknown =>
  isFrame(value) ? { ...value, ...blank } : value;

/** The frames that reach a phone with their secret taken out. */
const REDACT: Record<string, (frame: Frame) => Frame> = {
  shareState: (frame) => ({ ...frame, link: null }),
  status: (frame) => ({
    ...frame,
    helper: without(frame["helper"], { code: null }),
    dictation: without(frame["dictation"], { suggestions: [], learned: [] }),
  }),
  extensionDialog: (frame) => ({
    ...frame,
    pairing: without(frame["pairing"], { qr: null, code: null }),
  }),
  extensionDialogUpdate: (frame) => ({
    ...frame,
    pairing: without(frame["pairing"], { qr: null, code: null }),
  }),
};

/** A host's frame as a phone gets it, or null for one it never gets. */
export function downFrame(text: string): string | null {
  const type = /^\{"type":"(\w+)"/.exec(text)?.[1] ?? parsed(text)?.["type"];
  if (typeof type !== "string") return text;
  if (WITHHELD.has(type)) return null;
  const redact = Object.hasOwn(REDACT, type) ? REDACT[type] : undefined;
  const frame = redact === undefined ? null : parsed(text);
  return redact === undefined || frame === null ? text : JSON.stringify(redact(frame));
}

/** What becomes of a page's frame: sent on, dropped, or answered that a phone may not. */
export function upFrame(text: string): "send" | "drop" | "refuse" {
  const type = parsed(text)?.["type"];
  if (typeof type !== "string") return "send";
  if (REFUSED.has(type)) return "refuse";
  return QUIET.has(type) ? "drop" : "send";
}

export const refusalFrame = JSON.stringify({ type: "error", message: REFUSAL, sessionId: null });
