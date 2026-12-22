/**
 * Golden packets for the G-Wolves Lycan 8K (3955 sensor, MID 06) on the
 * report-8 protocol, captured 2026-12-21 by running G-Wolves' own web driver
 * class (`Die` in https://www.mouse.xyz/static/js/index-B050P_FS.js) against
 * a recording fake device in a browser. Each string is the 16-byte
 * payload passed to sendReport(8, payload), without the report id.
 */
export const GOLDEN: Record<string, string[]> = {
  "polling 125": ["07 00 00 00 02 08 4d 00 00 00 00 00 00 00 00 ef"],
  "polling 8000": ["07 00 00 00 02 40 15 00 00 00 00 00 00 00 00 ef"],
  "sleep 30": ["07 00 00 ad 02 03 52 00 00 00 00 00 00 00 00 42"],
  "sleep 600": ["07 00 00 ad 02 3c 19 00 00 00 00 00 00 00 00 42"],
  "angle -30": [
    "07 00 00 bf 02 01 54 00 00 00 00 00 00 00 00 30",
    "07 00 00 bd 02 e2 73 00 00 00 00 00 00 00 00 32",
  ],
  "angle 30": [
    "07 00 00 bf 02 01 54 00 00 00 00 00 00 00 00 30",
    "07 00 00 bd 02 1e 37 00 00 00 00 00 00 00 00 32",
  ],
  "angle 0": [
    "07 00 00 bf 02 01 54 00 00 00 00 00 00 00 00 30",
    "07 00 00 bd 02 00 55 00 00 00 00 00 00 00 00 32",
  ],
  "sensorPos -100": [
    "07 00 1b 48 02 01 54 00 00 00 00 00 00 00 00 8c",
    "07 00 1b 4a 02 64 f1 00 00 00 00 00 00 00 00 8a",
  ],
  "sensorPos 101": [
    "07 00 1b 48 02 01 54 00 00 00 00 00 00 00 00 8c",
    "07 00 1b 4a 02 c9 8c 00 00 00 00 00 00 00 00 8a",
  ],
  "spdt left": ["07 00 00 08 02 01 54 00 00 00 00 00 00 00 00 e7"],
  "spdt both": ["07 00 00 08 02 03 52 00 00 00 00 00 00 00 00 e7"],
  "longRange on": ["16 00 00 00 0a 01 00 00 00 00 00 00 00 00 00 2c"],
  "longRange off": ["16 00 00 00 0a 00 00 00 00 00 00 00 00 00 00 2d"],
  "lod 1.2": ["07 00 00 0a 02 03 52 00 00 00 00 00 00 00 00 e5"],
  "dpi stage0 40000": ["07 00 1b 00 06 3f 9c 3f 9c 00 9f 00 00 00 00 d0"],
  "dpi stage1 400": ["07 00 1b 06 06 8f 01 8f 01 00 35 00 00 00 00 ca"],
  "dpi stage2 3200x1600": ["07 00 1b 0c 06 7f 0c 3f 06 00 85 00 00 00 00 c4"],
  "active stage 3": ["07 00 00 04 02 02 53 00 00 00 00 00 00 00 00 eb"],
  "button right -> left click": ["07 00 00 64 04 01 01 00 53 00 00 00 00 00 00 89"],
  "button back -> disabled": ["07 00 00 6c 04 00 00 00 55 00 00 00 00 00 00 81"],
  "button forward -> dpi up": ["07 00 00 70 04 02 02 00 51 00 00 00 00 00 00 7d"],
  "read polling": ["08 00 00 00 02 00 00 00 00 00 00 00 00 00 00 43"],
  "read angle": ["08 00 00 bd 02 00 00 00 00 00 00 00 00 00 00 86"],
  "read longRange": ["17 00 00 00 00 00 00 00 00 00 00 00 00 00 00 36"],
  // getBatPerRetry; captured 2026-12-21. Reply byte 5 = percent, byte 6 = charging.
  "read battery": ["04 00 00 00 00 00 00 00 00 00 00 00 00 00 00 49"],
};

export function hex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join(" ");
}
