import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sdkRoot, studioSdk } from "../src/sdk.ts";

test("studioSdk: Android Studio's default folder per OS", () => {
  assert.equal(studioSdk("win32", "h", "local"), join("local", "Android", "Sdk"));
  assert.equal(studioSdk("darwin", "h"), join("h", "Library", "Android", "sdk"));
  assert.equal(studioSdk("linux", "h"), join("h", "Android", "Sdk"));
});

test("sdkRoot: with no env var the Studio SDK is found; an env var wins", () => {
  const home = mkdtempSync(join(tmpdir(), "crew-sdk-")), keep = { ...process.env };
  try {
    delete process.env.ANDROID_SDK_ROOT; delete process.env.ANDROID_HOME;
    process.env.USERPROFILE = process.env.HOME = home;
    process.env.LOCALAPPDATA = join(home, "AppData", "Local");
    assert.throws(sdkRoot, /SDK not found/);
    mkdirSync(studioSdk(), { recursive: true });
    assert.equal(sdkRoot(), studioSdk());
    process.env.ANDROID_HOME = home;
    assert.equal(sdkRoot(), home);
  } finally { process.env = keep; rmSync(home, { recursive: true, force: true }); }
});
