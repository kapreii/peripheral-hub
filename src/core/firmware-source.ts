import { compareVersions, parseFirmwareVersion } from "./firmware.ts";

export interface LatestFirmware {
  firmware: string | null;
  wootility: string | null;
  url: string | null;
  error?: string;
}

export const CHANGELOG_BASE = "https://wooting.io/wootility/changelogs/";
/** Any changelog page lists the newest releases; this one was confirmed live on 2026-12-20. */
export const START_PAGE = "5.4.0-beta.2";

function plainText(html: string): string {
  return html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
}

/** Stable Wootility versions a changelog page lists, newest first. */
export function parseListedVersions(html: string): string[] {
  const found = new Set<string>();
  for (const m of plainText(html).matchAll(/\bv(\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?) -/g)) {
    if (!m[1].includes("-")) found.add(m[1]);
  }
  return [...found].sort((a, b) => compareVersions(b, a));
}

/**
 * Newest stable firmware named in Wooting's public Wootility release notes.
 * Stable releases often ship without firmware, so walk back from the newest
 * stable release until one names a firmware version, within a page budget.
 */
export async function latestWootingFirmware(
  fetchText: (url: string) => Promise<string>,
  opts: { maxPages?: number } = {},
): Promise<LatestFirmware> {
  const maxPages = opts.maxPages ?? 8;
  let start: string;
  try {
    start = await fetchText(CHANGELOG_BASE + START_PAGE);
  } catch (e) {
    return { firmware: null, wootility: null, url: null, error: (e as Error).message };
  }
  for (const version of parseListedVersions(start).slice(0, maxPages - 1)) {
    const url = CHANGELOG_BASE + version;
    let page: string;
    try {
      page = await fetchText(url);
    } catch {
      continue;
    }
    const firmware = parseFirmwareVersion(page);
    if (firmware) return { firmware, wootility: version, url };
  }
  return { firmware: null, wootility: null, url: null, error: "No firmware version found in recent release notes." };
}
