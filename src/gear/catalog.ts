// What the sound devices Windows lists really are. One microphone with a headphone jack is two entries there, and the
// PC's own sockets, monitors and virtual cables stand between the things that lie on the desk.
import type { SoundDevice } from "../../electron/sound/windows-sound.ts";

export type SoundGearKind = "mic" | "headset" | "interface" | "speakers" | "pc" | "virtual";
export interface SoundGear {
  /** Stays the same while the device keeps its USB port or its own serial number. */
  id: string; kind: SoundGearKind; brand: string; name: string;
  usb: { vendorId: number; productId: number } | null;
  mics: SoundDevice[]; outs: SoundDevice[];
}

/** Windows' word for "part of the PC itself". */
const PC_ITSELF = "{00000000-0000-0000-ffff-ffffffffffff}";
const MAKERS: Record<number, string> = { 0xb58e: "Blue", 0x03f0: "HyperX", 0x0951: "HyperX", 0x1235: "Focusrite", 0x1220: "TC-Helicon", 0x0fd9: "Elgato", 0x19f7: "RØDE", 0x1038: "SteelSeries", 0x1532: "Razer", 0x1b1c: "Corsair",
  0x046d: "Logitech", 0x0909: "Audio-Technica", 0x14ed: "Shure", 0x2708: "Audient", 0x07fd: "MOTU", 0x194f: "PreSonus", 0x0499: "Steinberg", 0x1397: "Behringer", 0x2a39: "RME", 0x2b5a: "Universal Audio", 0x0582: "Roland", 0x0763: "M-Audio", 0x1395: "EPOS", 0x054c: "Sony", 0x05ac: "Apple", 0x0b0e: "Jabra", 0x17a0: "Samson", 0x0d8c: "" };
/** Names nicer than what the device calls itself. */
const NAMES: Record<string, [brand: string, name: string]> = { "b58e:9e84": ["Blue", "Yeti"], "046d:0ab7": ["Blue", "Yeti"], "03f0:098d": ["HyperX", "Cloud Alpha Wireless"], "03f0:1743": ["HyperX", "Cloud Alpha Wireless"], "03f0:1765": ["HyperX", "Cloud Alpha Wireless"] };
const INTERFACE_MAKERS = new Set([0x1235, 0x1220, 0x2708, 0x07fd, 0x194f, 0x0499, 0x1397, 0x2a39, 0x2b5a, 0x0582, 0x0763]);
const VIRTUAL = /virtual|vb-audio|voicemeeter|steam streaming|nvidia broadcast|sonar|soundsiphon|blackhole|wave link/i;
const MIC = /\b(mic|microphone|yeti|snowball|wave:?\s?\d|nt-?usb|podmic|quadcast|solocast|duocast|seiren|at2020|mv7|k6\d\d|fifine|podcast)\b/i;
const INTERFACE = /\b(scarlett|interface|goxlr|rodecaster|umc\d|u-phoria|volt|apollo|komplete|id4|id14|evo ?\d|ur\d|ag0\d|m-track|mixer)\b/i;
const HEADSET = /\b(headset|headphones?|arctis|cloud|blackshark|kraken|barracuda|void|virtuoso|hs\d\d|g\s?pro|g\d{3}|astro|a\d0|maxwell|inzone|jabra|epos|h3|gsp)\b/i;

const hex4 = (n: number) => n.toString(16).padStart(4, "0");
/** Windows puts "2- " in front when it knows the model from another port. */
const own = (name: string) => name.replace(/^\d+- /, "").replace(/\s+/g, " ").trim();

function kindOf(name: string, usb: SoundGear["usb"], mics: SoundDevice[], outs: SoundDevice[]): SoundGearKind {
  if (usb && INTERFACE_MAKERS.has(usb.vendorId) || INTERFACE.test(name)) return "interface";
  if (MIC.test(name) && mics.length) return "mic";
  if (HEADSET.test(name) || [...mics, ...outs].some((d) => d.kind === "headset" || d.kind === "headphones")) return "headset";
  return !outs.length ? "mic" : !mics.length ? "speakers" : mics.some((d) => d.kind === "line") ? "interface" : "headset";
}

const ORDER: SoundGearKind[] = ["mic", "headset", "interface", "speakers", "virtual", "pc"];
export function gearFrom(devices: readonly SoundDevice[]): SoundGear[] {
  const housings = new Map<string, SoundDevice[]>();
  for (const d of devices) {
    const name = own(d.device), inside = !d.usb && (d.container === PC_ITSELF || d.kind === "digital" || /high definition audio|realtek/i.test(name));
    const id = VIRTUAL.test(`${name} ${d.part}`) && !d.usb ? `virtual:${name}` : inside ? "pc" : d.container && d.container !== PC_ITSELF ? d.container : d.usb ? `${hex4(d.usb.vendorId)}:${hex4(d.usb.productId)}` : `name:${name}`;
    housings.set(id, [...(housings.get(id) ?? []), d]);
  }
  const all = [...housings].map(([id, parts]): SoundGear => {
    const mics = parts.filter((d) => d.flow === "in"), outs = parts.filter((d) => d.flow === "out"), usb = parts.find((d) => d.usb)?.usb ?? null, name = own(parts[0].device);
    if (id === "pc") return { id, kind: "pc", brand: "", name: "This PC's sound", usb: null, mics, outs };
    if (id.startsWith("virtual:")) return { id, kind: "virtual", brand: "", name, usb: null, mics, outs };
    const known = usb && NAMES[`${hex4(usb.vendorId)}:${hex4(usb.productId)}`], kind = kindOf(name, usb, mics, outs);
    if (known) return { id, kind, brand: known[0], name: known[1], usb, mics, outs };
    const brand = usb ? MAKERS[usb.vendorId] ?? "" : "", bare = brand && name.toLowerCase().startsWith(brand.toLowerCase()) ? name.slice(brand.length).trim() : name;
    return { id, kind, brand: name.toLowerCase().includes(brand.toLowerCase()) && bare === name ? "" : brand, name: bare || name, usb, mics, outs };
  });
  return all.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || `${a.brand}${a.name}${a.id}`.localeCompare(`${b.brand}${b.name}${b.id}`));
}
