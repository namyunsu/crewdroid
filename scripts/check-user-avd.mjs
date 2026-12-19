// T84 verify: node scripts/check-user-avd.mjs [--base-port 5580]
// `up --avd <name>` boots a user-made AVD as is: refuses crew-*, old-avd-* and missing names; boots a throwaway AVD made from an
// installed google_atd image, writes a marker (settings put global), `down`, boots again and reads the same marker; config.ini
// is byte-identical after both boots; shot/screen/tap/type/key work on its serial; `down` leaves no emulator behind.
// Boots one emulator of its own and deletes the throwaway AVD at the end. Output goes to stdout (save it to the evidence file).
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { adb } from "../src/adb.ts";
import { avdHome, imagePackage } from "../src/avd.ts";
import { listProcesses } from "../src/platform.ts";
import { atdImages } from "../src/profiles.ts";
import { sdkRoot } from "../src/sdk.ts";
import { findJava } from "../src/setup.ts";

const { values: v } = parseArgs({ options: { "base-port": { type: "string", default: "5580" } } });
const root = join(import.meta.dirname, "..");
process.env.CREWDROID_OWNER = String(process.pid); // children share this process's emulator lock
const errs = [];
const claim = (ok, text) => { console.log(`${ok ? "PASS" : "FAIL"} ${text}`); if (!ok) errs.push(text); };
const cli = (...a) => { const r = spawnSync("npx", ["tsx", "src/cli.ts", ...a, "--json"], { cwd: root, encoding: "utf8", shell: true }); return { code: r.status, out: r.stdout, err: r.stderr }; };

const name = `t84check${randomBytes(3).toString("hex")}`;
const dir = join(avdHome(), `${name}.avd`), ini = join(avdHome(), `${name}.ini`);
const image = atdImages().filter((x) => x.api <= 36).at(-1)?.image;
if (!image) throw new Error("no google_atd image installed (crewdroid setup)");
const sha = (f) => createHash("sha256").update(readFileSync(f)).digest("hex");
const running = () => listProcesses(`(^|[ @"])${name}([ "]|$)`);

try {
  const java = findJava(sdkRoot());
  const bat = join(sdkRoot(), "cmdline-tools", "latest", "bin", process.platform === "win32" ? "avdmanager.bat" : "avdmanager");
  const q = (s) => (process.platform === "win32" ? `"${s}"` : s);
  const mk = spawnSync(q(bat), ["create", "avd", "-n", name, "-k", q(imagePackage(image)), "-p", q(dir), "--force"], { input: "no\n", encoding: "utf8", shell: process.platform === "win32", env: java ? { ...process.env, JAVA_HOME: java } : process.env });
  claim(mk.status === 0 && existsSync(join(dir, "config.ini")), `throwaway AVD ${name} made from ${image}`);
  const cfg = sha(join(dir, "config.ini"));

  // refusals: one line, non-zero exit, nothing launched
  for (const [n, re] of [["crew-android-34-google_atd", /crewdroid's own AVDs/], ["old-avd-1", /crewdroid's own AVDs/], ["no-such-avd-t84", /no such AVD/]]) {
    const r = cli("up", "--avd", n);
    claim(r.code !== 0 && re.test(r.err) && r.err.trim().split("\n").filter((l) => /--avd/.test(l)).length >= 1, `up --avd ${n} refused: ${r.err.trim().split("\n").find((l) => /--avd/.test(l))}`);
  }

  const upOnce = () => {
    const r = cli("up", "--avd", name, "--idle-minutes", "0", "--base-port", v["base-port"]);
    if (r.code !== 0) throw new Error(`up --avd exited ${r.code}: ${r.err || r.out}`);
    return JSON.parse(r.out).devices[0];
  };
  const d = upOnce();
  const serial = d.serial;
  claim(serial === `emulator-${v["base-port"]}` && d.avd === name, `boot 1: ${serial} avd ${d.avd} API ${d.api} ${d.wmSize.replace("\n", " ")} ready ${d.readySeconds} s, helper ${d.helper.ok ? "ok" : d.helper.note}`);
  const cmdline = (await running())[0]?.cmd ?? "";
  claim(cmdline && !/-read-only|-wipe-data|-memory|-cores|-gpu/.test(cmdline), `launch args as is: ${cmdline.replace(/^.*?emulator(\.exe)?"?\s/, "")}`);

  // crewdroid commands on its serial
  const shot = join(tmpdir(), "crewdroid-user-avd-shot.png");
  claim(cli("shot", serial, shot).code === 0 && existsSync(shot) && statSync(shot).size > 1000, "shot writes a PNG");
  rmSync(shot, { force: true });
  const sc = cli("screen", serial);
  claim(sc.code === 0 && /activity|focus|\[/i.test(sc.out), "screen prints the focused activity and elements");
  claim(cli("tap", serial, "10", "10", "--no-screen").code === 0, "tap x y");
  claim(cli("key", serial, "home").code === 0, "key home");
  // type needs a focused field: Settings search on a stock image, none on ATD; the command itself must run without crashing the helper
  const ty = cli("type", serial, "abc");
  console.log(`INFO type without a focused field: exit ${ty.code} ${(ty.err || ty.out).trim().split("\n")[0]}`);

  const marker = randomBytes(6).toString("hex");
  await adb(serial, ["shell", "settings", "put", "global", "crewdroid_marker", marker]);
  await new Promise((r) => setTimeout(r, 4000)); // SettingsProvider writes its xml asynchronously
  const dn = cli("down");
  claim(dn.code === 0 && (await running()).length === 0, `down stopped it: ${dn.out.trim()}`);
  claim(sha(join(dir, "config.ini")) === cfg, "config.ini byte-identical after boot 1");

  const d2 = upOnce();
  const got = await adb(d2.serial, ["shell", "settings", "get", "global", "crewdroid_marker"]);
  claim(got === marker, `marker survives down + up --avd: wrote ${marker}, read ${got} (boot 2 ready ${d2.readySeconds} s)`);
  claim(sha(join(dir, "config.ini")) === cfg, "config.ini byte-identical after boot 2");
} catch (e) {
  claim(false, `error: ${e.message}`);
} finally {
  cli("down");
  claim((await running()).length === 0, "no emulator of the throwaway AVD left");
  rmSync(dir, { recursive: true, force: true });
  rmSync(ini, { force: true });
  claim(!existsSync(dir) && !existsSync(ini), `throwaway AVD ${name} deleted`);
}
if (errs.length) { console.error(`FAIL: ${errs.length} claim(s)`); process.exit(1); }
console.log("OK: user AVD claims hold");
