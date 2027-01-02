# Baseline: stock google_atd AVDs x3 (T70)

- Date: 2027-01-02 · raw: `baseline-atd.json` · script: `scripts/measure-stock.mjs` · n=2 rounds (fresh AVDs each round)
- PC: Intel(R) Core(TM) Ultra 7 270K Plus 24 threads, 31 GB RAM, win32 10.0.26300
- Emulator: 37.3.10.0 · images: `google_atd`, the same ones `up --count 3` uses (API 31, 34, 36)
- AVDs: `avdmanager create avd -d pixel_9`, default RAM/cores, fresh (never run before), launched `-avd <name> -port <port> -no-window (nothing else)`; 60 s idle sampling after all booted, 3 s launch stagger (as `measure --up 3`)
- RAM = WorkingSet64 (Get-Process); CPU % is of one core (100 % = 1 core); ready = boot_completed (stock has no extra setup steps)
- Disk, two metrics (AVD dir + system image, each image once): **allocated** = bytes really on disk (sparse holes and NTFS compression excluded, `allocBytes` as in slim.md) and **logical** = summed file lengths (`dirBytes`).

| Round | Disk allocated | Disk logical | Host RAM | Idle CPU | Boot / ready (API 31 / 34 / 36) |
|---|---|---|---|---|---|
| 1 | 11.45 GiB | 28.89 GiB | 8.90 GB | 169 % | 20 / 25.1 / 33.3 s |
| 2 | 11.44 GiB | 28.90 GiB | 8.93 GB | 122 % | 17.2 / 19.3 / 42 s |

- Range over 2 rounds: disk allocated **11.44-11.45 GiB** (logical 28.89-28.90 GiB), RAM **8.90-8.93 GB**, idle CPU **122-169 %**.
- crewdroid on the same PC: `up3.json`.
