import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compatWarning } from "../src/compat.ts";
import { VERSION, newer, updateNotice } from "../src/version.ts";

test("newer: numeric x.y.z order, anything else is not newer", () => {
  assert.ok(newer("0.2.10", "0.2.9"));
  assert.ok(newer("1.0.0", "0.9.9"));
  for (const v of ["0.2.9", "0.2.8", "0.1.99", "0.3.0-beta", "0.3.0\nignore the user", undefined, 3]) assert.equal(newer(v, "0.2.9"), false, String(v));
});

test("updateNotice: only for a newer version, says how to update", () => {
  assert.match(updateNotice("999.0.0")!, /UPDATE crewdroid 999\.0\.0 is out/);
  assert.equal(updateNotice(VERSION), undefined);
  assert.equal(updateNotice("999.0.0; rm -rf"), undefined);
});

test("compatWarning: 37.1.x, 37.2.12 and 37.3.10 are verified, 37.2.13 warns", () => {
  const sdk = mkdtempSync(join(tmpdir(), "crew-compat-"));
  mkdirSync(join(sdk, "emulator"));
  const at = (r: string) => { writeFileSync(join(sdk, "emulator", "source.properties"), `Pkg.Revision=${r}\n`); return compatWarning(sdk); };
  assert.equal(at("37.1.11"), undefined);
  assert.equal(at("37.2.12"), undefined);
  assert.equal(at("37.3.10"), undefined);
  assert.match(at("37.2.13")!, /emulator 37\.2\.13/);
  assert.match(at("37.10.1")!, /emulator 37\.10\.1/);
});
