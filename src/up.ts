import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { cpus, freemem, release, tmpdir, totalmem } from "node:os";
import { join } from "node:path";
import { adb } from "./adb.ts";
import { avdHome, avdName, checkFleet, checkUserAvd, checkSpec, coresOf, ramMB } from "./avd.ts";
import { buildHelper, helperFresh, startHelper } from "./helper.ts";
import { checkLevel, setLoad } from "./load.ts";
import { makeDistinct } from "./identity.ts";
import { dirBytes, procs, sysImageDir, waitBoot } from "./measure.ts";
import { CREW_RE, killTree, launchDetached, listProcesses, ramMethod } from "./platform.ts";
import { proxyStop } from "./proxy.ts";
import { emulatorPath, sdkRoot } from "./sdk.ts";
import { compatWarning } from "./compat.ts";
import { assign, atdImages, loadProfiles, loadProfilesFile, parseScreen, relaunchBlackApis } from "./profiles.ts";
import { prepare, sleep, start, userAvdArgs } from "./snapshot.ts";
import { avdSlim } from "./slim.ts";
import { startTray, trayClear, trayState } from "./tray.ts";

const run = promisify(execFile);

export interface UpDevice {
  serial: string; port: number; avd: string; image: string; api: number; belowMinApi: boolean;
  profile: string; model: string; cores: number; ramMB: number; width: number; height: number; density: number; densitySource: string;
  wmSize: string; wmDensity: string; bootSeconds: number; readySeconds: number; distinctNotes: string[]; relaunchBlack: boolean;
  phases: Record<string, number>; // seconds since launch at the end of each step (T42)
  helper: Awaited<ReturnType<typeof startHelper>>;
  load?: Awaited<ReturnType<typeof setLoad>>; // up --load <level> (T62)
}

// One crewdroid run drives the emulators at a time. down() kills every crew-* instance, so a second run started meanwhile
// (two runs on one checkout, 2026-10-24) killed the first run's clones mid-setup -> "device offline" (T15).
// The owner is the first process that calls up()/down(); child processes inherit CREWDROID_OWNER and share it.
// A dead owner PID frees the lock (e.g. after `crewdroid up` exits with its emulators left running).
export const LOCK = () => process.env.CREWDROID_LOCK || join(tmpdir(), "crewdroid-emulators.lock");
export const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch (e: any) { return e.code === "EPERM"; } };
export function claimEmulators() {
  const me = process.env.CREWDROID_OWNER || String(process.pid);
  const owner = existsSync(LOCK()) ? readFileSync(LOCK(), "utf8").trim() : "";
  if (owner && owner !== me && alive(Number(owner))) throw new Error(`another crewdroid run (pid ${owner}) is using the emulators; wait for it to finish (lock ${LOCK()})`);
  writeFileSync(LOCK(), me);
  process.env.CREWDROID_OWNER = me;
}

async function waitAdb(serial: string, t0: number, timeoutMs = 540000) {
  for (let look = 15000; Date.now() - t0 < timeoutMs;) {
    if ((await adb(serial, ["get-state"], 5000, false).catch(() => "")) === "device") return;
    // an emulator that quit while starting (seen once, 2026-12-29, log ends at the GPU lines) was waited for the whole 9 min
    if (Date.now() - t0 > look) {
      look += 15000;
      if (!(await listProcesses(`-port ${serial.slice(9)}([ "]|$)`)).length) throw new Error(`${serial}: the emulator quit while starting; run up again (log: ${tmpdir()}, crewdroid-*-${serial.slice(9)}.log)`);
    }
    await sleep(500);
  }
}

// NOTE: Android's wm size only accepts up to 2x the display's physical size per side (base AVD: 1080x2340), so
// 3840x2160 came out as 2160x2160 (T18). Only a profile past that limit gets `-skin` (half its size, rounded up; the saved snapshot no longer matches, so cold boot) so the
// physical display is big enough; every other profile keeps the unchanged launch args.
const skinFor = (p: { width: number; height: number }) =>
  p.width > 2 * 1080 || p.height > 2 * 2340 ? ["-skin", `${Math.ceil(p.width / 2)}x${Math.ceil(p.height / 2)}`, "-no-snapshot-load"] : [];

// T36: no count -> one device (s24ultra on the highest installed API <= 36); an explicit count keeps the mixed behaviour.
export function upDefaults(a: { count?: number; profiles?: string[]; api?: number; screens?: string[]; profilesFile?: string }) {
  const single = a.count === undefined;
  return {
    count: a.count ?? 1,
    names: a.profiles ?? (single && !a.screens?.length && !a.profilesFile ? ["s24ultra"] : undefined),
    api: a.api ?? (single ? ("latest" as const) : undefined),
  };
}

function pickImages(api?: number | "latest") {
  const all = atdImages();
  if (api === undefined) return all;
  const have = all.map((x) => x.api).join(",") || "none";
  const hit = api === "latest" ? all.filter((x) => x.api <= 36).slice(-1) : all.filter((x) => x.api === api);
  if (!hit.length) throw new Error(`no google_atd image for API ${api} (installed: ${have})`);
  return hit;
}

export async function up(count: number, basePort = 5580, names?: string[], window = false, custom: { screens?: string[]; profilesFile?: string; api?: number | "latest"; cores?: number; ramMB?: number; gms?: boolean; load?: string; wifi?: boolean; allowNoHelper?: boolean } = {}) {
  // Validate every input before taking the lock or launching anything.
  const screens = (custom.screens ?? []).map(parseScreen);
  const all = [...loadProfiles(), ...(custom.profilesFile ? loadProfilesFile(custom.profilesFile) : [])];
  const named = names ? names.map((n) => all.find((p) => p.name === n) ?? (() => { throw new Error(`unknown profile '${n}' (have: ${all.map((p) => p.name).join(",")})`); })()) : undefined;
  // --screen alone -> only those screens; with --profiles -> named profiles then screens; --profiles-file alone -> its profiles.
  const profiles = [...(named ?? (screens.length ? [] : custom.profilesFile ? loadProfilesFile(custom.profilesFile) : all)), ...screens];
  const images = pickImages(custom.api);
  if (custom.load !== undefined) checkLevel(custom.load);
  const slots = assign(count, profiles, images).map((s) => {
    const spec = { ramMB: custom.ramMB ?? s.profile.ramMB, cores: custom.cores ?? s.profile.cores, gms: custom.gms };
    checkSpec(s.image, spec, { cpus: cpus().length, freeMB: freemem() / 2 ** 20 });
    return { ...s, spec, avd: avdName(s.image, spec) };
  });
  // ponytail: macOS freemem() leaves out reclaimable pages (far too low), so there only the total is checked.
  checkFleet(slots.map((s) => s.spec.ramMB ?? ramMB(s.image)), (process.platform === "darwin" ? totalmem() : freemem()) / 2 ** 20);
  claimEmulators();
  const ports = slots.map((_, i) => basePort + 2 * i);
  for (const p of ports) {
    if (await adb(`emulator-${p}`, ["get-state"], 5000, false).then(() => true, () => false)) throw new Error(`emulator-${p} already running (crewdroid down?)`);
  }
  const serials = ports.map((p) => `emulator-${p}`);
  trayState("starting", slots.map((s, i) => ({ serial: serials[i], port: ports[i], profile: s.profile.name, model: s.profile.model, api: s.api })));
  startTray();
  // A source checkout has no helper APK until it is built (npm ships one): build it alongside the boot, once.
  const helperBuilt = helperFresh() ? Promise.resolve() : (console.error("building the agent helper APK (first run or changed source)"), buildHelper());
  helperBuilt.catch(() => {}); // awaited per device below; this only keeps an early failure from being an unhandled rejection
  try {
    // Each (image, spec) needs a base AVD with a quickboot snapshot saved with the current knobs (avd.ts KNOBS); prepare() makes it
    // (boots writable on basePort) on first use and after a knob change.
    for (const s of new Map(slots.map((s) => [s.avd, s])).values()) {
      if (!avdSlim(join(avdHome(), `${s.avd}.avd`))) {
        console.error(`preparing ${s.avd} (first use or changed settings)`);
        await prepare(s.image, basePort, 3, s.spec);
      }
    }
    const t0s: number[] = [];
    for (const [i, s] of slots.entries()) {
      await start(s.avd, ports[i], true, ["-no-boot-anim", ...skinFor(s.profile)], window, custom.wifi);
      t0s.push(Date.now());
      if (i < slots.length - 1) await sleep(3000); // stagger launches; nothing to stagger after the last
    }
    const devices = await Promise.all(slots.map(async (s, i): Promise<UpDevice> => {
      const serial = serials[i];
      const phases: Record<string, number> = {};
      const mark = (k: string) => (phases[k] = Math.round((Date.now() - t0s[i]) / 100) / 10);
      await waitAdb(serial, t0s[i]);
      mark("adbDevice");
      const bootSeconds = await waitBoot(serial, t0s[i]);
      mark("bootCompleted");
      // NOTE: ATD's /system/build.prop sets debug.hwui.drawing_enabled=0, so apps never post a frame (screencap black,
      // window stuck on the boot logo). Not persist.*: set on every boot; apps started after this draw (ADR 0003).
      // NOTE: keep the system window animations on: off (or 0.1) a launch in the first 30 s stayed half drawn on screen in 7 of 190,
      // on: 2 of 133 (docs/measurements/capture.md).
      await adb(serial, ["shell", "setprop", "debug.hwui.drawing_enabled", "1"]);
      mark("hwui");
      // NOTE: prepare() saves the snapshot with adbd already root, so clones come up as root and the old fixed
      // 5 s + 3 s around `adb root` were pure wait (T42). Root is still needed by makeDistinct, net (tc) and triage (/data/anr).
      if ((await adb(serial, ["shell", "id", "-u"])) !== "0") {
        await sleep(5000);
        await adb(serial, ["root"], 20000);
        await sleep(3000);
      }
      mark("root");
      // T83: net.ts words its Wi-Fi failure hint by this marker (guest property, dies with the device; same pattern as debug.crewdroid.link)
      if (custom.wifi) await adb(serial, ["shell", "setprop", "debug.crewdroid.wifi", "1"]);
      // T42: clones of one snapshot share android_id, serial, MAC, hostname; makeDistinct (framework restart + probe
      // reinstall, ~27 s) only matters when two clones run side by side. A single device keeps the snapshot's identity.
      const distinctNotes = slots.length > 1 ? await makeDistinct(serial, i + 1) : [];
      mark("identity");
      const helper = helperBuilt.then(() => startHelper(serial), (e) => ({ ok: false, seconds: 0, note: e.message })); // T52: on-device helper for screen/tap/type, alongside the wm steps
      await adb(serial, ["shell", "wm", "size", `${s.profile.width}x${s.profile.height}`]);
      await adb(serial, ["shell", "wm", "density", String(s.profile.density)]);
      mark("wm");
      const helperStart = await helper;
      mark("helper");
      return {
        serial, port: ports[i], avd: s.avd, image: s.image, api: s.api, belowMinApi: s.belowMinApi,
        profile: s.profile.name, model: s.profile.model, cores: coresOf(s.avd), ramMB: ramMB(s.avd), width: s.profile.width, height: s.profile.height,
        density: s.profile.density, densitySource: s.profile.densitySource,
        wmSize: await adb(serial, ["shell", "wm", "size"]), wmDensity: await adb(serial, ["shell", "wm", "density"]),
        bootSeconds: Math.round(bootSeconds * 10) / 10, readySeconds: Math.round((Date.now() - t0s[i]) / 100) / 10, distinctNotes,
        relaunchBlack: relaunchBlackApis().includes(s.api), phases, helper: helperStart,
      };
    }));
    // Without the helper screen/tap/type fall back to uiautomator/input (seconds per call), so that is a failed up unless asked for.
    const noHelper = devices.filter((d) => !d.helper.ok);
    if (noHelper.length) {
      const why = `agent helper not running on ${noHelper.map((d) => d.serial).join(", ")}: ${[...new Set(noHelper.map((d) => d.helper.note))].join("; ")}`;
      if (!custom.allowNoHelper) {
        console.error(`ERROR ${why}; devices stopped. Fix it and run up again, or pass --allow-no-helper to use the slower uiautomator/input path`);
        throw new Error(`${why}; pass --allow-no-helper to continue without it`);
      }
      console.error(`WARN ${why}; --allow-no-helper: screen/tap/type use uiautomator/input`);
    }
    if (custom.load && custom.load !== "off") await Promise.all(devices.map(async (d) => { d.load = await setLoad(d.serial, custom.load!); }));
    const compat = compatWarning(sdkRoot());
    if (compat) console.error(compat);
    for (const d of devices.filter((x) => x.relaunchBlack)) {
      console.error(`WARN ${d.serial} API ${d.api}: screen can stay black after am start -S / force-stop + immediate start; wait 2 s between stop and start (ADR 0005)`);
    }
    trayState("ready", devices.map((d) => ({ serial: d.serial, port: d.port, profile: d.profile, model: d.model, api: d.api })));
    return { date: new Date().toISOString(), count, devices };
  } catch (e) {
    await down();
    throw e;
  }
}

// T01's metrics for `up` instances, on fresh boots: kills running crew instances first and its own at the end.
export async function measureUp(count: number, basePort = 5580, idleSec = 60, names?: string[]) {
  await down();
  try {
    const r = await up(count, basePort, names);
    const re = (port: number) => `-port ${port}([ "]|$)`;
    const before = await Promise.all(r.devices.map((d) => procs(re(d.port))));
    const w0 = Date.now();
    await sleep(idleSec * 1000);
    const after = await Promise.all(r.devices.map((d) => procs(re(d.port))));
    const wall = (Date.now() - w0) / 1000;
    // NOTE: clones of one AVD share its dir and system image, so each dir is counted once (on the first device using it).
    const seen = new Set<string>();
    const once = (dir: string) => (seen.has(dir) ? 0 : (seen.add(dir), dirBytes(dir)));
    const devices = r.devices.map((d, i) => {
      const dir = join(avdHome(), `${d.avd}.avd`);
      const avdDirBytes = once(dir);
      return {
        avd: d.avd, serial: d.serial, profile: d.profile, api: d.api, avdDirBytes, diskBytes: avdDirBytes + once(sysImageDir(dir)),
        bootSeconds: d.bootSeconds, readySeconds: d.readySeconds,
        ramMB: Math.round(after[i].ws / 1048576),
        cpuPercent: Math.round(((after[i].cpu - before[i].cpu) / wall) * 1000) / 10,
      };
    });
    const { stdout } = await run(emulatorPath(), ["-version"], { windowsHide: true });
    return {
      date: new Date().toISOString(),
      pc: { cpuModel: cpus()[0].model, cores: cpus().length, ramGB: Math.round(totalmem() / 2 ** 30), os: `${process.platform} ${release()}` },
      emulatorVersion: stdout.match(/version\s+(\S+)/)?.[1] ?? "unknown",
      method: ramMethod(), idleSeconds: idleSec, diskTotalBytes: devices.reduce((a, d) => a + d.diskBytes, 0), devices,
    };
  } finally {
    await down();
  }
}

// `up --avd` devices (T84) are not crew-* AVDs: their names and ports are kept here so down() can stop them (and only them).
const USER_AVDS = () => join(tmpdir(), "crewdroid-user-avds.json");
const userAvds = (): { name: string; port: number }[] => { try { return JSON.parse(readFileSync(USER_AVDS(), "utf8")); } catch { return []; } };
const nameRe = (n: string) => `(^|[ @"])${n.replace(/\./g, "\\.")}([ "]|$)`;

// Boots a user-made AVD as is (T84): no clone, -read-only, -wipe-data, -memory/-cores/-gpu or config.ini write, so what the
// user keeps on it survives down() and the next up --avd. Same return shape as up() for the fields the other commands read.
export async function upUserAvd(name: string, port = 5580, window = false) {
  checkUserAvd(name);
  claimEmulators();
  const serial = `emulator-${port}`;
  if (await adb(serial, ["get-state"], 5000, false).then(() => true, () => false)) throw new Error(`${serial} already running (crewdroid down?)`);
  if ((await listProcesses(nameRe(name))).length) throw new Error(`--avd ${name}: already running (an AVD cannot start twice); stop it first`);
  writeFileSync(USER_AVDS(), JSON.stringify([...userAvds().filter((u) => u.name !== name && u.port !== port), { name, port }]));
  trayState("starting", [{ serial, port, profile: name, api: 0 }]);
  startTray();
  try {
    const t0 = Date.now();
    await launchDetached(emulatorPath(), userAvdArgs(name, port, window), join(tmpdir(), `crewdroid-${name}-${port}.log`), window);
    await waitAdb(serial, t0);
    const bootSeconds = await waitBoot(serial, t0);
    // ATD only (ADR 0003): a runtime property, harmless on other images
    await adb(serial, ["shell", "setprop", "debug.hwui.drawing_enabled", "1"]);
    // The helper APK goes onto the device (screen/tap/type need it); the user's device is kept when it does not start.
    const helper = await startHelper(serial);
    if (!helper.ok) console.error(`WARN agent helper not running on ${serial}: ${helper.note}; screen/tap/type use uiautomator/input`);
    const size = await adb(serial, ["shell", "wm", "size"]), density = await adb(serial, ["shell", "wm", "density"]);
    const api = Number(await adb(serial, ["shell", "getprop", "ro.build.version.sdk"])) || 0;
    trayState("ready", [{ serial, port, profile: name, api }]);
    return { date: new Date().toISOString(), count: 1, devices: [{ serial, port, avd: name, api, profile: name, wmSize: size, wmDensity: density, bootSeconds: Math.round(bootSeconds * 10) / 10, readySeconds: Math.round((Date.now() - t0) / 100) / 10, helper }] };
  } catch (e) {
    await down({ only: name });
    throw e;
  }
}

// Kills only crewdroid instances: emulator/qemu processes whose command line names an AVD `crew-*`, plus the `up --avd` ones.
// only = one `up --avd` device by name: nothing else is touched.
export async function down(opts: { only?: string } = {}): Promise<{ killed: number[]; ports: number[] }> {
  claimEmulators();
  const mine = userAvds().filter((u) => !opts.only || u.name === opts.only);
  const re = [...(opts.only ? [] : [CREW_RE]), ...mine.map((u) => nameRe(u.name))].join("|");
  const list = () => (re ? listProcesses(re) : Promise.resolve([]));
  const procs = await list();
  const ports = [...new Set([...procs.map((p) => Number(p.cmd.match(/-port\s+(\d+)/)?.[1])).filter((p) => p > 0)])];
  for (const p of ports) await adb(`emulator-${p}`, ["emu", "kill"], 10000).catch(() => {});
  for (const t0 = Date.now(); ports.length && Date.now() - t0 < 5000 && procs.some((p) => alive(p.pid));) await sleep(100);
  await killTree((await list()).map((p) => p.pid));
  writeFileSync(USER_AVDS(), JSON.stringify(userAvds().filter((u) => !mine.some((m) => m.name === u.name))));
  if (!opts.only) await proxyStop({ clearDevices: false }); // T69: a `proxy start` worker would outlive its devices
  trayClear();
  return { killed: procs.map((p) => p.pid), ports };
}
