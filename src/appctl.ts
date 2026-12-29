import { readFileSync } from "node:fs";
import { z } from "zod";
import { adb, assertSerial } from "./adb.ts";
import { apk } from "./apk.ts";
import { parseStart } from "./perf.ts";
import { parseExitInfo, triage } from "./triage.ts";
import type { Tool } from "./mcp.ts";
import { relaunchBlackApis } from "./profiles.ts";

const sh = (serial: string, cmd: string, ms = 30000) => adb(serial, ["shell", cmd], ms);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pkgOf = (p: string) => { if (!/^[\w.]+$/.test(p)) throw new Error(`bad package name '${p}'`); return p; };
const text = (e: any) => `${e.stdout ?? ""}\n${e.stderr ?? ""}\n${e.message ?? ""}`.trim();

// ---- install ----
// Capacitor / Cordova page inside an APK (file names in a zip are plain text). Such an app swaps at the default 896 MB: a real one
// started in 2.7 s instead of 0.4 s and its page came up after 5 s instead of 1.5 s (docs/measurements/capture.md).
export const isWebViewApk = (apk: Buffer) => apk.includes("assets/public/index.html") || apk.includes("assets/www/index.html");

// `all` = every running crew device. NOTE: devices() lives in mcp.ts (which loads this file), so import it on use.
export async function install(target: string, file: string, grant = false) {
  const serials = target === "all" ? (await (await import("./mcp.ts")).devices()).map((d) => d.serial) : [assertSerial(target)];
  if (!serials.length) throw new Error("no running crewdroid devices");
  // a non-APK has no manifest: still let adb give its own failure text
  const pkg = await apk(file).then((a) => a.package, () => null);
  const results = await Promise.all(serials.map(async (serial) => {
    try {
      const out = await adb(serial, ["install", "-r", ...(grant ? ["-g"] : []), file], 180000);
      return /Success/.test(out) ? { serial, package: pkg, ok: true, result: "Success" } : { serial, package: pkg, ok: false, result: out.split(/\r?\n/).at(-1) ?? "failed" };
    } catch (e: any) {
      const t = text(e);
      return { serial, package: pkg, ok: false, result: t.match(/INSTALL_\w+/)?.[0] ?? t.split(/\r?\n/).filter(Boolean).at(-1) ?? "failed", detail: t.split(/\r?\n/).filter(Boolean).slice(-3).join(" | ").slice(0, 400) };
    }
  }));
  const ok = results.every((r) => r.ok);
  let hint: string | undefined;
  if (ok && isWebViewApk(readFileSync(file))) {
    const kb = Math.min(...await Promise.all(serials.map(async (s) => Number((await sh(s, "grep MemTotal /proc/meminfo")).match(/\d+/)?.[0]))));
    if (kb < 1.5 * 2 ** 20) hint = "WebView app (Capacitor/Cordova) on a low-RAM device: it starts about 5x slower and screenshots can catch a page that is still loading; run `down`, then `up --ram 2048` (MCP ram: 2048)";
  }
  return { file, grant, results, ok, ...(hint ? { hint } : {}) };
}

// ---- launch ----
const ARG_RE = /^[A-Za-z0-9._$/:=-]+$/;
export async function launch(serial: string, pkg: string, o: { activity?: string; restart?: boolean; extras?: string[] } = {}) {
  assertSerial(serial); pkgOf(pkg);
  const extras = o.extras ?? [];
  // adb shell joins these into one device shell line: no metacharacters
  for (const x of [...(o.activity ? [o.activity] : []), ...extras]) if (!ARG_RE.test(x)) throw new Error(`bad --activity/extra '${x}' (allowed: A-Z a-z 0-9 . _ $ / : = -)`);
  const comp = o.activity ? `${pkg}/${o.activity}` : (await sh(serial, `cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.LAUNCHER ${pkg}`)).split(/\r?\n/).at(-1)!.trim();
  if (!comp.includes("/")) throw new Error(`no launcher activity for ${pkg} on ${serial} (installed?): ${comp}`);
  if (o.restart) { await sh(serial, `am force-stop ${pkg}`); if (relaunchBlackApis().includes(Number(await sh(serial, "getprop ro.build.version.sdk")))) await sleep(2000); } // never `am start -S`; the pause is for API 31's black relaunch (ADR 0005)
  const out = await adb(serial, ["shell", "am", "start", "-W", "-n", comp, ...extras], 120000);
  const start = parseStart(out);
  if (start.status !== "ok") throw new Error(`am start ${comp} failed: ${out.slice(0, 300)}`);
  await sleep(2000);
  const alive = !!(await sh(serial, `pidof ${pkg}`).catch(() => ""));
  const r: any = { serial, pkg, component: comp, restart: !!o.restart, totalTime: start.totalTime, launchState: start.launchState, crashed: !alive };
  if (!alive) { const c = (await triage(serial, pkg)).crashes.at(-1); r.crash = c ? { exception: c.exception, topFrame: c.topFrame, time: c.time } : null; }
  return r;
}

// ---- logs ----
const LINE = /^(\d\d-\d\d \d\d:\d\d:\d\d\.\d+)\s+(\d+)\s+(\d+)\s+([VDIWEF])\s+(.+?)\s*: (.*)$/;
const LEVELS = "VDIWEF";
export interface LogLine { time: string; pid: number; tid: number; level: string; tag: string; message: string }
export function parseLogs(out: string): LogLine[] {
  const r: LogLine[] = [];
  for (const l of out.split(/\r?\n/)) {
    const m = l.match(LINE);
    if (m) r.push({ time: m[1], pid: Number(m[2]), tid: Number(m[3]), level: m[4], tag: m[5], message: m[6] });
  }
  return r;
}
export function parseSince(s: string): number {
  const m = s.match(/^(\d+)([sm]?)$/);
  if (!m) throw new Error(`bad --since '${s}' (60s, 90, 2m)`);
  return Number(m[1]) * (m[2] === "m" ? 60 : 1);
}

// Default view (T53): consecutive equal lines folded into one with `repeat`, and each stack trace (a run of "at ..." lines)
// cut to its first 8 frames in the app's own package (first 8 frames when none is), followed by a "… N frames cut" line; messages over 200 characters are cut.
export const TAIL = 40;
export function shorten(lines: LogLine[], pkg: string): (LogLine & { repeat?: number })[] {
  const out: (LogLine & { repeat?: number })[] = [];
  const isFrame = (l: LogLine) => /^\s*at /.test(l.message);
  for (let i = 0; i < lines.length;) {
    const l = lines[i];
    if (isFrame(l)) {
      let j = i;
      while (j < lines.length && isFrame(lines[j]) && lines[j].pid === l.pid) j++;
      const run = lines.slice(i, j), app = run.filter((f) => f.message.trim().slice(3).startsWith(pkg + "."));
      const keep = (app.length ? app : run).slice(0, 8);
      out.push(...keep);
      if (run.length > keep.length) out.push({ ...run[run.length - 1], message: `  … ${run.length - keep.length} frames cut` });
      i = j;
      continue;
    }
    const prev = out.at(-1), message = l.message.length > 200 ? `${l.message.slice(0, 199)}…` : l.message;
    if (prev && prev.level === l.level && prev.tag === l.tag && prev.message === message && prev.pid === l.pid) { prev.repeat = (prev.repeat ?? 1) + 1; prev.time = l.time; }
    else out.push({ ...l, message });
    i++;
  }
  return out;
}

// all = everything of today's buffer at level V (the old default); otherwise level >= I, shortened, the last 40 lines
export async function logs(serial: string, pkg: string, o: { since?: string; level?: string; seconds?: number; all?: boolean } = {}) {
  assertSerial(serial); pkgOf(pkg);
  const level = (o.level ?? (o.all ? "V" : "I")).toUpperCase();
  if (!/^[VDIWEF]$/.test(level)) throw new Error(`bad --level '${o.level}' (V D I W E)`);
  const cutoffSec = o.since ? parseSince(o.since) : 0;
  if (!(await sh(serial, `pm path ${pkg}`).catch(() => ""))) throw new Error(`${pkg} is not installed on ${serial}`);
  let pid = Number((await sh(serial, `pidof ${pkg}`).catch(() => "")).split(/\s+/)[0]) || 0;
  const running = pid > 0;
  if (!running) {
    const start = [...(await sh(serial, "logcat -b all -d -v threadtime | grep 'Start proc'; true", 60000)).matchAll(new RegExp(`Start proc (\\d+):${pkg.replace(/\./g, "\\.")}/`, "g"))].at(-1);
    pid = Number(start?.[1]) || parseExitInfo(await sh(serial, `dumpsys activity exit-info ${pkg}`))[0]?.pid || 0;
    if (!pid) throw new Error(`${pkg} is not running and no earlier pid was found in the log`);
  }
  // cutoff in the device's own clock and time zone, same shape as logcat's time column (string compare works)
  const cutoff = cutoffSec ? await sh(serial, `date -d @$(( $(date +%s) - ${cutoffSec} )) +'%m-%d %H:%M:%S.000'`) : "";
  let raw: string;
  if (o.seconds) {
    // follow for N s: the killed adb still hands over what it read
    raw = await adb(serial, ["logcat", "-v", "threadtime", ...(running ? [`--pid=${pid}`] : ["-b", "all"])], o.seconds * 1000, false).catch((e: any) => { if (e.killed) return String(e.stdout ?? ""); throw e; });
  } else raw = await sh(serial, running ? `logcat -d -v threadtime --pid=${pid}` : `logcat -b all -d -v threadtime | grep -E ' +${pid} +[0-9]+ [VDIWEF] '; true`, 60000);
  const all = parseLogs(raw).filter((l) => l.pid === pid && LEVELS.indexOf(l.level) >= LEVELS.indexOf(level) && l.time >= cutoff);
  const short = o.all ? all : shorten(all, pkg), lines = o.all ? all : short.slice(-TAIL);
  return {
    serial, pkg, pid, source: running ? "pid" : "last-pid", count: all.length, level, ...(o.all ? {} : { earlier: short.length - lines.length }),
    ...(running ? {} : { note: `${pkg} is not running; showing lines from its last pid ${pid} (logcat -b all)` }), lines,
  };
}

// one text line per log line (CLI default and MCP text): time without the date, level, tag, message, "(xN)" when folded
export const logLine = (l: LogLine & { repeat?: number }) => `${l.time.slice(6)} ${l.level} ${l.tag}: ${l.message}${l.repeat ? ` (x${l.repeat})` : ""}`;
export const logsHint = (r: { earlier?: number; count: number }) => (r.earlier ? `… ${r.earlier} earlier lines (all:true / --all for everything, level V)` : "");

export const mcpTools: Tool[] = [
  {
    name: "install", description: "Use after each build: adb install -r [-g] a host .apk on one emulator or `all` crew devices (replaces the old version, keeps data). Returns ok and per device package + Success or the adb failure code (INSTALL_FAILED_*).",
    input: { target: z.string().describe("emulator-<port> or all"), apk: z.string().describe("host path to the .apk"), grant: z.boolean().default(false).describe("-g: grant all runtime permissions") },
    run: (a) => install(a.target, a.apk, a.grant),
  },
  {
    name: "launch", description: "Use to open the app after install, or restart it (restart:true) after a change. am start -W, then checks the process 2 s later. Returns component, totalTime ms and crashed; crashed:true comes with crash {exception, topFrame} (then call logs or triage).",
    input: { serial: z.string().describe("emulator-<port>"), pkg: z.string(), activity: z.string().optional().describe("e.g. .MainActivity; default = launcher activity"), restart: z.boolean().default(false), extras: z.array(z.string()).default([]).describe('am start extras, e.g. ["--es","check","crash"]'), shot: z.boolean().default(false).describe("true = also return a screenshot (image) of the screen after it") },
    run: (a) => launch(a.serial, a.pkg, { activity: a.activity, restart: a.restart, extras: a.extras }),
  },
  {
    name: "logs", description: "Use to see what the app printed or why it failed: one app's logcat lines only (its pid; its last pid when not running). Default: the last 40 lines at level >= I, one text line each `HH:MM:SS.mmm L Tag: message`, equal lines in a row folded `(xN)`, stack traces cut to the top 8 app frames. all:true = today's whole output at level V (max 500 lines); since:\"1m\" limits to recent lines; format:\"json\" = {lines:[{time, level, tag, message}]}.",
    input: { serial: z.string().describe("emulator-<port>"), pkg: z.string(), since: z.string().optional().describe("60s | 90 | 2m"), level: z.enum(["V", "D", "I", "W", "E"]).optional().describe("default I (V with all)"), all: z.boolean().default(false), seconds: z.number().int().min(1).max(300).optional().describe("follow for N s"), format: z.enum(["text", "json"]).default("text") },
    run: async (a) => {
      const r0 = await logs(a.serial, a.pkg, a), r = { ...r0, truncated: r0.lines.length > 500, lines: r0.lines.slice(-500) };
      if (a.format === "json") return r;
      return [...(r.note ? [r.note] : []), ...(logsHint(r) ? [logsHint(r)] : []), ...r.lines.map(logLine)].join("\n") || `no lines from ${a.pkg} (pid ${r.pid}) at level >= ${r.level}`;
    },
  },
];
