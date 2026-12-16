/**
 * The page and its files as the app's web view has them: the app's script first of all, files
 * loaded from this server, and the desktop's media and safe area answered as a phone's.
 */

/**
 * Chromium's safe area is 0 on every side, so the page's own stylesheets read it from variables
 * the app's script sets. The desktop has a mouse that hovers, which a finger does not.
 */
export function rewriteCss(css: string): string {
  return css
    .replace(/env\(\s*safe-area-inset-(top|right|bottom|left)\b/g, "var(--prifly-ios-$1")
    .replace(/\((?:any-)?hover\s*:\s*hover\)/g, "(max-width:0px)")
    .replace(/\((?:any-)?pointer\s*:\s*fine\)/g, "(max-width:0px)")
    .replace(/\((?:any-)?hover\s*:\s*none\)/g, "(min-width:0px)")
    .replace(/\((?:any-)?pointer\s*:\s*coarse\)/g, "(min-width:0px)");
}

/** The build names its files by the host's full address; here they are this server's own. */
export function rewriteBase(text: string, authority: string): string {
  const port = authority.slice(authority.lastIndexOf(":"));
  return [authority, `127.0.0.1${port}`, `localhost${port}`].reduce(
    (done, host) => done.replaceAll(`http://${host}/ui/`, "/ui/"),
    text,
  );
}

/** The app's script goes before any other: the page reads `priflyPhone` in its first one. */
export function rewritePage(html: string, authority: string, script: string): string {
  const page = rewriteBase(html, authority).replace(
    /(<style[^>]*>)([\s\S]*?)(<\/style>)/gi,
    (_, open: string, css: string, close: string) => open + rewriteCss(css) + close,
  );
  const tag = `<script>${script}</script>`;
  const head = /<head(\s[^>]*)?>/i.exec(page);
  if (head === null) return tag + page;
  const at = head.index + head[0].length;
  return page.slice(0, at) + tag + page.slice(at);
}
