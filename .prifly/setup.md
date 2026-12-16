---

setup:

- bun install --frozen-lockfile --ignore-scripts

---

A Bun project. `bun install` from `bun.lock` is all a fresh worktree needs; it fetches two packages
from GitHub by tag (`@prifly/extension-api`, the types, and `@jimmy927/devwire`, the DevTools client).
Then, as the README's Develop section says: `bun test`, `bun run typecheck`, `bun run check`.
