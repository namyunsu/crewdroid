# Agent driving benchmark: tree (crewdroid) vs screenshots (T49, re-measured T54)

Date: 2027-01-02 · raw: `agent-bench.json` · script: `node scripts/bench-agent.mjs`
Device: s24ultra (Physical size: 1080x2340), API 34, `emulator-5580` · app: Field Notes (`demo-app/`) · 5 runs per path, interleaved.

Task: open the Field Notes demo app, add a note 'Fix pump #3', confirm it appears in the list. Deterministic, no LLM. These numbers are **observation cost and latency**, not a model's success rate.

- **A (crewdroid way, T54 defaults):** `screen` once (compact outline), then `tap --text` / `type --into` / `tap --text`; each returns the settled new screen, which is the next observation (Save's returned screen shows the new card). `logs` (default view) confirms the app's `SAVED` line. No other calls.
- **B (screenshot way, how pixel-based agents and computer-use drive an emulator window), unchanged since T49:** `screencap -p` PNG after every action, taps by x,y; `tap` / `type` with `screen:false`, i.e. returning only the point as in T49.
  B's x,y come from an untimed uiautomator dump standing in for the vision model's "find the button in the image": no misses, no time. B's shot after a tap does not wait for the screen to settle and B's confirm reads the last image for free (untimed dump). These favour B.
- Both paths go through the same crewdroid MCP server over stdio; only the observation differs. Model think time is not counted on either side.
- Tokens: text = characters / 4; image = Anthropic's vision formula, long edge scaled to <= 1568 px, then tokens ≈ width × height / 750 (https://docs.claude.com/en/docs/build-with-claude/vision). One 1080x2340 screenshot = 1513 tokens (223925 PNG bytes).

## Per task (mean of 5/5 A and 5/5 B successful runs), before (T49, 2026-10-26, commit 1274c6b) and after

| Metric | A before (T49) | A after | B before (T49) | B after | B / A after |
|---|---|---|---|---|---|
| Estimated model input tokens | 9695 | 1652 | 6212 | 6183 | 3.74x |
| Wall time (s) | 23.91 | 4.97 | 10.26 | 5.24 | 1.05x |
| Tool calls | 7 | 6 | 8 | 8 | 1.33x |
| Observation payload (bytes) | 38793 | 6618 | 922820 | 777459 | 117.48x |

## Per call, path A (mean seconds; reported, not gated: the <= 0.5 s wish of request 2026-10-27 task 1)

| Tool | T49 | T54 | <= 0.5 s wish |
|---|---|---|---|
| `screen` | 3.27 | 0.22 | met |
| `tap` | 3.24 | 0.7 | not met |
| `type` | 4.4 | 0.33 | met |
| `logs` | 0.29 | 0.13 | - |

`tap` and `type` include the returned screen: the helper waits on the device until no accessibility event came for 150 ms and the tree reads the same 50 ms later.

## Per step (mean)

| Path | Step | Tool | Runs | Seconds | Bytes | Tokens |
|---|---|---|---|---|---|---|
| A | launch | launch | 5 | 2.89 | 197 | 50 |
| A | observe (screen) | screen | 5 | 0.22 | 1720 | 428 |
| A | tap New note (+screen) | tap | 5 | 0.69 | 399 | 100 |
| A | type into title (+screen) | type | 5 | 0.33 | 419 | 105 |
| A | tap Save (+screen) | tap | 5 | 0.71 | 1775 | 441 |
| A | confirm (logs) | logs | 5 | 0.13 | 2108 | 528 |
| B | launch | launch | 5 | 2.91 | 197 | 50 |
| B | observe (shot) | shot | 5 | 0.24 | 223993 | 1530 |
| B | tap New note (x,y) | tap | 5 | 0.07 | 15 | 4 |
| B | observe (shot) | shot | 5 | 1.05 | 164652 | 1530 |
| B | type | type | 5 | 0.08 | 19 | 5 |
| B | observe (shot) | shot | 5 | 0.15 | 169273 | 1530 |
| B | tap Save (x,y) | tap | 5 | 0.06 | 15 | 4 |
| B | confirm (shot) | shot | 5 | 0.67 | 219295 | 1530 |

## Runs

| Path | Run | OK | Seconds | Tokens | Calls |
|---|---|---|---|---|---|
| A | 1 | yes | 5.65 | 1662 | 6 |
| A | 2 | yes | 5.4 | 1662 | 6 |
| A | 3 | yes | 4.54 | 1662 | 6 |
| A | 4 | yes | 4.6 | 1662 | 6 |
| A | 5 | yes | 4.64 | 1610 | 6 |
| B | 1 | yes | 6.47 | 6183 | 8 |
| B | 2 | yes | 5.38 | 6183 | 8 |
| B | 3 | yes | 4.77 | 6183 | 8 |
| B | 4 | yes | 4.78 | 6183 | 8 |
| B | 5 | yes | 4.81 | 6183 | 8 |

Failure modes seen: none in these runs.
Failure modes not exercised (B gets them for free here): a vision model misreading a button's position or text, tapping during the
bottom-sheet animation, re-taking a screenshot to check. A's `tap --text` fails with the list of candidates instead of tapping the wrong spot.

## API 36 (one run per path, s24ultra)

| Path | OK | Seconds | Tokens | Per call (s) |
|---|---|---|---|---|
| A | yes | 5.09 | 2383 | observe (screen) 0.21; tap New note (+screen) 0.77; type into title (+screen) 0.44; tap Save (+screen) 0.83; confirm (logs) 0.12 |
| B | yes | 4.72 | 6183 | observe (shot) 0.15; tap New note (x,y) 0.05; type 0.05; tap Save (x,y) 0.05; confirm (shot) 0.59 |

## Robustness: other screens at font 1.3, no re-deriving

A taps by text as on s24ultra; B reuses the x,y it learned on s24ultra (New note 819,2205; Save 540,2193). Same API 34 device, `wm size` / `wm density` of the profile and `font_scale 1.3`, one run each.

| Profile | Screen | A (by text) | B (s24ultra coordinates) |
|---|---|---|---|
| fold5-main | 1812x2176@420 | pass | FAIL: tap New note (x,y): error: point (819, 2205) is outside the screen 1812x2176 |
| flip6-cover | 720x748@320 | pass | FAIL: tap New note (x,y): error: point (819, 2205) is outside the screen 720x748 |

## Time to first usable device

| Way | Time to ready |
|---|---|
| `crewdroid up --profile s24ultra --api 34` (returns when the device is ready) | 5.2 s |
| Stock AVD, cold boot (`-no-snapshot-load`) | 14.7 s |
| Stock AVD, first boot of the fresh AVD | 32.1 s |
| Stock AVD, quick boot (snapshot Android Studio saves on exit) | 3.4 s |

Stock AVD: avdmanager create avd -d medium_phone -k "system-images;android-34;google_atd;x86_64" + hw.gpu.mode=auto, hw.keyboard=yes; window shown (minimized), deleted afterwards. Flags: `-netdelay none -netspeed full -avd bench-stock-34 -port 5592` (Android Studio's standalone launch; `-port` added to stay off other emulators). Measured: command start -> sys.boot_completed=1 (stock) / `up` returned, device ready (crewdroid), wall seconds. Same machine as the A/B runs, measured right after them.
Cold boot over `up`: 2.8x.

## Where the cost goes

- A: one `screen` outline = 428 tokens (1720 bytes), one default `logs` = 528 tokens; each action's returned screen is in its row above. B: one screenshot = 1513 tokens.
- A: the tree comes from the on-device helper (T52), not `uiautomator dump`. A `shot` takes 0.5 s.
- Both: `launch` (am start -W, then a 2 s crash check) is 2.89 s of A's 4.97 s and 2.91 s of B's 5.24 s.
- Per-call wish not met for `tap` (0.7 s): most of it is the app's own transition after the tap (measured in T54 by polling the tree after a tap: Field Notes' editor sheet is in the tree 0.3-0.6 s after the tap on this emulator; Save closes the sheet and animates the new card in, 300 ms), plus the 150 ms quiet period that makes the returned screen a settled one.
- B pays nothing here for finding the buttons (untimed dump, 0.5 s per task left out); a real vision model would add its own image-reading time and misses.

## What this means for an agent

1. Observation tokens per task: tree 1652 vs screenshots 6183: the tree path is 3.74x fewer tokens.
2. Tool time per task: tree 4.97 s vs screenshots 5.24 s: the tree path is 1.05x faster (gate, user 2026-10-29 "time tie allowed": A <= B x 1.1 = 5.76 s, met; the 5-run spread is about +-3 s); tree taps go by text and fail with candidates instead of hitting a guessed pixel.
3. A ready device: `crewdroid up` 5.2 s vs stock emulator cold boot 14.7 s (2.8x; stock quick boot 3.4 s, fresh first boot 32.1 s).
