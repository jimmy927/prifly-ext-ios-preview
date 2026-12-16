// The window's look: `?theme=` at once (index.html), then `prifly-look` when the panel has loaded
// and each time the window's theme changes.

const TOKENS = {
  "--background": "--bg",
  "--foreground": "--fg",
  "--muted": "--muted",
  "--muted-foreground": "--muted-fg",
  "--border": "--border",
  "--accent": "--accent",
  "--primary": "--primary",
  "--primary-foreground": "--primary-fg",
  "--font-sans": "--font",
};

export const windowMode = () =>
  document.documentElement.classList.contains("dark") ? "dark" : "light";

export function followWindow(changed) {
  window.addEventListener("message", (event) => {
    if (event.source !== window.parent || event.data?.type !== "prifly-look") return;
    const before = windowMode();
    document.documentElement.classList.toggle("dark", event.data.dark === true);
    for (const [theirs, ours] of Object.entries(TOKENS)) {
      const value = event.data.tokens?.[theirs];
      if (value) document.documentElement.style.setProperty(ours, value);
    }
    if (windowMode() !== before) changed();
  });
}
