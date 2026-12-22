# Wooting (ARM) protocol notes for the hub

What the hub uses, where each fact came from, and what is still unverified.

## Sources

| Evidence | What it established |
|---|---|
| `@openmouse/keyboard-protocol` 1.24.1 driver and `docs/wooting-support.md` | Output framing and report-size ladder, profile flag byte, per-key actuation (0x31/0x15), per-key Rapid Trigger (0x3D/0x1D), RGB core/colors, AKC encoders, profile switching. Per-key actuation, per-key RT and default actuation were exercised on a physical 60HE+ (ARM 2.13.0) |
| Wootility Web `assets/index-BEvmyUcE.js` (read 2026-12-21) | Keymap read/write, key code table, parameter packing. The bundle is string-array obfuscated; its own decoder was run in isolation to read the names |
| Wooting RGB SDK matrix (via OpenMouse `wootingMatrixKeyId`) | 60% key positions, matrix index = `row << 5 \| col` |

## Output frame (ARM)

`d1 da <cmd> <options…> <len u16 LE> <body>`, padded to the smallest output report that fits:
report 1 = 32 bytes, 2 = 62, 3 = 254, 4 = 510, 5 = 1022, 6 = 2046.

Options byte `flags = save | profileIndex << 1 | namespace << 6`. Wootility class `St` body type
"profile" writes only `flags`; type "profileExtended" (`IY`) writes `flags, param1 (u8), additional (u16 LE)`.

## Remap (key mapping layers)

From Wootility `saveKeymapLayer(rows, layer, save, profileId)`:

- write: output command **0x14**, body type profileExtended with `param1 = layer`, `additional = 0`
- layer 0 = main, 1..n = Fn layers (Wootility loops `z3(keyboardType)` layers)
- body: protobuf `profiles.KeyMapping { repeated MatrixBytesRow rows = 1 }`,
  `MatrixBytesRow { bytes values = 1 }`; one byte per matrix column, **255 = no key**
- read: feature command **0x30** with parameter `selector | layer << 16 | param2 << 24`,
  where `selector = namespace << 8 | index` and 0xFFFF means the active profile. The hub always names the profile:
  up to 0.5 it read 0xFFFF but wrote to a fixed profile, so switching profile on the keyboard in between copied one
  profile's layer over another
- an empty layer is written with a zero-length body

Key codes are Wooting's own byte codes (A = 1), not HID usages; see `src/drivers/wooting/keycodes.ts`.
Cross-check: OpenMouse's captured Toggle Key on Menu carried keybind `0x77`, and Wootility's table has Menu = 119.

Not yet captured on hardware: an 0x14 write. The hub only writes a layer after (1) re-encoding the layer it
just read reproduces the device's bytes exactly, and (2) reading the layer back shows the new keys. Since 0.6 the
read-back is repeated for up to about 2.8 s and compares keys, not bytes, so a board that drops an empty tail passes.

## Reads and writes since 0.5 (`src/drivers/wooting/ops.ts`)

Found after the first run on a real 60HE (ARM, firmware 2.14.2), which showed RGB, advanced-key and
"stuck" slider errors. The hub now does its own reads and writes with the driver's encoders, because of
three things in driver 1.24.1 (`test/wooting-driver-quirks.test.ts`, `test/wooting-ops.test.ts`):

1. **Wrong profile on some writes.** Output byte 3 is `save | profileIndex << 1`. The driver's RGB core
   write puts the raw slot there (slot 1 = "save, profile 0") and its per-key actuation write passes no
   profile (always profile 0), while both read back the active profile. On any profile but the first the
   read-back can never match.
2. **Empty advanced-key profile reads as unreadable.** `decodeWootingAkcProfile` returns null when there are
   no items, and `editAkcItem` only accepts a zero-length body as empty. A body holding just the count
   trailer (`18 00`) was reported as "Could not read a complete AKC profile".
3. **One immediate read-back.** OpenMouse's own app notes that some ARM builds acknowledge a write before the
   read reflects it. The hub re-reads for up to about 2.8 s before calling a write failed.

Also: the hub patches only the field it changes (`src/drivers/wooting/proto.ts`), so fields it doesn't know
survive. Reads use Wootility's parameter layout `selector | param1 << 16 | param2 << 24` (decoded from
Wootility Web: `kY` / `$t`, `getAKCProfile` reads 0x34 with `$t(profile, 0, 0)` and continues with
`$t(profile, itemsSoFar)`).

**Tachyon mode** is `KBase` field 5 `tachyonModeEnabled` (bool) in Wootility's `profiles.KeyboardProfile.KBase`
(field 9 is the optional `tachyonMode` enum for special modes). Written with output 0x11, save flag set.

## Advanced keys

Read 0x34 (continued in chunks), write output 0x18 in chunks of 10 with the save flag on the last, then save
0x35 for the profile; same as Wootility's `setAKCProfile` / `saveAKCProfile`. Keybind values are the same
Wooting codes as remap. Mod Tap hold duration and DKS secondary actuation are optional fields; the hub
leaves them unset (firmware default) because their units are not confirmed.

## One job at a time (since 0.6)

Every keyboard read and write goes through one queue (`src/core/job-queue.ts`). Before, a re-read closed the HID
connection while a second change was still being written, and the change was lost without a message.

## Not implemented

Gamepad writes: Wootility keeps a separate gamepad profile system (curves, joystick shape, mapping). OpenMouse
captured only the enable switch, which also triggers a soft reset, and calls it unsafe.

## Live key travel (since 0.7)

Source: Wooting's analog SDK, `wooting-analog-sdk/src/device.rs`. Read only; nothing is sent. `src/live/analog.ts`.

- Usage page 0xFF53 (protocol 2, preferred): 4-byte entries `[position, key, flags, depth]`. Position is `row << 5 | col`; flags bit 0 = actuated, bits 2-5 = key namespace, bits 6-7 = low depth bits. Depth = `depth << 2 | low`, 0-1023 for 0-4 mm.
- Usage page 0xFF54 (protocol 1): 3-byte entries `[code u16 big endian, depth 0-255]`, named by USB key usage.

## Added in 0.7

- Depths are 14 bits: 4.0 mm is stored as 16383 steps. Up to 0.6 the hub wrote 16384, which spills into the flag bits.
- KBase field 6 = tick rate (0 none, 1 = 60 Hz, 2 = 30 Hz).
- Rapid Trigger: primary sensitivity = press, secondary = release (labels in Wootility 5.4.2).
- Mod Tap hold time is stored in 10 ms steps. DKS secondary actuation uses the depth encoding above.
- Color grid = matrix row and column, 6 x 21 RGB565, in two pages (read 0x23/0x24, write 0x0E/0x0F).
- Keyboard-wide settings: read 0x33, write 0x17. Profile name: read 0x37, write 0x1A, up to 30 bytes.
