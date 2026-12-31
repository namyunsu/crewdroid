import { readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z, type ZodRawShape } from "zod";
import { adb } from "./adb.ts";
import { hammer } from "./hammer.ts";
import { judge } from "./judge.ts";
import { NET_COMMANDS, setNet } from "./net.ts";
import { CREW_RE, listProcesses } from "./platform.ts";
import { loadProfiles } from "./profiles.ts";
import { runScenario } from "./scenario.ts";
import { flagScenario } from "./scenario-actions.ts";
import { busy, goneHint, idleMinutes, startReaper } from "./reaper.ts";
import { shot, shotContent } from "./shot.ts";
import { trayAction } from "./tray.ts";
import { down, up, upDefaults, upUserAvd } from "./up.ts";
import { GUIDE } from "./guide.ts";
import { VERSION, latest, updateNotice } from "./version.ts";

// A feature module adds MCP tools by exporting `mcpTools: Tool[]`; serve() picks up every src/*.ts that does.
// `long` tools get a `timeoutSec` input and should print progress with console.error (sent as logging notifications).
// `content` (optional) turns the result into MCP content items (e.g. an image); without it a string result is sent as is
// (the compact screen / logs text), anything else as JSON text.
export type ContentItem = { type: "text"; text: string } | { type: "image"; mimeType: string; data: string };
export interface Tool { name: string; description: string; input: ZodRawShape; long?: boolean; run(args: any): Promise<unknown>; content?(result: any): ContentItem[] }

// Running crew emulators. NOTE: same process query as down() in up.ts (crew-* AVD on the command line); profile is
// recovered by matching the device's current wm size/density against profiles/galaxy.json (up() does not record it).
export async function devices(): Promise<{ serial: string; avd: string; api: number | null; profile: string; size: string; density: string; screen: string; cores: number | null; ramMB: number | null; booted: boolean }[]> {
  const byPort = new Map<number, { avd: string; cores: number | null; ramMB: number | null }>();
  for (const { cmd } of await listProcesses(CREW_RE)) {
    const port = Number(cmd.match(/-port\s+(\d+)/)?.[1]);
    const avd = cmd.match(/(?:^|[ @"])(crew-[^ "]+)/)?.[1];
    const n = (re: RegExp) => Number(cmd.match(re)?.[1]) || null; // guest spec as launched (T64)
    if (port > 0 && avd) byPort.set(port, { avd, cores: n(/-cores\s+(\d+)/), ramMB: n(/-memory\s+(\d+)/) });
  }
  const profiles = loadProfiles();
  const wm = async (serial: string, what: string) => {
    const out = await adb(serial, ["shell", "wm", what], 5000, false).catch(() => "");
    return (out.match(/Override \w+: (\S+)/) ?? out.match(/Physical \w+: (\S+)/))?.[1] ?? "";
  };
  return Promise.all([...byPort].sort(([a], [b]) => a - b).map(async ([port, { avd, cores, ramMB }]) => {
    const serial = `emulator-${port}`;
    const [size, density] = [await wm(serial, "size"), await wm(serial, "density")];
    const match = profiles.filter((p) => `${p.width}x${p.height}` === size && String(p.density) === density).map((p) => p.name);
    const booted = (await adb(serial, ["shell", "getprop", "sys.boot_completed"], 5000, false).catch(() => "")).trim() === "1";
    return { serial, avd, api: Number(avd.match(/android-(\d+)/)?.[1]) || null, profile: match.join(",") || "unknown", size, density, screen: `${size}@${density}`, cores, ramMB, booted };
  }));
}

const core: Tool[] = [
  { name: "devices", description: "Use to find the emulator-<port> serial every other tool needs, or to check what is already running. Returns [{serial, avd, api, profile, screen, cores, ramMB, booted}]; empty = call up.", input: {}, run: () => devices() },
  {
    name: "up", long: true, description: "Start of the loop: boot headless emulators (1-3 min). No args = ONE device (s24ultra, newest API <= 36), the right choice for building/checking an app; count > 1 mixes Galaxy profiles and Android versions. How many: 1 to build/check an app; 2-3 to reproduce multi-user bugs (duplicate / lost / overwritten records); one per screen or Android version you must check (or name them with profiles). Each device takes about 1.5 GB of host RAM; a count the available RAM cannot hold fails before booting and says how many fit. An app whose screens are WebViews (Capacitor, Cordova, hybrid) needs ram: 2048: at the default 896 MB Android can kill the page. Returns {devices:[{serial, api, profile, wmSize}]}; pass serial to every other tool.",
    input: { avd: z.string().optional().describe("name of an AVD you made yourself: booted as is (no clone, no reset), its data survives down; count/api/profiles/cores/ram/load/wifi are ignored"), count: z.number().int().min(1).optional(), api: z.number().int().optional().describe("pin the image API, e.g. 31|34|36"), profiles: z.array(z.string()).optional().describe("profile names from profiles/galaxy.json"), cores: z.number().int().optional().describe("guest CPUs, e.g. 1|2|4|6|8 (default 2; <= host CPUs)"), ram: z.number().int().optional().describe("guest RAM MB, 896..8192 (default 896, API 31 768; 2048 for WebView apps, about +1.2 GB host RAM)"), load: z.enum(["off", "low", "mid", "high"]).optional().describe("used-phone load applied after boot (see the load tool)"), gms: z.boolean().optional().describe("false = Google Play services off (own base image, made on first use); not for apps that use maps, location or push from Google"), wifi: z.boolean().optional().describe("true = each device can get its own Wi-Fi address (31 of 33 measured device boots; default: one device at a time; +9.4 % idle RAM)"), allowNoHelper: z.boolean().optional().describe("true = keep the devices when the on-device helper fails (screen/tap/type then use the slower uiautomator/input)"), idleMinutes: z.number().int().min(0).optional().describe("devices stop after this many minutes without use (crewdroid calls, touches or app starts from any tool), and when this MCP server exits (default 15; 0 = never)"), basePort: z.number().int().default(5580) },
    run: async (a) => {
      const d = upDefaults(a), idle = idleMinutes(a.idleMinutes), asked = latest();
      const r: any = a.avd ? await upUserAvd(a.avd, a.basePort) : await up(d.count, a.basePort, d.names, false, { api: d.api, cores: a.cores, ramMB: a.ram, gms: a.gms, load: a.load, wifi: a.wifi, allowNoHelper: a.allowNoHelper });
      await startReaper(r.devices.map((x: { port: number }) => x.port), idle, process.pid);
      const update = updateNotice(await asked);
      return update ? { ...r, update } : r;
    },
  },
  { name: "down", description: "End of the loop: kill every crewdroid (crew-*) emulator. Always call it when finished. Returns {killed: pids, ports}.", input: {}, run: () => down() },
  {
    name: "net", description: "Set one emulator's network state (airplane|nodata|slow|flaky|online), which link is up (wifi|cellular|both|none), switch the active link while traffic flows (handover), or mark Wi-Fi metered. Returns the transport apps see: {default: wifi|cellular|none, connected, metered}.",
    input: {
      serial: z.string().describe("emulator-<port>"), state: z.enum(NET_COMMANDS as unknown as [string, ...string[]]), seed: z.number().int().default(1),
      to: z.enum(["wifi", "cellular"]).optional().describe("handover target (default: the other link)"),
      during: z.number().int().optional().describe("handover: ms with no link between old and new (default 0 = new link up before the old one goes)"),
      metered: z.boolean().optional().describe("state=metered: true = Wi-Fi metered"),
    },
    run: (a) => setNet(a.serial, a.state, a.seed, { to: a.to, during: a.during, metered: a.metered }),
  },
  {
    name: "judge", description: "Judge server data (unique / count / noLostUpdate) and/or a proxy request log (dupSuccess / lostUpdate / lostWrite / idle) against a rules file. ok=false lists violations.",
    input: { rules: z.string().default("judge/sample.rules.json"), source: z.string().optional().describe("server base URL (GETs /export) or JSON file"), log: z.string().optional().describe("proxy JSONL log (proxy tool / run with proxy), e.g. with judge/proxy.rules.json") },
    run: (a) => judge(a.rules, a.source, a.log),
  },
  {
    name: "hammer", description: "Virtual users hit a server API concurrently, then judge the result.",
    input: { url: z.string(), users: z.number().int().default(10), repeat: z.number().int().default(5), jitter: z.number().default(50), retryRate: z.number().default(0.1), seed: z.number().int().default(1), rules: z.string().optional() },
    run: (a) => hammer(a),
  },
  {
    name: "run", long: true, description: "Run a multi-device scenario on any app: up, install, per-device actions (Maestro flow / intent / adb) + network schedule, drain, judge (proxy log by default), down (minutes). Give `file` (scenario JSON, docs/guide-your-app.md) OR, with no file, apk + flows + server (setupFlow, count, repeat, network optional).",
    input: {
      file: z.string().optional().describe("scenario JSON, e.g. scenarios/photo-upload.json; omit to use apk/flows/server"),
      apk: z.string().optional().describe("no-file form: your APK (package read from it)"), flows: z.array(z.string()).optional().describe("no-file form: Maestro flows run in order every iteration"),
      setupFlow: z.string().optional().describe("no-file form: Maestro flow run once per device first"), server: z.string().optional().describe("no-file form: backend as the host sees it, http://host:port"),
      repeat: z.number().int().optional().describe("no-file form: iterations per device (default 5)"), network: z.boolean().optional().describe("no-file form: false = no network faults (default: all four states)"),
      seed: z.number().int().default(1), count: z.number().int().optional().describe("default: the file's devices.count, else 3"), basePort: z.number().int().default(5580), serverPort: z.number().int().default(5599),
    },
    run: async (a) => {
      if (a.file && a.apk) throw new Error("give file or apk (with flows, server), not both");
      return runScenario(a.file ?? await flagScenario(a), a);
    },
  },
];

async function moduleTools(): Promise<Tool[]> {
  const dir = import.meta.dirname;
  const out: Tool[] = [];
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".ts") && f !== "cli.ts" && f !== "mcp.ts")) {
    const m = await import(pathToFileURL(join(dir, f)).href);
    if (Array.isArray(m.mcpTools)) out.push(...m.mcpTools);
  }
  return out;
}

const text = (s: string, isError = false) => ({ content: [{ type: "text" as const, text: s }], isError });

export async function serve() {
  void latest(); // refreshes the answer for the next start; `up` reports it too
  const server = new McpServer({ name: "crewdroid", version: VERSION }, { capabilities: { logging: {} }, instructions: [updateNotice(), GUIDE].filter(Boolean).join("\n") });
  // NOTE: stdout is the JSON-RPC channel. Library progress lines go to stderr and, as logging notifications, to the client.
  const err = console.error.bind(console);
  console.log = console.error = (...a: unknown[]) => {
    err(...a);
    server.sendLoggingMessage({ level: "info", logger: "crewdroid", data: a.map(String).join(" ") }).catch(() => {});
  };
  for (const t of [...core, ...(await moduleTools())]) {
    const input = t.long ? { ...t.input, timeoutSec: z.number().int().min(1).default(900) } : t.input;
    server.registerTool(t.name, { description: t.description, inputSchema: input }, async (a: any) => {
      let timer: NodeJS.Timeout | undefined, done: (() => void) | undefined;
      try {
        trayAction(t.name, a.serial);
        if (t.name !== "down") done = busy();
        const work = t.run(a);
        const r = t.long
          ? await Promise.race([work, new Promise((_, no) => { timer = setTimeout(() => no(new Error(`${t.name} timed out after ${a.timeoutSec}s (emulators may still run; call down)`)), a.timeoutSec * 1000); })])
          : await work;
        const out = t.content ? { content: t.content(r), isError: false } : text(typeof r === "string" ? r : JSON.stringify(r ?? null, null, 2));
        // the action is done: a failed screenshot is reported beside its result, not as a failed action (a retry would tap twice)
        if (a.shot) return { ...out, content: [...out.content, ...(await shot(a.serial, join(tmpdir(), `crewdroid-${a.serial}-after.png`)).then(shotContent, (e): ContentItem[] => [{ type: "text", text: `shot failed: ${e.message}` }]))] };
        return out;
      } catch (e) {
        return text(`error: ${await goneHint(a.serial) ?? (e instanceof Error ? e.message : String(e))}`, true);
      } finally {
        clearTimeout(timer);
        done?.();
      }
    });
  }
  await server.connect(new StdioServerTransport());
}
