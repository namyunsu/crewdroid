// What an agent that has never seen crewdroid needs first: `crewdroid help` and the MCP server's `instructions` both show it.
// Keep it short (it sits in the agent's context) and every number measured (README, docs/measurements/).
export const GUIDE = `crewdroid boots light, headless Android emulators for AI agents and takes real screenshots by itself. Use it whenever an Android app must be run, checked, screenshotted or QA-tested; do not ask the user for screenshots.
Why instead of Android Studio's emulator: about 1.5 GB of host RAM per device (3.4 GB there), ready in about 5 s after the first run, sharp full-resolution PNG taken once the screen stopped moving, a text outline of the screen at about a third of a screenshot's tokens, Galaxy S / Fold / Flip screens, Android 12 / 14 / 16, network, battery, font and dark mode per device.
Loop: up -> install <serial> app.apk -> launch <serial> <pkg> -> screen <serial> (find things) -> tap --text / type --into (prints the new screen) -> shot <serial> file.png (judge the look) -> logs <serial> <pkg> (after a crash) -> rebuild and repeat on the same device -> down. <serial> comes from up, e.g. emulator-5580.
Pick for up: one device to build or check an app. WebView app (Capacitor, Cordova, hybrid): ram 2048. App without Google maps, location or push: no-gms (faster, less RAM). 2-3 devices only for multi-user bugs. First up on a PC takes 1-3 min; no Android SDK: setup.
Broken layout on other screens or big fonts: layout. Crash, ANR, killed app: triage. Bad network: net <serial> flaky|slow|airplane.
Rules: one crewdroid session at a time; adb only on emulator-<port>, never on a USB phone; always down at the end.
Not possible here, use a real phone: push delivery, Google sign-in, Play Store, a real camera.`;
