# Screenshot speed and correctness

2026-12-29, Windows 11, RTX 5070 Ti, emulator 37.2.12, one s24ultra on google_atd API 34 (896 MB, 2 cores). API 31 and 36 were not measured (images not installed here).
Repeat: `node --import tsx scripts/check-shot.mjs`.

| What | Before (`adb exec-out screencap -p`) | After (helper `GET /shot`) |
|---|---|---|
| `shot`, still screen, median of 150 in a row | 354 ms | 175 ms (204-208 ms in two other runs) |
| `shot` right after `am start -W` shows the finished screen | 0 of 10, 230 ms (caught the start animation) | 58 of 60, about 695 ms (it waits for the start animation) |
| Emulator working set after 150 shots | 1721 MB | 1742 MB |
| Emulator private bytes after 150 shots | 2439 MB | 2679 MB, flat from shot 50 on |

Once, in a loop of HOME + launch + shot every 0.7 s, the guest's graphics stopped for about 5 s (a real "isn't responding" dialog); not seen again. Cause unknown.

## System window animations off (tried, not kept)

A shot right after a launch would take 128 instead of 645 ms, but in the first 30 s after a boot the screen itself then stayed half drawn (bottom rows black, unchanged for 1.5 s): scale 0 in 5 of 71 launches, scale 0.1 in 2 of 119, scale 1 in 0 of 73.

The half-drawn screen is rarer but not gone with the animations on: the 2 misses in the table above are it (the same picture 1.5 s later). Plain `adb screencap`, 0.6 s after the launch, met it in 0 of 60, too few to say whether a capture during the first draw causes it. `launch --shot` (2 s after the start) and `--shot` on an action (after the screen settled) do not capture during it.

## WebView app (Capacitor, a real app), launch to page

| Guest RAM | am start TotalTime | page drawn after | `launch --restart --shot` |
|---|---|---|---|
| 896 MB (default) | 2745 ms | about 5 s, swap nearly full | 10-12 s, blank in 2 of 3 |
| 2048 MB | 372-714 ms | about 1.5 s | 3.3-3.5 s, right in 3 of 3 |

## Vulkan off on emulator 37.2.12 (tried, not changed)

`src/avd.ts` keeps Vulkan on from 37.2 because 37.2.13 did not boot without it on an RTX 3080. Here 37.2.12 booted with it off (2 of 2 cold boots), drew the same picture and used 1425 instead of 1626 MB.
