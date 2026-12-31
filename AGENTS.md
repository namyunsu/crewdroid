# crewdroid

Lightweight multi-user Android field lab on top of Google's emulator: a development-loop tool (build, install, check while you write the app; push, Google sign-in, Play and the camera app still need a real phone, see `docs/measurements/atd-limits.md`). Boots N headless emulators with mixed Galaxy profiles and Android versions, sets per-device network states, then judges server data for concurrency bugs (duplicate / missing / overwritten records).

## Install and run
```bash
npm ci                                   # Node >= 22, Android SDK + emulator >= 36.4; Windows x64, macOS (Apple Silicon) or Linux with WHPX/HVF/KVM
npx tsx src/cli.ts up --count 3 --json   # boot 3 mixed devices (emulator-5580, 5582, ...)
npx tsx src/cli.ts run scenarios/photo-upload.json --seed 1 --server-port 5595
npx tsx src/cli.ts down                  # always stop what you started
npm test                                 # success line: "# fail 0"
```
After publishing: `npx crewdroid <cmd>`. Every command takes `--json` and exits non-zero on failure.

## Commands
| Command | What it does | Status |
|---|---|---|
| `up` | no flags = 1 device (s24ultra, newest API <= 36); `--count N` mixed profiles from `profiles/galaxy.json`; `--api 31\|34\|36` pins the image; `--profile` = `--profiles`; `--avd <name> [--window]` = boot your own AVD as is (no clone, reset or config change; `crew-*`/`old-avd-*` refused); `Windows: a tray icon shows devices and the last command until `down` (`CREWDROID_NO_TRAY=1` = off); `--no-gms` = Google Play services off, for apps that do not use Google maps, location or push (own base image, made on first use in about 1 min; -20 to -110 MB, a WebView app shows its first page in 3-5 s instead of 3-20+ s; MCP `gms: false`); `--wifi` = each device can get its own Wi-Fi (31 of 33 measured device boots; default: one at a time; +9.4 % idle RAM, clones on separate Wi-Fi networks, untested on macOS/Linux; ADR 0009); from a source checkout it builds the on-device helper APK first, and a helper that does not start fails `up` unless `--allow-no-helper`; devices stop by themselves after 15 min without use (crewdroid commands, or touches and app starts from any tool) or when the MCP server that ran `up` exits (`--idle-minutes N`, 0 = keep) | implemented |
| `devices` | list running crew emulators: serial, api, profile, screen, booted | implemented |
| `down` | kill every `crew-*` emulator (and the `up --avd` device) | implemented |
| `net` | per-device network state: airplane / nodata / slow / flaky / online | implemented |
| `load` | used-phone load: `load <serial> off\|low\|mid\|high [--keep-apps]` or `up --load <level>` (filler apps, background processes, RAM ballast, CPU, wakeups) | implemented |
| `env` | location, battery, rotation, dark mode, font, on-screen keyboard (API 36), locale, network, SMS/call (`env <serial> <what> [args]`) | implemented |
| `app` | permissions, deep links, data clear, backup, resource pressure | implemented |
| `install` | `adb install -r [-g]` an APK on one emulator or `all` (`install <serial\|all> <apk> [--grant]`) | implemented |
| `launch` | start an app, TotalTime, crash summary (`launch <serial> <pkg> [--activity .Main] [--restart] [-- <extras>]`) | implemented |
| `logs` | one app's logcat lines: last 40 at level >= I, repeats folded, stack traces cut (`logs <serial> <pkg> [--since 60s] [--level I] [--seconds N] [--all]`) | implemented |
| `shot` | screenshot PNG once the screen stopped moving (`shot <serial> [file.png]`; MCP returns image content); `--shot` / `shot:true` on tap, type, swipe, key, launch = right after the action | implemented |
| `tap` | tap a point, an element or line `[n]` of the last screen, then print the new screen (`tap <serial> <x> <y>` \| `[n]` \| `--text T` \| `--id ID` `[--index N]` `[--no-screen]`) | implemented |
| `type` | type any text into the focused field via the on-device helper (`type <serial> <text> [--into <text\|id>]`; without the helper ASCII only) | implemented |
| `swipe` | `swipe <serial> up\|down\|left\|right [--times N]` or `x1 y1 x2 y2 [ms]` | implemented |
| `key` | `key <serial> back\|home\|enter\|delete\|tab\|menu\|KEYCODE_*` | implemented |
| `fold` | fold a fold/flip profile to its cover screen (`fold <serial>`) | implemented |
| `unfold` | unfold a fold/flip profile to its main screen (`unfold <serial>`) | implemented |
| `layout` | broken-screen sweep of any installed app on ONE device: 5 Galaxy profiles x fonts 1.0/1.3/2.0 (15 combos, app restarted each), findings wrap / clip / offscreen / overlap (> 20 %) / target (< 48 dp) from the helper's tree, PNG with boxes per combo with findings, exit 1 on any (`layout <serial> <pkg> [--activity .X] [--flow f.yaml] [--profiles a,b] [--fonts 1.0,2.0] [-- <extras>]`) | implemented |
| `triage` | crashes, ANRs, exit reasons, heap dump | implemented |
| `screen` | focused activity + one line per visible element `[n] role "text" #id @x,y flags` (`--json` = full tree, `--bounds`) | implemented |
| `perf` | start time, frame jank, memory | implemented |
| `apk` | manifest summary of an APK (host only) | implemented |
| `judge` | rules on server data: unique / count / noLostUpdate (`--rules <file> --source <url\|file>`); on a proxy log: dupSuccess / lostUpdate / lostWrite / idle (`--log proxy.jsonl`, `judge/proxy.rules.json`) | implemented |
| `proxy` | recording HTTP proxy, devices pointed at it by the system proxy setting, no app/server change (`proxy start --target http://host:port [--port 5590] [--devices ...] [--lose-acks P]` \| `stop` \| `log`; `run --proxy 5590 --log f.jsonl`) | implemented |
| `hammer` | N virtual users against the API | implemented |
| `run` | scenario on any APK: up, install, per-device `actions` (`{maestro}` / `{intent}` / `{adb}`) + network schedule, drain, judge (proxy log by default), down; `"preset": "probe"` = the bundled probe app (`docs/guide-your-app.md`); no file: `run --apk app.apk --flow f.yaml [--flow ...] [--setup-flow s.yaml] --server http://host:port [--count 3] [--repeat 5] [--no-network] [--print-scenario]` | implemented |
| `setup` | install SDK pieces (JDK 17, cmdline-tools, platform-tools, emulator, google_atd images); `--dry-run`, `--yes` | implemented |
| `mcp` | stdio MCP server wrapping the commands above | implemented |
| `prepare`, `identity`, `slim`, `measure` | base-image maintenance and measurement | implemented |
| `reap` | internal: the idle watcher `up` starts (not for people) | implemented |
| `version` | print the package version and ask npm for a newer one (`--json`: `{version, latest, update}`; `crewdroid --version` = no network). `up`, `help` and the MCP server print an `UPDATE` line when one is out: tell the user, or run its command after `down` (`CREWDROID_NO_UPDATE_CHECK=1` = off) | implemented |
| `help` | what crewdroid is for, the loop, limits, usage (same text as the MCP `instructions`, `src/guide.ts`) | implemented |

## Vibe-coding loop (one device, build and check an app)
Skill: `.agents/skills/android-vibe-loop/SKILL.md`. Same names as MCP tools and CLI commands; pass the serial from `up` to every step.
1. `setup` (dry run; once per machine) -> every step `present`.
2. `up` (no args = one s24ultra device) -> `devices[0].serial`, e.g. `emulator-5580`.
3. `install <serial> app.apk` after each build; `launch <serial> <pkg> --restart` -> `crashed:false` (true = read `logs`).
4. `screen <serial>` = outline, one line per element (`[3] btn "Send" #send @540,1210`) to find what to tap; `shot <serial>` = pixels to judge the look.
5. `tap --text|--id|x y|[n]`, `type <text> --into <field>`, `swipe up`, `key back`; each prints the new screen (no extra `screen` call); several matches -> retry with `--index N`.
6. `logs <serial> <pkg> --since 1m` = only this app's last 40 lines (`--all` = everything). Repeat 3-6 per change; `down` when finished.
Verified end to end over MCP by `node scripts/check-vibe-loop.mjs` (prints each step's time and the total).

## Safety rules (every agent must keep)
- adb only against `emulator-<port>`. A USB phone may be plugged in; never use a bare `adb` or the phone serial. Go through `src/adb.ts`.
- One crewdroid run at a time. `down` kills every `crew-*` instance, so a second session on the same checkout breaks the first ("device offline"). `up`/`down`/`slim`/`prepare` take `%TEMP%\crewdroid-emulators.lock`; if another live process owns it, stop and report; never kill it.
- No barrier ("press at the same moment" sync). It was rejected; do not add one.
- Emulators are clones (`-read-only`) of one base AVD; never delete or modify base AVDs.
- Do not change launch flags, AVD config or `KNOBS` in a new feature. Kill emulators you started.
- No hard-coded SDK paths; use `src/sdk.ts`.

## Where things live
- `docs/measurements/` measurement JSON and tables (disk, RAM, CPU, boot time).
- `.agents/skills/` agent skills (`crewdroid` umbrella skill first). `.mcp.json` MCP servers.
- Emulator host address seen from the device: `10.0.2.2`.
