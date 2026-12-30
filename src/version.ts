import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
export const VERSION: string = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version;
const cache = () => join(tmpdir(), "crewdroid-latest.json");
const DAY = 24 * 3600_000;
// Only plain x.y.z gets through: the text is shown to an AI agent.
const parse = (v: unknown) => (typeof v === "string" ? /^(\d{1,6})\.(\d{1,6})\.(\d{1,6})$/.exec(v)?.slice(1).map(Number) : undefined);

export function newer(a: unknown, b: string): boolean {
  const [x, y] = [parse(a), parse(b)];
  if (!x || !y) return false;
  const i = x.findIndex((n, k) => n !== y[k]);
  return i >= 0 && x[i] > y[i];
}

const cached = (): { at: number; latest: string } | undefined => {
  try { const c = JSON.parse(readFileSync(cache(), "utf8")); return parse(c.latest) ? c : undefined; } catch { return undefined; }
};

// Latest version on npm: a plain GET of public data, at most once a day (`force` = now), 3 s at most, silent when offline.
// CREWDROID_NO_UPDATE_CHECK=1 = never ask.
export async function latest(force = false): Promise<string | undefined> {
  if (process.env.CREWDROID_NO_UPDATE_CHECK || (process.env.CI && !force)) return undefined;
  const c = cached();
  if (!force && c && Math.abs(Date.now() - c.at) < DAY) return c.latest;
  try {
    const v = ((await (await fetch("https://registry.npmjs.org/crewdroid/latest", { signal: AbortSignal.timeout(3000) })).json()) as { version?: string }).version;
    if (!parse(v)) return c?.latest;
    writeFileSync(cache(), JSON.stringify({ at: Date.now(), latest: v }));
    return v;
  } catch { return c?.latest; }
}

// One line for the agent when npm has a newer version, from the last answer (no network).
export function updateNotice(v = process.env.CREWDROID_NO_UPDATE_CHECK ? undefined : cached()?.latest): string | undefined {
  if (!newer(v, VERSION)) return undefined;
  const how = existsSync(join(root, ".git")) ? `git -C "${root}" pull && npm ci` : "npm install -g crewdroid@latest (npx: npx -y crewdroid@latest)";
  return `UPDATE crewdroid ${v} is out, this is ${VERSION}. Tell the user, or update between runs (after down): ${how}`;
}
