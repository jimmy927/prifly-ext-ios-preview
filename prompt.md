# iPhone and iPad preview

The user can open prifly's iPhone app and iPad app in windows on the desktop (the iPhone and iPad
buttons in prifly's status bar). `ios_screenshot` with `device` "iphone" or "ipad" saves a PNG of the
open one's screen in your scratchpad and answers with its path: Read that file to see it.

- It shows what the user has open. When the window is closed, the answer names the button; ask the
  user to press it. Do not open a browser to imitate it.
- It is the real prifly, with the user's own sessions in the picture: do not post one anywhere
  without asking.
- It is the native app's web build (react-native-web) in Chromium at the device's size, not iOS: SF
  fonts, the on-screen keyboard, the exact native transitions, pairing and the camera do not show.
  A host without that build shows the older phone page instead.
