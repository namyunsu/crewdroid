# crewdroid

[![ci](https://github.com/namyunsu/crewdroid/actions/workflows/ci.yml/badge.svg)](https://github.com/namyunsu/crewdroid/actions/workflows/ci.yml) [![npm](https://img.shields.io/npm/v/crewdroid)](https://www.npmjs.com/package/crewdroid) [![MCP Registry](https://img.shields.io/badge/MCP%20Registry-io.github.namyunsu%2Fcrewdroid-blue)](https://registry.modelcontextprotocol.io/v0/servers?search=crewdroid) [![license](https://img.shields.io/badge/license-MIT-green)](LICENSE)

**Light, headless Android emulators that an AI agent (or a script) can boot, drive and screenshot by itself, with network, battery, screen, font and Android version set per device.**

[![15 s demo: crewdroid boots S24, Fold5 and Flip7 emulators on Android 14 and 16, cuts one phone's network while a note waits offline and syncs back, judges the server data (FAIL: 7 violations), then folds a device and turns on dark mode](docs/demo/hero.gif)](docs/demo/hero.mp4)

```bash
npm i -g crewdroid                               # Node >= 22
crewdroid setup --yes                            # only if the PC has no Android SDK
crewdroid up                                     # one Galaxy S24 Ultra, no window; prints its serial
crewdroid install emulator-5580 app.apk
crewdroid launch emulator-5580 com.example.app
crewdroid shot emulator-5580 screen.png
crewdroid down
```

## Connect your AI agent

```json
{ "mcpServers": { "crewdroid": { "command": "npx", "args": ["-y", "crewdroid", "mcp"] } } }
```

Claude Code: `claude plugin marketplace add namyunsu/crewdroid && claude plugin install crewdroid@crewdroid` · [Add to Cursor](cursor://anysphere.cursor-deeplink/mcp/install?name=crewdroid&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsImNyZXdkcm9pZCIsIm1jcCJdfQ==) · Codex, Gemini CLI, Copilot: register the same command, `npx -y crewdroid mcp`.

On connect, the server tells the agent when to use crewdroid, the steps to follow and what it cannot do. Without MCP, put this line in the project's rules file (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`):

```text
Android emulator, app checks and screenshots: use `crewdroid` (run `crewdroid help` first).
```

## Why not the stock emulator

One device against Android Studio's default AVD, same PC, median of 3 runs (2027-01, emulator 37.3.10, Android 16; tokens on Android 14):

| | Android Studio default AVD | crewdroid |
|---|---|---|
| Host RAM | 3416 MB | **1496 MB** |
| Disk (AVD + system image) | 7.37 GiB | **2.11 GiB** |
| Read the screen, CLI / MCP | 1974.5 ms | **289.7 ms** / **116.8 ms** |
| Screenshot, CLI / MCP | 561.5 ms | **289.1 ms** / **122.4 ms** |
| Model input tokens per task (estimate) | 6183 (screenshots) | **1652** (text outline) |

Three devices, against three stock `google_apis` AVDs:

| | stock | crewdroid |
|---|---|---|
| Disk | 27.0 GiB | **5.7 GiB** |
| Host RAM | 10.2 GB | **4.4-4.6 GB** |

Starting from a snapshot to the first screen read takes about the same with the CLI (7.5 s against 7.9 s). Method, raw data and an app built by an agent on both sides (13 min 42 s against 40 min 30 s, one run each): [docs/comparison.md](docs/comparison.md).

## What it does

- **Build-and-check loop.** `screen` lists what is on the screen by name, `tap --text Send` and `type` act on it and print the new screen, `shot` waits until the screen stopped moving, `logs` shows only your app's lines.
- **Conditions per device.** `net airplane|nodata|slow|flaky`, `env` for battery, location, dark mode, font size, locale and rotation, Galaxy S / Fold / Flip screens with `fold` / `unfold`, Android 12 / 14 / 16, `load` for a used phone.
- **Finds broken screens and crashes.** `layout` sweeps 5 Galaxy screens x 3 font sizes and marks clipped, wrapped or overlapping elements; `triage` reads crashes, ANRs and exit reasons; `perf` measures start time, jank and memory.
- **Finds multi-user bugs.** `run` repeats your flow on several devices under network faults, then `judge` checks the server's data for duplicate, missing and silently overwritten records.

```bash
npx crewdroid up --count 3       # S24 Ultra / API 34, Fold5 / API 34, Flip7 / API 36
npx crewdroid run --apk app.apk --flow flows/add-item.yaml --server http://127.0.0.1:8080   # your Maestro flow + network faults + judge, exit 1 on a bug
npx crewdroid run scenarios/photo-upload.json --seed 1   # the bundled sample
```

Every command takes `--json`, exits non-zero on failure and is also an MCP tool. All commands and options: [docs/commands.md](docs/commands.md). Your own app step by step: [docs/guide-your-app.md](docs/guide-your-app.md).

## Which options for `up`

| Your app | Command |
|---|---|
| Most apps | `crewdroid up` |
| Capacitor, Cordova, WebView | `crewdroid up --ram 2048` (about +1.2 GB of host RAM; at the default 896 MB Android may kill the page) |
| No Google maps, location or push | `crewdroid up --no-gms` (less RAM, faster first page) |
| Several users at once | `crewdroid up --count 3` |
| An AVD you made yourself | `crewdroid up --avd my-avd` |

## While it runs

- **Nothing is left behind.** Devices stop after 15 minutes without use, or when the MCP server that started them exits. Commands, touches and app starts from any tool count as use; screenshots taken by other tools do not. `up --idle-minutes 60` changes the time, `0` turns it off.
- **Windows tray panel.** The devices, the last action and the time left, with buttons to extend it or stop all. It shows for 5 s when the devices are ready; click the tray icon to open it again. `CREWDROID_NO_TRAY=1` turns it off.
- **Update notice.** `up` and the MCP server print one line when npm has a newer version (asked at most once a day, nothing is installed by itself). `CREWDROID_NO_UPDATE_CHECK=1` turns it off.
- **Your phone and AVDs are safe.** adb only ever talks to `emulator-<port>`, devices are read-only clones, `down` stops only what crewdroid started. One crewdroid session per PC at a time.

## Limits: when to use a real phone

The images are Google's `google_atd`, chosen because they are light ([measured on API 31 / 34 / 36](docs/measurements/atd-limits.md)).

| Not possible here | Instead |
|---|---|
| Google sign-in, Play Store, Play Billing, in-app updates | a real phone |
| Push delivery (not tested; fails with `--no-gms`) | a real phone |
| Custom Tabs, browser-based OAuth (no Chrome) | a real phone; the app's own WebView works |
| "Take a photo" through a camera app on Android 12 and 14 ([measured](docs/measurements/atd-limits.md)) | `adb push` a picture and use the app's picker |
| Home-screen widgets, shortcuts, badges | a real phone |
| On-screen keyboard on Android 12 and 14 ([measured](docs/measurements/atd-limits.md)) | Android 16 device, `env <serial> keyboard on` |
| Frame rates like a phone's (no GPU) | compare runs with each other |

## Requirements

- Node >= 22; Windows 10/11 x64, macOS on Apple Silicon, or Linux x64 / arm64
- Hardware acceleration: WHPX (Windows), Hypervisor.framework (macOS) or KVM (Linux)
- Android SDK with emulator >= 36.4, found through `ANDROID_HOME`, `ANDROID_SDK_ROOT` or Android Studio's default folder. `crewdroid setup --yes` installs what is missing. Tested versions: [docs/compat.md](docs/compat.md)
- From a git checkout: `npm ci && npm run prepack` once (JDK 17), which builds the on-device helper the npm package already contains

[한국어](README.ko.md) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · MIT
