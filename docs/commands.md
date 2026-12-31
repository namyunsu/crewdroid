# Commands

Every command, its options and what it reads back. Short version: [README](../README.md).

## All commands

Every command takes `--json` and exits non-zero on failure.

| Command | What it does |
|---|---|
| `crewdroid up --count N [--profiles a,b] [--screen WxH[@dpi],...] [--profiles-file f.json]` | boot N emulators with Galaxy profiles or your own screens (any size, e.g. `--screen 3840x2160@320`) |
| `crewdroid up [--cores 1\|2\|4\|6\|8] [--ram 896..8192]` | pick the guest CPU count and RAM like a real device spec (also `cores`/`ramMB` in a profile, e.g. `a16-lowend`); default 2 cores / 896 MB; a new spec builds its own base snapshot on first use (`docs/measurements/spec.md`) |
| `crewdroid up --no-gms` | Google Play services off, for apps that do not use Google maps, location or push. Own base image, made on first use (about 1 min). Measured on API 34 at 896 MB: 20 to 110 MB less host RAM (it varies with the base snapshot), and a WebView app showed its first page in 3 to 5 s every time (9 launches), against 3 to 20+ s with Play services on. FCM push does not work on it (`SERVICE_NOT_AVAILABLE`); API 31 and 36 not measured |
| `crewdroid up [--count N] --wifi` | each device can get its own Wi-Fi address; measured on Windows: 31 of 33 device boots got Wi-Fi from `net wifi`, the 2 misses were API 34 clones (wlan0 never associated), so `net wifi` asks for the access point again after 30 s (`docs/adr/0009-wifi.md`) (adds `-feature -WiFiPacketStream` to the clones, +9.4 % idle RAM; MCP `up` input `wifi: true`). Without it Wi-Fi gets an address on one device at a time. Each clone then sits on its own Wi-Fi network: clones cannot reach each other over Wi-Fi and wlan0 addresses can repeat. Untested on macOS and Linux (`docs/adr/0009-wifi.md`) |
| `crewdroid up --avd <name> [--window]` | boot an AVD you made yourself, as is: no clone, no reset, no config change, so its data survives `down` and the next `up --avd` (`crew-*` and `old-avd-*` are refused). `shot`/`screen`/`tap`/`type` work on its serial; the agent helper APK is installed on it |
| `crewdroid down` | kill every `crew-*` emulator (and the `up --avd` device) |
| `crewdroid net <serial> airplane\|nodata\|slow\|flaky\|online` | set one device's network state |
| `crewdroid net <serial> wifi\|cellular\|both\|none` | which link is up: the emulator's "AndroidWifi" access point, mobile data, both, neither; `slow` and `flaky` then act on the chosen link. Every `net` call returns the transport apps see (`default: wifi\|cellular\|none`, `metered`). By default Wi-Fi gets an address on one device at a time; with `up --wifi` each device can (31 of 33 measured device boots), at +9.4 % idle RAM (`docs/adr/0009-wifi.md`) |
| `crewdroid net <serial> handover [--to wifi\|cellular] [--during <ms>]` | move the default network to the other link while the app keeps running; `--during` = ms with no link in between (default 0: new link first) |
| `crewdroid net <serial> metered on\|off` | mark the Wi-Fi network metered, so apps that sync only on unmetered networks hold back |
| `crewdroid fold <serial>` / `unfold <serial>` | cover <-> main screen on a Fold/Flip profile |
| `crewdroid run --apk <app.apk> --flow <flow.yaml> --server <url>` \| `run <scenario.json> [--seed N]` | run a multi-device scenario on any APK (Maestro flow / intent / adb actions, network faults), then judge the proxy log or the server data ([guide](guide-your-app.md)) |
| `crewdroid judge --rules <file> --source <url\|file>` | check unique / count / noLostUpdate rules |
| `crewdroid hammer --url <base>` | server-side concurrency load without devices |
| `crewdroid slim` / `prepare` / `identity` | shrink disk, build base AVDs, make devices distinct |
| `crewdroid measure --up N` | measure disk, RAM, boot, idle CPU |
| `crewdroid triage` / `screen` / `perf` / `apk` | Android diagnostics, see below |
| `crewdroid env <serial> <what> [args]` | device environment: location, battery, rotation, dark, font, locale, mobile network, SMS, calls (see Environment) |
| `crewdroid app <serial> <pkg> <what> [args]` | app control: permissions, deep links / App Links, data clear, backup / restore, resource pressure (see App control) |
| `crewdroid shot` / `tap` / `type` / `swipe` / `key` | screenshot and input without mobile-mcp (see Screenshots and input) |
| `crewdroid mcp` | stdio MCP server exposing the above to an agent |

## Screenshots and input

| Command | What it does |
|---|---|
| `crewdroid shot <serial> [file.png]` | screenshot to `file.png` (default `./crewdroid-<serial>-<yyyymmdd-HHMMSS-mmm>.png`), taken by the on-device helper once the screen stopped moving (1.2 s at most; up to 5 s while it is one blank colour, e.g. a WebView app still loading), by `adb screencap` when the helper is busy ([measured](measurements/capture.md)). `--shot` on `tap`/`type`/`swipe`/`key`/`launch` (MCP `shot:true`) takes it right after the action in the same call; prints path, width x height and `blackRelaunch` (API 31 black screen recovered first, as in `screen`). The MCP tool returns the PNG as image content plus one text line. |
| `crewdroid tap <serial> <x> <y>` \| `'[n]'` \| `--text <T>` \| `--id <resource-id>` `[--index N]` | `input tap` at a point, at line `[n]` of the last `screen` outline (no new tree read while the same window has focus), or at the centre of the element whose text / content-desc or resource-id (full or the part after `:id/`) matches: exact first, then case-insensitive contains. No match, or several without `--index` (0-based), exits 1 with the candidates (text, id, bounds). |
| `crewdroid type <serial> <text> [--into <text\|id>]` | appends the text to the focused field through the on-device helper (any Unicode, e.g. Korean); `--into` taps the field first. Without the helper: `input text`, ASCII only, see below. |
| `crewdroid swipe <serial> up\|down\|left\|right [--times N]` \| `swipe <serial> x1 y1 x2 y2 [ms]` | finger direction over the middle 50 % of the current screen (`up` scrolls the content down). |
| `crewdroid key <serial> back\|home\|enter\|delete\|tab\|menu\|KEYCODE_*` | `input keyevent`; prints the focused window afterwards. |

`tap`, `type`, `swipe` and `key` then print the new screen outline (as `screen`), read once the tree is unchanged for 150 ms (1 s at most), so an agent needs no separate observe call; `--no-screen` (MCP `screen:false`) skips it, `--json` (MCP `format:"json"`) returns the result object with the outline as `screen`.

`screen`, `tap`, `type`, `swipe` and `key` go through a small on-device helper that `up` starts on every device (instrumentation APK `dev.crewdroid.agent`, reached over `adb forward` on 127.0.0.1; `docs/adr/0007-agent-helper.md`): a tree read takes tens of milliseconds instead of a `uiautomator dump`. Each result says `via: "helper"` or `via: "fallback"` (helper not answering: the old `uiautomator` / `input` path, then the helper is restarted). Points outside the screen exit 1 before anything is sent. Without the helper, non-ASCII text (e.g. Korean) is not typed: `type` exits 1 with the reason. `input text` only types characters in the device key map, ATD has no shell command that sets the clipboard for a paste (`cmd clipboard` has no implementation), and crewdroid does not install a keyboard app; pass such text through your app (intent extra, test hook) or install an IME such as ADBKeyboard yourself. The probe app has a form for these: `--es check form` (field id `name`, button `Send` -> `CrewProbe FORM <text>`, a 3-screen scroll whose bottom `END` logs `CrewProbe SCROLL END`). `node scripts/check-input.mjs` runs all of it on an API 34 and an API 36 device.

## Diagnostics

Read-only commands (nothing stays running on the device). Each takes `--json`; the same four are MCP tools.

| Command | Output |
|---|---|
| `crewdroid triage <serial> [--app <pkg>] [--heap out.hprof]` | `crashes` (logcat crash buffer: pkg, exception, top frame in the app, time), `anrs` (ActivityManager log + `dumpsys activity exit-info`), `anrTraces` (`/data/anr` headers, or `"unreadable"` without root), `exits` (exit reasons), `recentLog` (the app's last 200 lines), `summary`. `--heap` runs `am dumpheap` and pulls the hprof. |
| `crewdroid screen <serial> [--png file] [--bounds]` | focused window (`dumpsys window`) and screen size, then one line per visible element of the accessibility tree from the on-device helper (`uiautomator` as fallback): `[n] role "text" #id @x,y flags` (role btn / edit / text / img / list / check; a clickable card is one line with its texts; R8-obfuscated ids left out; `@x,y` = centre, `--bounds` adds `[l,t,r,b]`; flags `focused` / `checked` / `disabled`; `… N more below (swipe up)` for off-screen nodes). `--json` (MCP `format:"json"`) = the full tree `[{cls, text, desc, id, bounds, clickable, depth, editable?, scrollable?, checked?, focused?, disabled?}]`. Compose `testTag` shows as `id` only under `testTagsAsResourceId = true`. On API 31 a fully black screen left by an app relaunch (Android 12 emulator bug, any tool's `am start -S`) is recovered first (HOME + resume) and reported as `blackRelaunch`, so it is never mistaken for an app bug. |
| `crewdroid perf <serial> <pkg> [--activity .Main] [-- <am start extras>]` | cold start (`am force-stop`, 2 s, `am start -W`; TotalTime ms), frames / jank % / p50-p90-p99 from `dumpsys gfxinfo`, PSS total / Java / native KB from `dumpsys meminfo`. ATD images have no GPU: compare frame numbers between runs, not with a phone. |
| `crewdroid apk <file.apk>` | host only (`aapt2` from the newest `build-tools`): package, version, min/target SDK, permissions, exported activities, deep-link filters. |

The probe app has targets for these: `adb -s emulator-5580 shell am start -n dev.crewdroid.probe/.ProbeActivity --es check crash|anr|jank` (`anr`: tap the button, then tap again within 10 s). `node scripts/check-triage.mjs` runs all four on one API 34 device.

## Environment

`crewdroid env <serial> <what> [args] [--json]`. Every setter reads the state back and exits 1 with a message when it differs; bad values (`battery 150`, `rotate 9`, a serial that is not `emulator-<port>`) exit 1 before any adb call. Also an MCP tool (`env`).

| What | Meaning |
|---|---|
| `geo <lon> <lat> [alt]` | GPS fix (longitude first) and location switched on. Android only receives a fix while an app requests location, so the setter cannot fail on a mismatch: it only checks that location is on and reports the last fix Android saw (`androidLastFix`, `delivered`). The fix is confirmed only by the probe's `ENV loc=` line (`check=env`) |
| `battery <0-100> [ac|unplugged]` | level, and charger on or off |
| `rotate <0-3>` | auto-rotate off, fixed rotation |
| `sensor acceleration x:y:z` | accelerometer value |
| `dark on|off` / `font <scale>` | night mode / font scale (0.5 to 3) |
| `keyboard on\|off` | on-screen keyboard takes its room when a field has focus, so a covered field shows (API 36 only: the API 31 and 34 images have no keyboard, `on` fails there; its keys are blank in screenshots) |
| `locale <pkg> <tags>` | per-app locale, e.g. `locale dev.crewdroid.probe ko-KR,en`; API 33+ only (no shell command for the device-wide locale) |
| `gsm data home|roaming|searching|denied|off|on` | mobile network registration |
| `gsm signal <0-31> [--hold <sec>]` | signal strength; the console keeps it 15 s, `--hold` re-sends every 10 s. No read-back exists (console ack only) |
| `sms <from> <text>` / `call <number> [accept|cancel]` | incoming SMS (read back from the guest's SMS handler) / incoming call, answer, hang up (read back from the telephony registry) |
| `show` | every state above, read back from the device |

`rotate` also runs `wm fixed-to-user-rotation enabled`: without it, on the API 36 image WindowManager restored the previous rotation (`revertOverride`) at the next app launch. `rotate` and `show` read the lock back from settings and WindowManager. `gsm signal` is confirmed only by the console's OK (no read-back exists). Negative numbers work (`env emulator-5580 geo -122.084 37.422`). ATD has no Messages or Dialer app: SMS and calls change telephony state and broadcasts only. The probe app logs what it sees: `am start -n dev.crewdroid.probe/.ProbeActivity --es check env` -> `CrewProbe ENV dark=<bool> font=<scale> rot=<n> battery=<pct> loc=<lat>,<lon>|none` (`loc` needs the location permission: `pm grant`). `node scripts/check-env.mjs` runs all of it on 2 devices.

## App control

`crewdroid app <serial> <pkg> <what> [args] [--json]`. Setters read the state back and exit 1 with a message when it differs; bad names, buckets or sizes exit 1 before any adb call. Also an MCP tool (`app`).

| What | Meaning |
|---|---|
| `perm grant|revoke <perm…>` / `perm show [perm…]` | `pm grant/revoke` (`CAMERA` or `android.permission.CAMERA`); `show` parses the runtime permissions of `dumpsys package` into `{name, granted}` |
| `open <uri> [--pkg]` | `am start -a VIEW -c BROWSABLE -d <uri>` (`--pkg`: only this package). Nothing can handle it -> exit 1 `No Activity found` (ATD has no Chrome). A running app only gets its task brought to the front and never sees the uri: the result says `delivered: false`; force-stop it first |
| `links show` / `links force <domain>` / `links reset` | App Links (API 31+): `pm get-app-links`; `set-app-links --package <pkg> 2 <domain>` (approved without internet); `... 0 all` |
| `clear` | `pm clear`; read back with `run-as` (debuggable apps), else only pm's `Success` |
| `backup` / `restore` | `bmgr` with `com.android.localtransport/.LocalTransport` (present on the API 34 and 36 images; absent -> exit 1 with that reason). `backup` of an app with no data is rejected by the transport. `restore` uses the newest set |
| `pressure doze` / `standby <active|working_set|frequent|rare|restricted>` / `bg-restrict` / `battery-saver` | `deviceidle force-idle` (unplugs the fake battery first); `am set-standby-bucket`; `appops RUN_ANY_IN_BACKGROUND ignore`; `settings put global low_power 1` |
| `pressure trim <level>` | `am send-trim-memory` (HIDDEN ... COMPLETE). No read-back on the device: only am's ack. A background level to a foreground process, or a process that is not running, is an error. The probe logs `CrewProbe TRIM <level>` |
| `pressure reset` | undoes doze, battery unplug, standby bucket (-> active), bg-restrict, battery-saver |
| `fill-storage <GB>` / `fill-storage free` | `fallocate` a file in `/data/local/tmp`, read back with `df -k /data`; `free` removes it. The image has about 5.8 GB free |

The probe app has the deep links `crewdroid://probe/*` and `https://probe.crewdroid.example/*` (autoVerify) and logs `CrewProbe LINK <uri>`. `node scripts/check-app.mjs` runs all of it on 2 devices.

## Used-phone load

`crewdroid load <serial> off|low|mid|high [--keep-apps] [--json]`, or `crewdroid up --load <level>` (applied after boot). Also an MCP tool (`load`, and a `load` input on `up`). Off by default: a plain `up` installs nothing of this.

A real user's phone has many apps installed, several alive in the background, little free RAM and some CPU work going on. Each level is a fixed recipe: installed filler apps (30 / 80 / 150 tiny APKs, generated once by `scripts/gen-filler-apks.mjs`; every 3rd wakes up and schedules a periodic job), background processes of the load app `dev.crewdroid.load` (5 / 15 / 30), memory ballast until MemAvailable is at 50 / 30 / 15 % of its value with load off, CPU workers at 10 / 25 / 50 % of every guest core, and AlarmManager / JobScheduler wakeups. `off` force-stops the load app (processes, ballast, alarms, jobs) and uninstalls the fillers and the load app unless `--keep-apps`. The result is the measured guest state: MemAvailable (MB, %), swap, load average, CPU busy %, running processes, installed packages.

The default 896 MB guest has only ~130 MB free at idle, so lmkd kills apps from `low` on; use `--ram 2048` or more to tell the levels apart. What each level costs (cold start, jank, low-memory kills of the app under test, host CPU/RAM) on API 34 and 36: `docs/measurements/load.md` (`node scripts/check-load.mjs`).

## Add a device profile

A profile is a screen (width x height, density) applied with `wm size` / `wm density` after boot, not a separate AVD. Add an entry to `profiles/galaxy.json`:

```json
{ "name": "s25", "model": "Galaxy S25", "width": 1080, "height": 2340, "density": 420, "minAndroid": "15", "minApi": 35 }
```

Then `crewdroid up --count 1 --profiles s25`. `minApi` picks which Android image the device lands on.

Any size without editing that file: `crewdroid up --count 2 --screen 1920x720@160,3840x2160@320` (density optional, derived for a ~360dp short side), or `--profiles-file my.json` (same schema; see `profiles/custom.example.json`). Sizes beyond the host monitor work — up to 7680x2160 tested; see `docs/measurements/size.md`.

## How it stays light

Clones of one base AVD (`-read-only`), system images rewritten sparse + NTFS-compressed, quickboot RAM image zero-filled before the snapshot, `-lowram` with 896 MB guest RAM, host Vulkan off, no audio, no window. Every knob was measured one at a time: [`docs/measurements/slim.md`](measurements/slim.md) (disk), [`ram.md`](measurements/ram.md) (RAM), [`features.md`](measurements/features.md) (each runtime feature's idle cost).

Hidden emulators leave nothing in the taskbar, so on Windows `up` adds one tray icon: a badge with the device count, green when ready. A small panel shows once for 5 s when the devices are ready (it never takes the focus, and stays away over full-screen apps); click the icon to open it again. It lists each device, the last action (command name only, never typed text) and the time left until the automatic stop, with buttons to extend that time or stop all devices. English or Korean, light or dark, following Windows. It holds about 100 MB of private memory (most of it paged out: 15 to 18 MB resident right after the panel closes) while devices run, and exits on `down` or when the emulators die, so nothing stays behind. `CREWDROID_NO_TRAY=1` turns it off.

Devices an agent forgot are stopped for you: `up` leaves a small watcher (70 MB, 0.02 % of one core) that runs `down` after 15 minutes without use, or as soon as the MCP server that ran `up` exits. Use = a crewdroid command, or a touch, key or app start on the device from anything else (a Maestro flow, mobile-mcp, plain adb, your mouse). Screenshots or logs taken by other tools do not count. A later command on a stopped device says why it stopped and to run `up` again. A long command such as `run` or `layout` counts as use while it runs. `up --idle-minutes 120` changes the time (MCP `idleMinutes`, env `CREWDROID_IDLE_MINUTES`); `0` keeps the devices until `down`.
