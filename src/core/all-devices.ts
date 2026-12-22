// Every keyboard and mouse Windows knows about, whatever the brand. The raw list comes from the desktop
// app (node-hid): the page itself cannot see plain keyboards and mice.
export interface RawHid { vendorId: number; productId: number; usagePage: number; usage: number; product: string; manufacturer: string; interface: number }
export interface AnyDevice { id: string; vendorId: number; productId: number; kind: "keyboard" | "mouse"; brand: string; name: string }

const GENERIC_DESKTOP = 1, MOUSE = 2, KEYBOARD = 6;
/** For devices that send no maker name. USB-IF vendor ids. */
const BRANDS: Record<number, string> = {
  0x046d: "Logitech", 0x1532: "Razer", 0x1b1c: "Corsair", 0x1038: "SteelSeries", 0x0951: "HyperX", 0x045e: "Microsoft", 0x05ac: "Apple",
  0x3434: "Keychron", 0x31e3: "Wooting", 0x33e4: "G-Wolves", 0x0b05: "ASUS", 0x1e7d: "ROCCAT", 0x3710: "Pulsar", 0x361d: "Finalmouse",
  0x373b: "ATK", 0x36a7: "WLMouse", 0x3367: "Endgame Gear", 0x3057: "VAXEE", 0x2516: "Cooler Master", 0x17ef: "Lenovo", 0x413c: "Dell",
  0x3770: "Hitscan", 0x37b0: "Lamzu", 0x3879: "WALLHACK", 0x3837: "MCHOSE", 0x260d: "Dareu", 0x24ae: "Rapoo", 0x264a: "Thermaltake", 0x03f0: "HyperX", 0x2dc8: "8BitDo", 0x2fe3: "moddoMOUSE",
};
const hex4 = (n: number) => n.toString(16).padStart(4, "0");
const clean = (s: string) => s.replace(/[\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim();

export function listDevices(raw: readonly RawHid[]): AnyDevice[] {
  const groups = new Map<string, RawHid[]>();
  for (const r of raw) {
    if (r.usagePage !== GENERIC_DESKTOP || (r.usage !== MOUSE && r.usage !== KEYBOARD)) continue;
    const id = `${hex4(r.vendorId)}:${hex4(r.productId)}`;
    groups.set(id, [...(groups.get(id) ?? []), r]);
  }
  const out: AnyDevice[] = [];
  for (const [id, parts] of groups) {
    // Gaming mice expose a keyboard for macros and keyboards expose a mouse; the main function comes first.
    const first = [...parts].sort((a, b) => a.interface - b.interface)[0];
    const product = clean(parts.find((p) => clean(p.product))?.product ?? "");
    const maker = clean(parts.find((p) => clean(p.manufacturer))?.manufacturer ?? "");
    const said = /\b(mouse|mice)\b/i.test(product) ? "mouse" : /keyboard|\bkb\b/i.test(product) ? "keyboard" : null;
    const kind = said ?? (first.usage === KEYBOARD ? "keyboard" : "mouse");
    const brand = BRANDS[first.vendorId] ?? (/^(usb|generic|vendor|sino|compx|\W*)$/i.test(maker) ? "" : maker);
    const bare = brand && product.toLowerCase().startsWith(brand.toLowerCase()) ? product.slice(brand.length).trim() : product;
    const name = bare || (brand ? kind : `${kind === "mouse" ? "Mouse" : "Keyboard"} ${id}`);
    out.push({ id, vendorId: first.vendorId, productId: first.productId, kind, brand, name });
  }
  return out.sort((a, b) => a.kind.localeCompare(b.kind) || `${a.brand}${a.name}`.localeCompare(`${b.brand}${b.name}`));
}
