# Measured comparisons

How the numbers in the [README](../README.md) were taken, with their limits.

## One app, built by an agent on both

We gave an AI agent the same empty project, spec and buggy server twice: build a designated-driver app, check every feature on screen, fix what breaks, then test 3 drivers against the server. Same model, no human. One run per side, 2026-11-02 ([method and limits](measurements/daeri-trial.md), [files to repeat it](../examples/daeri/)).

| | Android Studio default AVD + adb + mobile-mcp | crewdroid |
|---|---|---|
| Empty project to finished 3-device test | 40 min 30 s | **13 min 42 s** |
| Bringing up 3 devices | 759 s | **41 s** |
| Server bugs found | 4 | 4 |
| Finished app, same scored run | passed | passed |

Same result, about a third of the time. Boot explains nearly half of the gap: without those 759 s the Studio side takes about 28 minutes, and an agent reusing a running emulator would not pay all of it. This is one run per side, not a benchmark, made on the older PC with emulator 37.1.11 (not repeated on 37.3.10).

The `run` command then took about 5 minutes for 3 devices x 5 rounds with network faults. It failed the buggy server 2 of 2 times and passed the fixed server 2 of 2 times.

## One device, against Android Studio's default emulator

If you found crewdroid because an AI agent on the stock emulator is slow, start here. One device, medians of 3 runs, measured on the same PC (raw runs in [`docs/measurements/single-vs-studio.json`](measurements/single-vs-studio.json)):

| | Android Studio default AVD | crewdroid `up` |
|---|---|---|
| Disk (AVD + system image) | 7.37 GiB | **2.11 GiB** |
| Host RAM after ready | 3416 MB (runs: 2707 to 3659) | **1496 MB** |
| Screen read in the MCP server (Studio side: `adb uiautomator dump`) | 1974.5 ms | **116.8 ms** |
| Screen read through the CLI | 1974.5 ms | **289.7 ms** |
| Screenshot in the MCP server (Studio side: `adb screencap`) | 561.5 ms | **122.4 ms** |
| Screenshot through the CLI | 561.5 ms | **289.1 ms** |
| Cold boot to `sys.boot_completed` | 19.9 s | **12.9 s** |
| Idle CPU, 60 s (100 % = 1 core) | 63.1 % (runs: 21 to 210.2) | 20 % |
| Start from snapshot to `sys.boot_completed` | 5.3 s | 3.3 s |
| Start from snapshot to the first screen read, CLI / MCP | 7.9 s | 7.5 s / 5.6 s |

Bold = crewdroid clearly ahead. Start from a snapshot to a readable screen is close to a tie through the CLI, and the Studio side's idle CPU varies too much between runs to call. Both sides show their home screen; crewdroid's is an empty black one. The CLI rows time the installed `crewdroid` command (`node bin/crewdroid.mjs`, a new node process per call; it starts in 77 ms, `--version`); the MCP rows time calls to one `crewdroid mcp` server kept running. `npx crewdroid` adds about 0.7 s to every call ([`cli-speed.json`](measurements/cli-speed.json)), so install it once (`npm i -g crewdroid`) or use the MCP server. Per-phase numbers in [`single-vs-studio.md`](measurements/single-vs-studio.md).

An AI agent driving one device (Field Notes demo app, "add a note and confirm it", 5 runs per path, API 34, s24ultra; raw in [`docs/measurements/agent-bench.json`](measurements/agent-bench.json)): path A reads crewdroid's text outline and taps by text, path B reads a screenshot after every action and taps by x,y.

| Agent, per task | Screenshots + x,y taps | crewdroid `screen` + `tap --text` |
|---|---|---|
| Estimated model input tokens | 6183 | 1652 |
| Tool time (s) | 5.24 | 4.97 (a tie, not faster) |
| Same task on fold5-main and flip6-cover at font 1.3, no re-deriving | FAIL (s24ultra x,y outside the screen) | pass |

What crewdroid adds over mobile-mcp + the stock emulator: a lighter device (table above, [`single-vs-studio.json`](measurements/single-vs-studio.json)), per-device network faults (`net`), layout checks across screens and fonts ([`layout.md`](measurements/layout.md)) and judging the server's data ([`run-app.json`](measurements/run-app.json)). What it does not add: tap / type speed, which is the same ([`agent-bench.json`](measurements/agent-bench.json); mobile-mcp itself was not benchmarked, path B stands in for screenshot-driven agents).

Setup: Android 16 (API 36); the Studio side is a `pixel_9` AVD from `google_apis_playstore` with default 2 GB RAM and 4 cores, window on, `-gpu auto`, quickboot; the crewdroid side is `up` with no flags (headless, 2 cores, `google_atd` image); Core Ultra 7 270K Plus, 31 GB, RTX 5070 Ti, Windows 11, emulator 37.3.10.0, 2027-01-03. The CLI rows include starting node.

## What only crewdroid does

1. **Judges the server, not the screen.** After a run, `crewdroid judge` reads your API's data and checks rules: `unique` (no duplicates), `count` (nothing missing), `noLostUpdate` (no silent overwrite). A bug comes back as `VIOLATION` lines and exit code 1, not as a screenshot to interpret. No export endpoint? `crewdroid proxy start --target http://127.0.0.1:8080` records every request the emulators send (through the Android system proxy, no app or server change), and `crewdroid judge --rules judge/proxy.rules.json --log proxy.jsonl` checks `dupSuccess` (one write applied twice), `lostUpdate` (two edits on the same version both accepted), `lostWrite` (a failed write never retried) and `idle` from that log. Plain HTTP only for now ([ADR 0008](adr/0008-proxy-judge.md)).
2. **Breaks one device at a time, mid-flow.** Network `airplane` / `nodata` / `slow` / `flaky` per device on its own schedule, fold / unfold during an upload, Doze, trim-memory, full storage, a low-end CPU / RAM spec. Every setter reads the state back.
3. **Runs a mixed fleet from one command.** Android 12 / 14 / 16 and S24 · Fold · Flip or any `WxH@dpi`, headless, all clones of one base image: 3 devices in 4.4-4.6 GB of host RAM and 5.7 GiB of disk (allocated).

Also in the box: crash / ANR triage, cold start and jank, APK inspection. Every command has `--json` and an exit code, and every command is an MCP tool.

```bash
npx crewdroid setup --yes        # Android SDK + emulator images, if you have none
npx crewdroid up --count 3       # S24 Ultra / API 34, Fold5 / API 34, Flip7 / API 36
npx crewdroid run --apk app.apk --flow flows/add-item.yaml --server http://127.0.0.1:8080   # your app: your Maestro flow on every device + network faults + judge, exit 1 on a bug
```

New to it? Try the bundled sample first (sample app + sample server with a race condition): `npx crewdroid run scenarios/photo-upload.json --seed 1`. Your own app step by step: [docs/guide-your-app.md](guide-your-app.md).

## Why not just the Android Emulator?

The stock emulator is one phone with a window, driven by hand. crewdroid is a *fleet* driven by a program.

| | Android Emulator / AVD Manager | crewdroid |
|---|---|---|
| Multi-user bugs | not a feature | `run` repeats a flow on every device at different timings, then `judge` checks the server: `unique`, `count`, `noLostUpdate` |
| Network | one toggle in Extended Controls | per-device `airplane`, `nodata`, `slow`, `flaky` on a randomised schedule, mid-upload |
| Devices | one AVD = one window, one disk image each | N read-only clones of one base image, mixed screens (S/Fold/Flip/any `WxH@dpi`) and API levels, one command |
| Interaction | click in a window | `--json` output + exit code on every command |
| Device state | GUI panels | `env` (GPS, battery, rotation, dark mode, font, locale, GSM, SMS, calls) and `app` (permissions, deep links, Doze, trim, full storage) — each setter reads its state back |
| Fold / Flip | needs a foldable AVD | `fold` / `unfold` on any clone: the app gets a real configuration change |
| For an AI agent | nothing to call | MCP server, `AGENTS.md`, 7 skills triggered by symptoms ("app crashed", "deep link does not open", "sync duplicated a row") |

Resources for 3 devices (3 API levels each; stock = `avdmanager` defaults, headless, fresh):

| | stock `google_apis` | stock `google_atd` | crewdroid |
|---|---|---|---|
| Disk | 27.0 GiB | 11.4 GiB (28.9 GiB file length) | **5.7 GiB** |
| Host RAM | 10.2 GB | 8.9 GB | **4.4-4.6 GB** |
| Idle CPU (100 % = 1 core) | 964-1125 % | 122-169 % | 90-129 % |

Disk = bytes really on disk (sparse holes and NTFS compression excluded), AVD folders plus system images; the crewdroid figure is taken while the three run (5.4 GiB at rest). Android versions: `google_apis` 13 / 14 / 16, the other two columns 12 / 14 / 16. Two rounds per stock column, four for crewdroid. The CPU gap against `google_apis` comes mostly from the image, not from crewdroid: stock `google_atd` is close. Measured on one Windows 11 PC (Core Ultra 7 270K Plus, 31 GB, WHPX, emulator 37.3.10), 2027-01-03. Raw JSON and method in [`docs/measurements/`](measurements/) (`baseline-apis.md`, `baseline-atd.md`, `up3.json`).

No barrier, by design. Real concurrency bugs come from retries, offline queues and late edits overlapping — not from pressing a button at the exact same millisecond. crewdroid gives each device its own delays and network schedule and lets the overlap happen, then reads the truth from the server ([ADR 0002](adr/0002-no-barrier.md)).

## What it finds

| Bug class | How crewdroid reproduces it | Rule that catches it |
|---|---|---|
| Duplicate upload after a retry (missing idempotency) | `flaky` network drops the response, the app's outbox retries with the same key | `unique(key)` |
| Dropped record (outbox lost on restart / airplane mode) | `airplane` during save, app restart offline, reconnect | `count(acks)` |
| Lost update (two users edit the same row, last write wins) | devices read the same version at different times and both PUT | `noLostUpdate(id,baseVersion)` |
| Fold during upload | `fold` / `unfold` while the outbox drains: the app must survive the configuration change with exactly one upload | `unique` + `count` |
| Crash / ANR only on one Android version or screen | mixed API 31/34/36 and S/Fold/Flip profiles in one run; `triage` reads the crash buffer, ANRs and exit reasons | — |

On your app: [docs/guide-your-app.md](guide-your-app.md) (`run --apk --flow --server`, proxy log rules `dupSuccess` / `lostUpdate` / `lostWrite`). On DAVx5 with 30 % of the answers cut, each committed-but-unanswered `PUT` was resent with `If-None-Match: *`, got `412` and made no second copy: 0 violations, 12 of 12 contacts ([`docs/measurements/run-app.json`](measurements/run-app.json)).

The bundled sample app (Kotlin, offline outbox, `probe-app/`) and sample server (`sample/server/`, `BUGGY=1` switch) make every row above reproducible on a laptop.
