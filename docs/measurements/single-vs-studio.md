# One device: crewdroid vs Android Studio's default emulator (T72, FR-48)

Date: 2027-01-02. Host: Intel(R) Core(TM) Ultra 7 270K Plus, 24 threads, 31 GB RAM, win32 10.0.26300, emulator 37.3.10.0. Median of 3 runs per side; nothing else emulating.

- Studio side: AVD made with avdmanager (`pixel_9`, `system-images;android-36;google_apis_playstore;x86_64`, {"hw.ramSize":"2G","hw.cpu.ncore":"4","hw.lcd.width":"1080","hw.lcd.height":"2424","hw.lcd.density":"420","hw.gpu.mode":"auto","image.sysdir.1":"system-images\\android-36\\google_apis_playstore\\x86_64\\","disk.dataPartition.size":"2G"}), visible window, -gpu auto, quickboot (snapshot saved on exit).
- crewdroid side: crewdroid up (no flags): headless, -gpu host, snapshot, 2 cores; base AVD `crew-android-36-google_atd` (android-36/google_atd).

| | Studio default AVD | crewdroid |
|---|---|---|
| Cold boot to sys.boot_completed | 19.9 s | 12.9 s |
| Cold boot to first screen read | 22.4 s | 16 s |
| Start from snapshot to sys.boot_completed | 5.3 s | 3.3 s |
| Start from snapshot to first screen read | 7.9 (adb uiautomator dump) s | 7.5 (`crewdroid up` CLI, then adb uiautomator dump) s |
| Start from snapshot to first screen read, crewdroid through its MCP server | 7.9 (adb uiautomator dump) s | 5.6 (MCP `up`, then MCP `screen`) s |
| Host RAM after ready (60 s idle) | 3416 MB | 1496 MB |
| Idle CPU over 60 s (100 % = 1 core) | 63.1 % | 20 % |
| Disk (AVD + system image) | 7.37 GiB | 2.11 GiB |
| Screen read, median of 10 | 1974.5 (adb uiautomator dump) ms | 289.7 (`crewdroid screen` CLI) ms |
| Screenshot, median of 10 | 561.5 (adb screencap) ms | 289.1 (`crewdroid shot` CLI) ms |

Extra crewdroid rows: stock `adb` calls on the crewdroid device 1967.9 ms (dump) and 163.6 ms (screencap); MCP `screen` / `shot` on the running server 116.8 ms and 122.4 ms; the same functions in-process 115.2 ms and 117.9 ms.

## Where crewdroid's start from snapshot goes (median)
- `crewdroid up` CLI wall 4.7 s = node start, input checks, emulator launch call and exit 0.6 s +`up` ready 3.9 s. `up` phases, seconds from launch: adbDevice 3.3, bootCompleted 3.3, hwui 3.4, root 3.4, identity 3.4, wm 3.7, helper 3.7.
- Then the first stock `adb uiautomator dump` 2.8 s; row 4 is the two added.
- MCP path: `up` 4.3 s, first `screen` 1.4 s (on-device helper, no uiautomator), 5.6 s in all.

System image on disk (already included in the Studio disk row above; it can stay installed): 2.28 GiB.

## Per run
Studio: [{"coldBoot":18.8,"coldReady":22.1,"snapBoot":5.3,"snapReady":8.2,"snapLoadMs":444,"ramMB":3659,"cpuPercent":210.2,"screenMs":1974.5,"shotMs":564.3},{"coldBoot":19.9,"coldReady":22.4,"snapBoot":5.3,"snapReady":7.9,"snapLoadMs":808,"ramMB":3416,"cpuPercent":63.1,"screenMs":2007.5,"shotMs":542.1},{"coldBoot":20.2,"coldReady":23.7,"snapBoot":4.2,"snapReady":6.7,"snapLoadMs":408,"ramMB":2707,"cpuPercent":21,"screenMs":1971.7,"shotMs":561.5}]

crewdroid: [{"coldBoot":13.8,"coldReady":17.3,"snapBoot":4.9,"upReady":5.5,"upWall":6.1,"cliStart":0.6,"firstStockDump":2.9,"snapReady":8.9,"upPhases":{"adbDevice":4.9,"bootCompleted":4.9,"hwui":4.9,"root":5,"identity":5,"wm":5.4,"helper":5.4},"mcpUp":4.3,"mcpUpReady":3.9,"mcpUpPhases":{"adbDevice":3.3,"bootCompleted":3.3,"hwui":3.4,"root":3.4,"identity":3.4,"wm":3.7,"helper":3.7},"mcpScreenFirst":1.4,"mcpReady":5.8,"ramMB":1496,"cpuPercent":20.2,"stockScreenMs":1971.1,"stockShotMs":163.6,"screenMs":290.1,"shotMs":289.1,"inProcessScreenMs":115.9,"inProcessShotMs":120.4,"mcpScreenMs":118.1,"mcpShotMs":122.4},{"coldBoot":12.7,"coldReady":15.5,"snapBoot":3.3,"upReady":3.9,"upWall":4.7,"cliStart":0.8,"firstStockDump":2.8,"snapReady":7.5,"upPhases":{"adbDevice":3.3,"bootCompleted":3.3,"hwui":3.4,"root":3.4,"identity":3.4,"wm":3.7,"helper":3.7},"mcpUp":4.3,"mcpUpReady":3.9,"mcpUpPhases":{"adbDevice":3.3,"bootCompleted":3.3,"hwui":3.4,"root":3.4,"identity":3.4,"wm":3.7,"helper":3.7},"mcpScreenFirst":1.4,"mcpReady":5.6,"ramMB":1499,"cpuPercent":18.8,"stockScreenMs":1965.2,"stockShotMs":159.6,"screenMs":289.7,"shotMs":287,"inProcessScreenMs":115.2,"inProcessShotMs":117.2,"mcpScreenMs":116.8,"mcpShotMs":117.1},{"coldBoot":12.9,"coldReady":16,"snapBoot":3.3,"upReady":3.8,"upWall":4.4,"cliStart":0.6,"firstStockDump":2.8,"snapReady":7.1,"upPhases":{"adbDevice":3.3,"bootCompleted":3.3,"hwui":3.3,"root":3.4,"identity":3.4,"wm":3.7,"helper":3.7},"mcpUp":4.1,"mcpUpReady":3.7,"mcpUpPhases":{"adbDevice":3.2,"bootCompleted":3.3,"hwui":3.3,"root":3.4,"identity":3.4,"wm":3.6,"helper":3.6},"mcpScreenFirst":1.4,"mcpReady":5.5,"ramMB":1445,"cpuPercent":20,"stockScreenMs":1967.9,"stockShotMs":167.3,"screenMs":287.8,"shotMs":292.3,"inProcessScreenMs":114.3,"inProcessShotMs":117.9,"mcpScreenMs":116.6,"mcpShotMs":122.5}]

## Method
- boot: seconds from launch to sys.boot_completed=1 (adb getprop poll, 1 s)
- ready: seconds from launch to the first successful `adb exec-out uiautomator dump /dev/tty`; crewdroid snapshot start = wall time of `crewdroid up` (incl. node start) + that first dump
- mcpReady: crewdroid only: one `crewdroid mcp` server process kept running; seconds from sending the MCP `up` call (no args) until the MCP `screen` call on its device returns the outline
- cold: Studio: -no-snapshot-load. crewdroid: the `up` launch args plus -no-snapshot-load (up itself never cold boots)
- snapshot: Studio: quickboot snapshot saved on the previous exit. crewdroid: `crewdroid up` (default_boot of the base AVD)
- ram: WorkingSet64 (Get-Process), emulator + qemu processes of the instance, taken at the end of the 60 s idle window
- cpu: cumulative CPU seconds of those processes over 60 s idle, 100 % = 1 core
- calls: median of 10 calls per rep, then median of the 3 reps. Studio and crewdroid-stock: adb exec-out uiautomator dump /dev/tty and screencap -p. crewdroid: wall time of 'crewdroid screen|shot' as installed (node bin/crewdroid.mjs, a new node process per call), of the MCP screen/shot tools on the running server, and in-process
- disk: bytes actually allocated (NTFS compression and sparse holes excluded) of the AVD dir + its system image dir
