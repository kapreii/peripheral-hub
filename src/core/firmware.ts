export type FirmwareState = "update-available" | "up-to-date" | "ahead" | "unknown";

const VERSION = String.raw`v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z]+(?:\.[0-9A-Za-z]+)*)?)`;

function parts(version: string): { core: number[]; pre: (string | number)[] } {
  const [core, pre] = version.replace(/^v/, "").split("-", 2);
  return {
    core: core.split(".").map(Number),
    pre: pre ? pre.split(".").map((p) => (/^\d+$/.test(p) ? Number(p) : p)) : [],
  };
}

/** Semver-style ordering: negative when a is older than b, 0 when equal. */
export function compareVersions(a: string, b: string): number {
  const x = parts(a);
  const y = parts(b);
  for (let i = 0; i < 3; i++) {
    const d = (x.core[i] ?? 0) - (y.core[i] ?? 0);
    if (d !== 0) return d;
  }
  // A release outranks any of its prereleases.
  if (x.pre.length === 0 || y.pre.length === 0) return y.pre.length - x.pre.length;
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const p = x.pre[i];
    const q = y.pre[i];
    if (p === undefined) return -1;
    if (q === undefined) return 1;
    if (p === q) continue;
    if (typeof p === "number" && typeof q === "number") return p - q;
    return String(p) < String(q) ? -1 : 1;
  }
  return 0;
}

function plainText(html: string): string {
  return html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
}

/** The firmware version a Wootility release note announces, or null. */
export function parseFirmwareVersion(text: string): string | null {
  return plainText(text).match(new RegExp(`Firmware ${VERSION}`))?.[1] ?? null;
}

export function firmwareStatus(installed: string | null, latest: string | null): FirmwareState {
  if (!installed || !latest) return "unknown";
  const d = compareVersions(installed, latest);
  if (d < 0) return "update-available";
  return d === 0 ? "up-to-date" : "ahead";
}
