# Verified toolchain (T68)

Every `scripts/check-*.mjs` was last run on these builds. `setup` and `up` print one WARN line (not an error) when the installed emulator or a google_atd image revision differs. The values live in `src/compat.ts` (`VERIFIED`); `scripts/check-versions.mjs` fails when this file and that constant disagree.

| What | Verified |
|---|---|
| emulator | 37.1 (any 37.1.x; checks ran on Pkg.Revision 37.1.11) |
| emulator | 37.2.12 (this build only, see below) |
| emulator | 37.3.10 (this build only, see below) |
| google_atd android-31 (x86_64) | revision 1 |
| google_atd android-34 (x86_64) | revision 1 |
| google_atd android-36 (x86_64) | revision 1 |

Emulator 37.2.12 was added on 2026-12-30 (Windows 11, RTX 5070 Ti, Vulkan off) after `check-vibe-loop`, `check-install`, `check-shot` and `check-layout-cmd` passed on API 34 (except its `--flow` step: Maestro was not installed). API 31 and 36, the multi-device checks and the network checks were not rerun on it. 37.2.13 is not verified: it did not boot with Vulkan off, so it runs with Vulkan on.

Emulator 37.3.10 was added on 2026-12-31 on the same PC, Vulkan off: 4 of 4 cold boots (3 with Vulkan off), 12 of 12 snapshot boots, and a base image saved by 37.2.12 still boots. The same four checks passed on API 34 with the same exception. API 31 and 36, other GPUs, the multi-device and the network checks were not run on it; if the first `up` cannot boot, set `CREWDROID_KNOBS={"vulkan":true}`.

Read from `<sdk>/emulator/source.properties` and `<sdk>/system-images/android-N/google_atd/<abi>/source.properties` on 2026-10-27. After rerunning the checks on a new build, update both this table and `src/compat.ts`.
