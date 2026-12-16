/** What the device's screen shows when the page cannot come: the panel around it is told, and says it. */

const escaped = (text: string) => text.replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);

export function noticePage(status: number, words: string): Response {
  const told = JSON.stringify({ type: "prifly-ios", op: "failed", text: words }).replaceAll(
    "<",
    "\\u003c",
  );
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>prifly</title></head><body><p>${escaped(words)}</p><script>parent.postMessage(${told}, "*")</script></body></html>`;
  return new Response(html, {
    status,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}
