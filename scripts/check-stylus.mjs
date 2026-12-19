// T86 verify: node scripts/check-stylus.mjs [--apis 31,34,36] [--base-port 5580]
// One fresh crew device per API (one at a time): probe check=form, `type` the first text into the focused field, then look for a
// stylus / handwriting onboarding window (`dumpsys window` windows + focus, and the `screen` outline). Passes when no such window
// shows and the typed text is in the field. Prints a per-API row for docs/measurements/atd-limits.md. Always downs its emulators.
import { execFile } from "node:child_process";
import { parseArgs } from "node:util";
import { join } from "node:path";
import { adb } from "../src/adb.ts";
import { down, up } from "../src/up.ts";
import { PKG, probeApk, sleep } from "../src/snapshot.ts";

const { values: v } = parseArgs({ options: { apis: { type: "string", default: "31,34,36" }, "base-port": { type: "string", default: "5580" } } });
const cli = join(import.meta.dirname, "..", "src", "cli.ts");
const errs = [];
const claim = (ok, text) => { console.log(`${ok ? "PASS" : "FAIL"} ${text}`); if (!ok) errs.push(text); };
const crew = (cmd, ...args) => new Promise((ok) => execFile(process.execPath, ["--import", "tsx", cli, cmd, "--json", ...args], { windowsHide: true, maxBuffer: 64 << 20 }, (e, out, err) => {
  let json = null;
  try { json = JSON.parse(out || err); } catch { json = null; }
  ok({ code: e ? e.code ?? 1 : 0, json, err: String(err).trim().slice(0, 300) });
}));
const POPUP = /stylus|handwriting|Try out your/i;
const TEXT = "first text 1";

try {
  for (const api of v.apis.split(",").map(Number)) {
    await down();
    const r = await up(1, Number(v["base-port"]), ["s22"], false, { api });
    const s = r.devices[0].serial, tag = `API ${api} ${s}`;
    const sh = (...a) => adb(s, ["shell", ...a], 60000).catch((e) => String(e.message));
    await adb(s, ["install", "-r", probeApk()], 120000);
    const setting = (await sh("settings", "get", "secure", "stylus_handwriting_enabled")).trim();
    let x = await crew("launch", s, PKG, "--restart", "--", "--es", "check", "form");
    claim(x.code === 0 && x.json?.crashed === false, `${tag} launch check=form`);
    x = await crew("type", s, TEXT, "--into", "name");
    claim(x.code === 0, `${tag} type into name ${x.err}`);
    await sleep(3000);
    const win = await sh("dumpsys", "window", "windows");
    const focus = (await sh("dumpsys", "window")).split(/\r?\n/).find((l) => l.includes("mCurrentFocus")) ?? "";
    const scr = await crew("screen", s);
    const popupWin = win.split(/\r?\n/).filter((l) => /Window\{/.test(l) && POPUP.test(l)).map((l) => l.trim());
    const popupScreen = JSON.stringify(scr.json ?? scr.err).match(POPUP)?.[0];
    const typed = JSON.stringify(scr.json ?? "").includes(TEXT);
    console.log(`ROW API ${api}: stylus_handwriting_enabled=${setting}, focus=${focus.trim()}, popup windows=${popupWin.length ? popupWin.join(" | ") : "none"}, popup text on screen=${popupScreen ?? "none"}`);
    claim(popupWin.length === 0 && !popupScreen, `${tag} no stylus/handwriting window or text after the first typed text`);
    claim(typed && focus.includes(PKG), `${tag} typed text in the field, focus on the probe`);
  }
} finally {
  await down().catch((e) => console.log(`down failed: ${e.message}`));
}
if (errs.length) { console.log(`FAIL: ${errs.length} claims failed`); process.exit(1); }
console.log("OK: no stylus popup after the first typed text on the checked APIs");
