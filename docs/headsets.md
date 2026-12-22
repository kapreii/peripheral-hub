# HyperX Cloud Alpha Wireless settings protocol

How the hub talks to the headset's dongle, and where each fact came from. Written from what two open projects document; no code was copied.

| Evidence | What it established |
|---|---|
| [HeadsetControl](https://github.com/Sapd/HeadsetControl) (GPL-3.0), `hyperx_cloud_alpha_wireless.hpp` | USB id `03f0:098d`, report 0x21 with 0xBB in front, battery, charging, sidetone, auto power-off, spoken messages; sidetone level up to 128 |
| [HyperXCloudIIWireless](https://github.com/LennardKittner/HyperXCloudIIWireless) (MIT), `cloud_alpha_wireless.rs` | The same commands independently, the ones that read each setting back, mute, and what the headset reports by itself; the ids `1743` and `1765` |

Output report 0x21: `[0xBB, command, value, 0…]`. The answer comes as input report 0x21 with the same command and the value in its third byte.

| Setting | Read | Write | Reported by itself | Value |
|---|---|---|---|---|
| Link to the headset | 0x03 | | 36 | 2 = connected, anything else = off or out of reach |
| Battery | 0x0B | | 37 | percent |
| Charging | 0x0C | | 38 | 1 = yes |
| Microphone muted | 0x0A | 0x15 | 35 | 0 / 1 |
| Sidetone | 0x05 | 0x10 | 34 | 0 / 1 |
| Sidetone level | 0x06 | 0x11 | | 1 to 128 |
| Turns itself off after | 0x07 | 0x12 | | minutes, 0 = never |
| Spoken messages | 0x09 | 0x13 | | 0 / 1 |
| Microphone attached | 0x08 | | | 0 / 1 |

After each change the hub reads the setting again and says so when the headset kept its old one.
