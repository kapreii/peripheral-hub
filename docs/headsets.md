# HyperX Cloud Alpha Wireless settings protocol

How the hub talks to the headset's dongle, and where each fact came from. Written from what two open projects document; no code was copied.

| Evidence | What it established |
|---|---|
| [HeadsetControl](https://github.com/Sapd/HeadsetControl) (GPL-3.0), `hyperx_cloud_alpha_wireless.hpp` | USB id `03f0:098d`, report 0x21 with 0xBB in front, battery, charging, sidetone, auto power-off, spoken messages. It sends changes without waiting for an answer |
| [HyperHeadset](https://github.com/LennardKittner/HyperHeadset) (MIT), `cloud_alpha_wireless.rs` | The same commands independently, the ones that read each setting back, mute, and what the headset reports by itself; the ids `1743` and `1765` |
| [HyperHeadset issue 26](https://github.com/LennardKittner/HyperHeadset/issues/26), traffic of a real one | Answers can come one question late. A change can "take a long time to register". The sidetone level reads 0 below 128 and 255 above |
| [HyperXAlphaAccesible](https://github.com/hxebolax/HyperXAlphaAccesible), tried on a real one | A change may never be confirmed. Answers may come under the number of the headset's own report |
| [Ungenuity](https://github.com/omarafifi-1/Ungenuity) (GPL-3.0), tried on a real one | Sends sidetone without expecting an answer |
| An owner of this hub, December 2026 | Reading worked, switching sidetone on was not confirmed within 1.2 seconds |

Output report 0x21: `[0xBB, command, value, 0…]`. A question is answered as input report 0x21 with the value in its third byte, under the same number or the one in "Reported by itself".

| Setting | Read | Write | Reported by itself | Value |
|---|---|---|---|---|
| Link to the headset | 0x03 | | 36 | 2 = connected, anything else = off or out of reach |
| Battery | 0x0B | | 37 | percent |
| Charging | 0x0C | | 38 | 1 = yes |
| Microphone muted | 0x0A | 0x15 | 35 | 0 / 1 |
| Sidetone | 0x05 | 0x10 | 34 | 0 / 1 |
| Sidetone level | 0x06 | 0x11 | | **unknown, so the hub leaves it alone** |
| Turns itself off after | 0x07 | 0x12 | | minutes, 0 = never |
| Spoken messages | 0x09 | 0x13 | | 0 / 1 |
| Microphone attached | 0x08 | | | 0 / 1 |

After each change the hub asks for the setting until it shows, for up to 8 seconds, and says so when the headset kept its old one. A missing confirmation means nothing.

**Why the sidetone level is left out.** HeadsetControl sends 0 to 128. But what a real one answers (0 below 128, 255 above, once `FF FC`) looks like a signed number with its first byte in front, so decibels, as on the Cloud Stinger 2 Wireless. There, +32 dB was reported as deafening. Until someone has measured it on this model, no value is safe to send.
