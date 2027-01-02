# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Fixed
- Android 16: a screenshot of the empty black home screen took 5.6 s (taken for an app still loading); now 0.4 s. Screens of an app were not affected.

### Changed
- README and `docs/comparison.md`: comparison with the stock emulator measured again on emulator 37.3.10.

## [0.2.12] - 2026-12-31

### Changed
- Emulator 37.3.10 is verified: no warning, and host Vulkan is off on it too (about 215 MB less host RAM per device). Base images made with 37.2.12 keep working.
- Shorter README; every command and option is now in `docs/commands.md`, the measured comparisons in `docs/comparison.md`.

## [0.2.11] - 2026-12-31

### Added
- Touches, key presses and app starts from other tools (a Maestro flow, mobile-mcp, plain adb, a mouse) keep the devices from stopping by themselves; before, only crewdroid commands did.
- A command on a device that is not running says so, why it stopped and what to do, instead of adb's `device not found`.
- Windows tray: a panel with the devices, the last action, the time left until the automatic stop, and buttons to extend it or stop all. English or Korean, light or dark. It shows for 5 s once the devices are ready, without taking the focus.

## [0.2.10] - 2026-12-31

### Added
- The MCP server tells an agent on connect what crewdroid is for, the loop, its strengths and its limits; `crewdroid help` prints the same text.
- `up`, `help` and the MCP server print one `UPDATE` line when npm has a newer version (asked at most once a day, nothing is installed by itself, `CREWDROID_NO_UPDATE_CHECK=1` = off). `crewdroid version` asks right away.

### Fixed
- No more "not the verified toolchain" warning on emulator 37.2.12.
- The MCP server reports the real package version instead of 0.0.1.

## [0.2.9] - 2026-12-30

### Added
- `--shot` on `tap`, `type`, `swipe`, `key` and `launch` (MCP `shot: true`): a screenshot right after the action in the same call.
- The SDK in Android Studio's default folder is found without `ANDROID_HOME`, so `crewdroid` works from any project folder.
- `install` prints a hint when a Capacitor/Cordova app goes onto a device with little RAM (`up --ram 2048`).
- `up --no-gms` (MCP `gms: false`): Google Play services off, for apps that do not use Google maps, location or push. API 34 at 896 MB: 20 to 110 MB less host RAM, first page of a WebView app in 3 to 5 s instead of 3 to 20+ s. Uses its own base image, made on first use; the default image is unchanged.

### Fixed
- `up` fails within 15 s, instead of waiting 9 minutes, when the emulator quits while starting.

### Changed
- Host Vulkan is off again on emulator 37.2.12, which boots without it: 135 to 260 MB less host RAM per device. Other 37.2+ versions keep it on; `CREWDROID_KNOBS={"vulkan":true}` turns it on everywhere.
- Unused devices stop after 15 minutes instead of 60 (`--idle-minutes N`, `0` = keep).
- `shot` is taken by the on-device helper and waits until the screen stopped moving (1.2 s at most, 5 s while it is one blank colour): 354 -> 175 ms, and a shot right after a launch shows the finished screen (`docs/measurements/capture.md`). `adb screencap` stays the fallback. The default file name has milliseconds, so two shots in a second no longer overwrite each other.
- `launch --restart` waits 2 s between stop and start only on API 31, `down` returns as soon as the emulators are gone (6.0 -> 2.1 s), `screen` does its black-screen check beside the read (165 -> 130 ms).

## [0.2.8] - 2026-12-19

### Added
- `up --avd <name> [--window]` (MCP `avd`) boots an AVD you made yourself, as is: no clone, no reset, no config change, so its data survives `down`. `screen`, `shot`, `tap` and `type` work on it; the helper APK is installed on it. `down` stops it too.
- `env <serial> keyboard on|off`: the on-screen keyboard takes its room when a field has focus, to see whether it covers the field. API 36 only; the API 31 and 34 images have no keyboard and `on` says so.
- The `up` description, the skills and the README limits say to boot WebView apps with `--ram 2048`: at the default 896 MB Android killed the page in 1 of 5 runs, at 2048 MB in 0 of 5. The default is unchanged.

## [0.2.7] - 2026-11-06

### Added
- `up` refuses a device count the host's available RAM cannot hold (guest RAM + 800 MB each) before anything boots, and says how many fit. On macOS only total RAM is checked.
- The MCP `up` description and the `crewdroid` skill say how many devices to boot: 1 to build an app, 2-3 for a multi-user bug, one per screen or Android version to check.

### Fixed
- `run` with 6 or more devices put its proxy on 5590, the 6th emulator's console port; it now starts above the emulator ports.

## [0.2.6] - 2026-11-03

### Added
- Devices nobody uses are stopped: CLI and MCP `up` start a small watcher (70 MB, 0.02 % of one core) that runs `down` after 60 minutes without a crewdroid command, and right after the MCP server that ran `up` exits (an agent session that ended without `down`). A running command counts as use. `up --idle-minutes N` (MCP `idleMinutes`, env `CREWDROID_IDLE_MINUTES`) changes the time; 0 keeps the devices.

## [0.2.5] - 2026-11-03

### Fixed
- `up` from an npm install failed on first use with `probe apk missing`: the package shipped without the probe APK that base-image preparation installs. `npm pack` now builds it and the package includes it.
- `load` from an npm install failed: the package had neither the load app and filler APKs nor the sources to build them. They are now built by `npm pack` and shipped; without them `load` says so instead of failing in Gradle. The filler generator takes `javac` and `jar` from `JAVA_HOME` when it is set.
- On macOS, cellular data never came up on 2+ devices: the framework restart that makes clones distinct left the RIL without an answer to its data call (MOBILE stuck CONNECTING), so a clone without Wi-Fi had no network and `run` failed at `net online`. On macOS `up` now restarts the RIL daemon when cellular is not up 15 s after that restart.
- `run scenarios/photo-upload.json` without the sample server running booted the devices, ran every round and only then failed at the judge with `fetch failed`. It now checks `GET /export` first and says how to start the server; a failed judge fetch names the URL.

## [0.2.4] - 2026-11-03

### Fixed
- `up` from a source checkout started without the on-device helper (no APK) and still reported success. It now builds the helper APK while the devices boot (skipped when the APK is newer than its source), and a helper that does not start stops the devices and exits non-zero with the reason; `--allow-no-helper` (MCP `allowNoHelper`) keeps the slower uiautomator/input path.

### Added
- `setup` has a `helper` step that builds the helper APK in a source checkout.

## [0.2.3] - 2026-11-03

### Fixed
- `setup` on macOS downloaded a cmdline-tools URL that no longer exists (since cmdline-tools 22 the Mac zips are per CPU); it now takes the file name from Google's repository.
- `setup` failed at once on a machine with no `java` on PATH, and `up` then failed creating the AVD ("JAVA_HOME is not set"); both now use the JRE `setup` installed.
- Emulator 37.2 never finished booting with `-gpu host` and Vulkan off; from 37.2 on Vulkan stays on (3 devices +668 MB idle, about +220 MB each). 37.1 and older keep the old flags.
- The tray badge counted every started device; it now counts the ones still running.

### Added
- CI runs the real `setup` and AVD creation on macOS.

## [0.2.2] - 2026-11-02

### Added
- Windows tray icon while devices run: a badge with the device count, click for each device and the last command. 51 MB and 0.17 % of one core; exits on `down` or when the emulators die. `CREWDROID_NO_TRAY=1` turns it off. Launch flags are unchanged.

### Changed
- `up` runs base-image preparation inside its failure path: a failed first-time prepare now stops what it started.

## [0.2.1] - 2026-11-02

### Added
- `up --wifi`: each device can get its own Wi-Fi (31 of 33 measured device boots, +9.4 % idle RAM; default stays one at a time). `net wifi` retries the connection when it fails (T74, T83).
- `examples/daeri/` and `docs/measurements/daeri-trial.md`: one app built by an agent on both sides, with the files to repeat it.

### Changed
- CLI commands load on demand, so `crewdroid --version` starts in 79 ms; README rows now time the installed command (T79).

### Fixed
- `judge --rules judge/proxy.rules.json` failed with `ENOENT` outside this repo; it now falls back to the bundled file.
- `type --into "<label>"` failed with `2 matches` on Material fields; it now prefers the editable node.

## [0.2.0] - 2026-10-29

### Added
- `setup`: installs the Android SDK pieces (JDK 17, cmdline-tools, platform-tools, emulator, google_atd images); `--dry-run` and `--yes`.
- `up` with no flags boots one device (s24ultra on the newest installed API <= 36); `devices` lists it.
- `install`, `launch` (start time, crash summary) and `logs` (one app's logcat lines) for building and checking an app on a device.
- `shot`, `tap`, `type`, `swipe` and `key` to see and drive the screen; the same names are MCP tools.
- `android-vibe-loop` agent skill and `scripts/check-vibe-loop.mjs`, which runs the whole loop over MCP.
- Vibe-coding demo GIF (`docs/demo/vibe.gif`, made by `scripts/demo-vibe.mjs`).
- On-device agent helper for fast screen reads and taps, with uiautomator as fallback (T52). Read times are in the README table.
- `screen` prints a compact outline and returns the changed screen after each action; `logs` shows the last 40 lines by default (T53).
- `run` on any APK: per-device Maestro flows, intents or adb commands with a network schedule, drain, and judge (T55). Flags form without a scenario file: `run --apk --flow --server` (T77).
- `proxy` recording HTTP proxy and `judge --log`: duplicate success, lost update, lost write and idle rules on the request log, with no app or server change (T69).
- `layout`: broken-screen sweep of an installed app over 5 Galaxy profiles x 3 font sizes (wrap, clip, offscreen, overlap, small targets) (T67).
- Device conditions: `net wifi|cellular|both|none` with handover and metered Wi-Fi (T63); `load off|low|mid|high` (T62); `up --cores --ram` (T64).
- CI on Windows, macOS and Linux, plus a Linux emulator smoke test (T58). A version tag publishes to npm and the MCP Registry (T68).
- `docs/measurements/atd-limits.md`: what the google_atd images lack (camera, browser, Play services) and what that breaks, with the README Limits section (T76).

### Changed
- Node >= 22 is required.
- Agent benchmark (`docs/measurements/agent-bench.md`): one add-a-note task takes 1,882 tokens with the tree path vs 6,183 with screenshots; time is a tie (10.58 s vs 10.46 s). The tree path also passes the fold and flip checks, the screenshot path fails both (T54).
- README opens with the develop-and-check loop and your own app; the bundled sample is the try-it-first path (T76).
- Ready time, idle CPU and disk were measured for 1 and 3 devices against stock google_atd and Android Studio's default AVD (T70, T72, T75; `docs/measurements/`).
- API 31 images: the black screen after a relaunch is detected and recovered (`launch --restart`, `shot`, `screen`).

## [0.1.0]

First release: N headless emulators with mixed Galaxy profiles and Android versions, per-device network states, scenario runner, server-data judge (`unique` / `count` / `noLostUpdate`), MCP server and agent skills.
