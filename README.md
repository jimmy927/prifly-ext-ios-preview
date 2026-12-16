# iPhone and iPad preview for prifly

prifly's iPhone app and iPad app, each in a window of its own on the desktop, to use, look at and
take screenshots of.

**It is your real prifly.** The windows show your own sessions, and what you send, answer, stop or
archive there really happens.

- **iPhone** and **iPad** (status bar buttons): the app's page at the device's size in CSS pixels,
  scaled to fit the window, with the device's outline, status bar and safe areas around it.
- **Model**: iPhone 17, 17 Pro Max and SE; iPad 11", mini and Pro 13". The iPad can be **rotated**.
- **Light or dark**: as prifly's window, or one of the two. Changing it, or the model, loads the
  page again.
- **Screenshot**: the device's screen alone, at the device's own pixels (an iPhone 17 is
  1206 x 2622), put on the clipboard and saved in `Pictures/prifly`.
- **`ios_screenshot`**: a tool for sessions. It saves the same picture of the open window in the
  session's scratchpad and answers with its path.

Model, rotation and light or dark are remembered. The page's other choices (text size, folded
sections) start fresh when prifly's host restarts, as in a newly installed app: the page gets a new
address then, and a browser keeps such choices by address.

## What it cannot show

The page runs in prifly's own window, which is Chromium, not in iOS:

- what Safari's engine (WebKit) draws or does differently, and Apple's fonts;
- the on-screen keyboard, and how the page moves for it;
- the app's native screens: pairing, scanning the QR code, the app's settings;
- scrolling by dragging. Use the mouse wheel; a press counts as a finger's;
- dictation: prifly does not let a panel use the microphone.

A preview inside a session that loads files of its own can also stay empty here, though it shows on
the device.

The iPhones' safe areas are measured ones. The iPads' are those of older iPadOS versions.

To prifly, the preview is one more window on this computer, not a paired phone. With only the
preview open, prifly takes it that its window is open.

## How it works

The iOS app is a thin shell round prifly's phone page. Here a small server in the extension
(`shell/server.ts`) is that shell: it serves the page from prifly's host with the app's script put in
first, and carries the page's `/ws` connection to the host.

Whoever reaches that server could drive your sessions, so:

- it listens on 127.0.0.1 only, on the first free port of ten that start with the host's own (42010 to
  42019 for 4201): prifly's app blocks every other address in its windows;
- a key, new at each start, goes to the panel alone; it is exchanged for an `HttpOnly`,
  `SameSite=Strict` cookie and leaves the address at once;
- every request needs the cookie and this server's own `Host`, and `/ws` its exact `Origin` too;
- it answers only the paths a paired phone may read, `GET` only, and withholds over `/ws` what prifly
  withholds from a phone;
- the host's token is added on the server and never reaches the page.

A screenshot is taken through the DevTools port prifly's desktop app has on this computer. Without
that port there is no picture, and the button says so.

## Install

In prifly: Extensions, install from `https://github.com/jimmy927/prifly-ext-ios-preview`, then enable
it. The windows open from the status bar.

## Develop

```sh
bun install --frozen-lockfile --ignore-scripts
bun test
bun run typecheck
bun run check
```

The tests run against a host and a DevTools port of their own, never the ones in use.

| Folder     | Holds                                                          |
| ---------- | -------------------------------------------------------------- |
| `shell/`   | the server that stands in for the iOS app                      |
| `panel/`   | the windows' page; `devices.js` has the models and their sizes |
| `capture/` | the screenshot                                                 |

## Licence

[FSL-1.1-ALv2](LICENSE.md). Contributions need the [Contributor License Agreement](CLA.md).
