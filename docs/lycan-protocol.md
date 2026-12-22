# G-Wolves Lycan 8K (3955) settings protocol

How the hub talks to the Lycan, and where each fact came from.

## Sources

| Evidence | What it established |
|---|---|
| mouse.xyz `Config/env-models.json` (read 2026-12-21) | Lycan MID 06 = `JM_047_3955`: wired PID 0x4719, wireless 0x3854, DPI max 40000, LOD 0.7/0.9/1.2/1.4/1.6, 7 DPI stages, 5 buttons, SPDT, long distance, sensor angle and sensor position enabled |
| mouse.xyz `static/js/index-B050P_FS.js`, class `Die` | Report-8 packet format, address map, every setter used below |
| mouse.xyz `static/js/index-C1zQZ0Bt.js` (device page) | UI-to-raw conversions: polling table, LOD index, sensor-position mapping, sleep, slider range -100..101, Left-Click lock |
| Running class `Die` against a recording fake device | The golden packets in `test/fixtures/lycan-golden.ts` |
| G-Wolves' firmware files (`LYCAN_8K-3955-V5.21.bin`, `ReceiverV5.02.bin`) | Hardware ids `33e4:4719` (mouse) and `33e4:3854` (receiver). The firmware payload is encrypted and gave no protocol detail |
| OpenMouse `@openmouse/protocol` 0.89.0 | Same packet format, checksum, polling table and model handshake, verified on real G-Wolves XVI:0 hardware |

## Packet

16-byte output report, report id 8: `[cmd, 0, addrHi, addrLo, len, data…, checksum]`.
The checksum makes report id plus all 16 bytes sum to 0x55.

| cmd | Meaning |
|---|---|
| 0x07 | write `len` bytes at address |
| 0x08 | read `len` bytes; reply data starts at byte 5 |
| 0x16 / 0x17 | set / get long distance mode (`len` 10, data[0] = 0/1) |
| 0x01 | receiver handshake; reply byte 10 = model id (0 means 2) |

Single values are written as `[v, 0x55 - v]`.

## On its cable

A plugged-in mouse is a USB device of its own (`33e4:4719`) next to the receiver (`33e4:3854`), which stays. Seen on a real Lycan (2026-12-22): with both present, one of them does not answer any more. The receiver answers the handshake by itself, so that says nothing about whether its mouse can be reached. The hub therefore reads the polling rate (cmd 0x08, address 0) from the cable first and then from the receiver, waits 0.7 s twice for each, and uses the first that replies.

## Addresses and encodings

| Setting | Address | Encoding |
|---|---|---|
| Polling rate | 0 | 125→8, 250→4, 500→2, 1000→1, 2000→16, 4000→32, 8000→64 |
| DPI stage count / active stage | 2 / 4 | count; 0-based index |
| SPDT | 8 | bit0 left, bit1 right |
| Lift-off | 10 | 1-based level index |
| Button bindings | 96 + 4·slot | `[type, param>>8, param&255, check]`; slots left, right, wheel, back, forward. Type 1 mouse key (0x100 left, 0x200 right, 0x400 wheel, 0x800 back, 0x1000 forward), type 2 DPI (0x100 cycle, 0x200 up, 0x300 down), type 0 disabled |
| Sleep | 173 | seconds ÷ 10 (30-600 s) |
| Sensor angle | 191 then 189 | enable = 1, then signed degree (two's complement) |
| DPI (3955 sensor) | 6912 + 6·stage | X−1 and Y−1 as 16-bit little-endian, bits 16-17 in byte 4, then check byte |
| Sensor center position | 6984 then 6986 | enable = 1, then `v ≤ 0 ? −v : 100 + v` |
| Debounce press / release | 169 / 229 | ms, 0-30 / 0-40. mouse.xyz's Click Debounce levels are the pairs 3/10, 5/10, 10/15, 10/20, 15/25, 15/40; its DIY switch sets them freely |
| Wheel debounce | 227 | ms, 0-245. |
| Motion Sync / angle snapping / competitive | 171 / 175 / 225 | 0 or 1 |

More button types since 0.7: 4 rapid fire (interval ms, count), 5 keyboard or media key (its data at 256 + 32·slot), 7 polling-rate cycle, 11 wheel (0x100 up, 0x200 down).

## Not implemented

Lighting, macros, DPI lock (mouse.xyz itself writes an empty parameter for it), ripple control (not on this mouse's page), firmware updates, factory reset.
