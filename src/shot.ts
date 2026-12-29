import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";
import { assertSerial } from "./adb.ts";
import type { ContentItem, Tool } from "./mcp.ts";
import { relaunchBlackApis } from "./profiles.ts";
import { capture, isBlackPng, unblack } from "./screen.ts";

// PNG signature + IHDR width/height (big-endian at 16/20)
export function pngSize(b: Buffer): { width: number; height: number } {
  if (b.length < 24 || b.readUInt32BE(0) !== 0x89504e47 || b.toString("latin1", 12, 16) !== "IHDR") throw new Error(`not a PNG (${b.length} bytes: ${b.subarray(0, 60).toString("latin1").trim()})`);
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

const p2 = (n: number) => String(n).padStart(2, "0");
export const stamp = (d = new Date()) => `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;

export async function shot(serial: string, file?: string) {
  assertSerial(serial);
  let { png, api, via } = await capture(serial);
  const size = pngSize(png);
  // ADR 0005: API 31 black-after-relaunch is recovered, not handed out (api unknown = screencap path: unblack looks it up)
  let blackRelaunch: Awaited<ReturnType<typeof unblack>> = { black: false, recovered: false, tries: 0 };
  if ((api === undefined || relaunchBlackApis().includes(api)) && isBlackPng(png)) {
    blackRelaunch = await unblack(serial);
    if (blackRelaunch.black) ({ png, via } = await capture(serial));
  }
  const path = resolve(file ?? `crewdroid-${serial}-${stamp()}-${String(Date.now() % 1000).padStart(3, "0")}.png`);
  writeFileSync(path, png);
  return { serial, path, ...size, bytes: png.length, via, blackRelaunch };
}

export const shotContent = (r: Awaited<ReturnType<typeof shot>>): ContentItem[] => [
  { type: "image", mimeType: "image/png", data: readFileSync(r.path).toString("base64") },
  { type: "text", text: `${r.path} ${r.width}x${r.height}${r.blackRelaunch.black ? ` blackRelaunch=${r.blackRelaunch.recovered ? "recovered" : "NOT recovered"}` : ""}` },
];

export const mcpTools: Tool[] = [{
  name: "shot", description: "Use to SEE the screen (pixels: layout, colours, clipping), taken once it stopped moving; right after an action, shot:true on tap/type/swipe/key/launch saves this call. Returns an image item (PNG, also saved to file or ./crewdroid-<serial>-<time>.png) and a text line with path and size. To find a button or text to tap, use screen instead. On API 31 a fully black screen after an app relaunch (emulator bug, ADR 0005) is recovered first.",
  input: { serial: z.string().describe("emulator-<port>"), file: z.string().optional().describe("host path for the PNG") },
  run: (a) => shot(a.serial, a.file),
  content: shotContent,
}];
