# Baseline: stock google_apis AVDs x3 (T70)

- Date: 2027-01-02 · raw: `baseline-apis.json` · script: `scripts/measure-stock.mjs` · n=2 rounds (fresh AVDs each round)
- PC: Intel(R) Core(TM) Ultra 7 270K Plus 24 threads, 31 GB RAM, win32 10.0.26300
- Emulator: 37.3.10.0 · images: `google_apis` (API 33, 34, 36)
- AVDs: `avdmanager create avd -d pixel_9`, default RAM/cores, fresh (never run before), launched `-avd <name> -port <port> -no-window (nothing else)`; 60 s idle sampling after all booted, 3 s launch stagger (as `measure --up 3`)
- RAM = WorkingSet64 (Get-Process); CPU % is of one core (100 % = 1 core); ready = boot_completed (stock has no extra setup steps)
- Disk, two metrics (AVD dir + system image, each image once): **allocated** = bytes really on disk (sparse holes and NTFS compression excluded, `allocBytes` as in slim.md) and **logical** = summed file lengths (`dirBytes`).

| Round | Disk allocated | Disk logical | Host RAM | Idle CPU | Boot / ready (API 33 / 34 / 36) |
|---|---|---|---|---|---|
| 1 | 27.03 GiB | 27.25 GiB | 10.20 GB | 1125 % | 44.4 / 43.4 / 60.2 s |
| 2 | 27.04 GiB | 27.32 GiB | 10.16 GB | 964 % | 28.5 / 44.4 / 42 s |

- Range over 2 rounds: disk allocated **27.03-27.04 GiB** (logical 27.25-27.32 GiB), RAM **10.16-10.20 GB**, idle CPU **964-1125 %**.
- crewdroid on the same PC: `up3.json`.
