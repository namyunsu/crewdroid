// Capture verify: node scripts/check-shot.mjs [--api 34]   (~1 min)
// Boots 1 device and checks: a shot right after a launch is the finished screen (pixel for pixel, 20 launches), the median shot
// time, `tap` with shot:true over MCP returns the outline and an image, and a shot while another tool holds UiAutomation still
// works (screencap path), with the helper back afterwards. Always downs its emulator.
import { execFile, spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs, promisify } from "node:util";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { adb } from "../src/adb.ts";
import { adbPath } from "../src/sdk.ts";
import { shot } from "../src/shot.ts";
import { PKG, sleep } from "../src/snapshot.ts";
import { down, up } from "../src/up.ts";

const { values: v } = parseArgs({ options: { api: { type: "string" } } });
const errs = [], tmp = mkdtempSync(join(tmpdir(), "crew-shot-"));
const claim = (ok, text) => { console.log(`${ok ? "PASS" : "FAIL"} ${text}`); if (!ok) errs.push(text); };
const median = (a) => Math.round(a.toSorted((x, y) => x - y)[a.length >> 1]);
let client;
try {
  await down();
  const s = (await up(1, 5580, ["s24ultra"], false, { api: v.api ? Number(v.api) : "latest" })).devices[0].serial;
  const sh = (c) => adb(s, ["shell", c]), open = () => sh(`am start -W -n ${PKG}/.ProbeActivity`);
  const take = async (name) => { const t = performance.now(), r = await shot(s, join(tmp, `${name}.png`)); return { via: r.via, ms: performance.now() - t, png: readFileSync(r.path) }; };

  await open();
  await sleep(3000);
  const want = await take("final"), still = [], plain = [], after = [];
  let same = 0, stuck = 0;
  // side by side with plain screencap: the first minute after a boot is slower for both
  for (let i = 0; i < 10; i++) {
    still.push((await take("still")).ms);
    const t = performance.now();
    await promisify(execFile)(adbPath(), ["-s", s, "exec-out", "screencap", "-p"], { encoding: "buffer", maxBuffer: 2 ** 28, windowsHide: true });
    plain.push(performance.now() - t);
  }
  for (let i = 0; i < 20; i++) {
    await sh("input keyevent HOME");
    await sleep(700);
    await open();
    const r = await take("after");
    after.push(r.ms);
    if (r.png.equals(want.png)) same++;
    else {
      // still that picture 1.5 s later = the emulator's own screen stayed half drawn (capture.md), so the shot was right about it
      await sleep(1500);
      if ((await take("later")).png.equals(r.png)) stuck++;
    }
  }
  claim(want.via === "helper" && median(still) < median(plain) * 1.2, `shot of a still screen via ${want.via}: median ${median(still)} ms, one unsettled adb screencap ${median(plain)} ms`);
  claim(same + stuck === 20 && stuck <= 2, `shot right after am start -W is the finished screen ${same}/20 (${stuck} where the emulator screen itself stayed half drawn), median ${median(after)} ms`);

  client = new Client({ name: "check-shot", version: "0.0.1" });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: ["--import", "tsx", join(import.meta.dirname, "..", "src", "cli.ts"), "mcp"], env: process.env }));
  const r = await client.callTool({ name: "tap", arguments: { serial: s, x: 5, y: 5, shot: true } });
  claim(!r.isError && r.content[0].text.includes(PKG) && r.content.some((c) => c.type === "image"), `MCP tap shot:true -> ${r.content.map((c) => c.type).join(" + ")}`);

  const hold = spawn(adbPath(), ["-s", s, "shell", "uiautomator", "events"], { stdio: "ignore", windowsHide: true });
  await sleep(2500);
  const held = await take("held");
  claim(held.via === "fallback" && held.png.length > 1000, `UiAutomation held by another tool: shot via ${held.via} in ${Math.round(held.ms)} ms`);
  hold.kill();
  await sh("pkill -f [u]iautomator; true");
  await sleep(1500);
  const back = [await take("back"), await take("back")].at(-1);
  claim(back.via === "helper", `released: shot via ${back.via} in ${Math.round(back.ms)} ms`);
} catch (e) { claim(false, e.stack); } finally {
  await client?.close().catch(() => {});
  await down();
  rmSync(tmp, { recursive: true, force: true });
}
console.log(errs.length ? `FAILED: ${errs.length}` : "OK: capture");
process.exit(errs.length ? 1 : 0);
