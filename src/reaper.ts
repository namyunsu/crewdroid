import { readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { adb } from "./adb.ts";
import { launchDetached } from "./platform.ts";
import { trayIdle } from "./tray.ts";

// Gives back the RAM and CPU of devices nobody uses (~1.4 GB each; idle CPU creeps up the longer they run). CLI and MCP `up`
// start this detached watcher; it runs `down` after N minutes without a crewdroid command, or as soon as the MCP server that
// ran `up` is gone (the agent session ended without `down`). A running command (run, layout, hammer...) refreshes the
// activity file every minute, so it is never cut off. Touches and app starts that did not come from crewdroid (a Maestro flow,
// mobile-mcp, plain adb, a mouse on --window) count as use too. The watcher exits when the devices are gone or a newer `up` replaced it.
// Library calls of up() (check-*.mjs scripts) start none. `--idle-minutes 0` / CREWDROID_IDLE_MINUTES=0 = keep them.
export const DEFAULT_IDLE_MINUTES = 15;
export const ACTIVITY = () => join(tmpdir(), "crewdroid-activity");
const STOPPED = () => join(tmpdir(), "crewdroid-stopped"); // why the watcher ran `down`, for the next command that misses its device
const PID = () => join(tmpdir(), "crewdroid-reaper.pid");

export function idleMinutes(flag?: string | number) {
  const v = Number(flag ?? process.env.CREWDROID_IDLE_MINUTES ?? DEFAULT_IDLE_MINUTES);
  if (!Number.isFinite(v) || v < 0) throw new Error(`--idle-minutes must be 0 (never) or more, got '${flag}'`);
  return v;
}

const touch = () => { try { writeFileSync(ACTIVITY(), ""); } catch { /* best effort */ } };
const PROBE = "dumpsys power | grep ' lastUserActivityTime='; dumpsys activity activities | grep -o 'lastLaunchTime=-[0-9dhms]*'";
// Milliseconds since the last touch/key or activity start on the device, from PROBE's output; undefined when it shows neither.
export function deviceIdleMs(out: string): number | undefined {
  const unit: Record<string, number> = { d: 864e5, h: 36e5, m: 6e4, s: 1000, ms: 1 };
  const ages = [...out.matchAll(/\blastUserActivityTime=\d+ \((\d+) ms ago\)/g)].map((m) => Number(m[1]));
  for (const [, t] of out.matchAll(/lastLaunchTime=-(\w+)/g)) ages.push([...t.matchAll(/(\d+)(ms|[dhms])/g)].reduce((n, [, v, u]) => n + Number(v) * unit[u], 0)); // -1m5s20ms
  return ages.length ? Math.min(...ages) : undefined;
}

// Moves the activity time forward to the last use on any device, whoever caused it.
async function noteOutsideUse(ports: number[]) {
  const ages = await Promise.all(ports.map((p) => adb(`emulator-${p}`, ["shell", PROBE], 5000, false).then(deviceIdleMs, () => undefined)));
  const last = Date.now() - Math.min(...ages.map((a) => a ?? Infinity));
  if (last > mtime(ACTIVITY())) try { utimesSync(ACTIVITY(), last / 1000, last / 1000); } catch { /* best effort */ }
}

// A command failed: if its device is not running, say so and what to do, instead of adb's "device not found".
export async function goneHint(serial?: string): Promise<string | undefined> {
  if (!/^emulator-\d+$/.test(serial ?? "") || await adb(serial!, ["get-state"], 5000, false).then(() => true, () => false)) return;
  let why = "";
  try { why = ` (stopped by itself: ${readFileSync(STOPPED(), "utf8")})`; } catch { /* not stopped by the watcher */ }
  return `${serial} is not running${why}. Run up again, then install the app again; for longer breaks use --idle-minutes 60 (MCP idleMinutes).`;
}

// Marks a command as running until the returned function is called.
export function busy(): () => void {
  touch();
  const t = setInterval(touch, 60000);
  t.unref();
  return () => { clearInterval(t); touch(); };
}

export async function startReaper(ports: number[], minutes: number, owner?: number) {
  rmSync(STOPPED(), { force: true });
  if (!minutes || !ports.length) return;
  touch();
  trayIdle(minutes, ACTIVITY());
  const bin = join(import.meta.dirname, "..", "bin", "crewdroid.mjs");
  await launchDetached(process.execPath, [bin, "reap", "--ports", ports.join(","), "--idle-minutes", String(minutes), ...(owner ? ["--owner", String(owner)] : [])], join(tmpdir(), "crewdroid-reaper.log")).catch((e) => console.error(`WARN idle watcher not started (${e.message}); call down when finished`));
  console.error(`devices stop by themselves after ${minutes} min without use (crewdroid commands, touches, app starts)${owner ? " or when this MCP server exits" : ""} (--idle-minutes 0 = never)`);
}

const listening = (port: number) => new Promise<boolean>((ok) => {
  const s = connect(port, "127.0.0.1", () => { s.destroy(); ok(true); }).on("error", () => ok(false));
  s.setTimeout(2000, () => { s.destroy(); ok(false); });
});
const mtime = (f: string) => { try { return statSync(f).mtimeMs; } catch { return 0; } };

// The watcher loop (`crewdroid reap`). Returns why it stopped.
export async function reap(ports: number[], minutes: number, owner?: number, tickMs = 30000, pidFile = PID()) {
  writeFileSync(pidFile, String(process.pid));
  const { alive, down } = await import("./up.ts");
  const t0 = Date.now();
  for (let misses = 0; ;) {
    await sleep(tickMs);
    if (readFileSync(pidFile, "utf8").trim() !== String(process.pid)) return "replaced by a newer up";
    misses = (await Promise.all(ports.map(listening))).some(Boolean) ? 0 : misses + 1;
    if (misses >= 2) return "devices gone";
    const idleMs = () => Date.now() - Math.max(t0, mtime(ACTIVITY()));
    if (idleMs() >= Math.min(60000, minutes * 60000)) await noteOutsideUse(ports);
    const idle = idleMs();
    const why = owner && !alive(owner) ? `MCP server pid ${owner} that ran up exited` : idle >= minutes * 60000 ? `not used for ${minutes} min` : "";
    if (!why) continue;
    try {
      const r = await down();
      writeFileSync(STOPPED(), why);
      return `${why}: down stopped ports ${r.ports.join(",") || "none"}`;
    } catch (e: any) {
      console.error(`${new Date().toISOString()} ${why}, down failed (${e.message}); retrying`); // e.g. another run holds the lock
    }
  }
}
