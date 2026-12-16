// One press: the picture is taken by the extension, saved there as a file, and put on the
// clipboard here. The clipboard is asked at once, with a promise, while the press still counts.

/** @param {() => Promise<{ ok: boolean, png?: string, message?: string }>} ask */
export async function screenshotToClipboard(ask) {
  const answer = ask();
  const picture = answer.then((shot) => {
    if (!shot.ok) throw new Error(shot.message);
    const bytes = Uint8Array.from(atob(shot.png), (char) => char.charCodeAt(0));
    return new Blob([bytes], { type: "image/png" });
  });
  const copied = copy(picture);
  const shot = await answer;
  if (!shot.ok) return { tone: "bad", text: shot.message };
  const file =
    shot.path === undefined
      ? `It was not saved as a file: ${shot.notSaved}`
      : `Saved: ${shot.path}`;
  const failed = await copied;
  const size = `${shot.width} x ${shot.height}`;
  if (failed === null) return { tone: "good", text: `Copied, ${size}. ${file}` };
  return { tone: "bad", text: `Not copied to the clipboard (${failed}). ${file}` };
}

/** Null once the picture is on the clipboard, else why it is not. */
async function copy(picture) {
  // Awaited by nobody when the clipboard refuses before it asks for the picture.
  picture.catch(() => undefined);
  try {
    await navigator.clipboard.write([new ClipboardItem({ "image/png": picture })]);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}
