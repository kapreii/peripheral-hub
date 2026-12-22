import { latestWootingFirmware, type LatestFirmware } from "./firmware-source.ts";

/** Latest Wooting firmware, cached for an hour; failures are not cached. */
export function createFirmwareService(
  fetchText: (url: string) => Promise<string>,
  opts: { cacheMs?: number; now?: () => number } = {},
) {
  const cacheMs = opts.cacheMs ?? 60 * 60 * 1000;
  const now = opts.now ?? Date.now;
  let cached: { at: number; value: LatestFirmware } | null = null;
  return {
    async latest(): Promise<LatestFirmware> {
      if (cached && now() - cached.at <= cacheMs) return cached.value;
      const value = await latestWootingFirmware(fetchText);
      cached = value.firmware ? { at: now(), value } : null;
      return value;
    },
  };
}
