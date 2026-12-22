// PlayStation DualSense: light, trigger feel and battery. Layout from Sony's own Linux driver, drivers/hid/hid-playstation.c;
// the two trigger blocks sit in the part it calls reserved. The controller forgets all of it when it is switched off.
export const isDualSense = (d: { vendorId: number; productId: number }) => d.vendorId === 0x054c && (d.productId === 0x0ce6 || d.productId === 0x0df2);
const COMMON = 47, FLAG0 = { right: 0x04, left: 0x08 }, LIGHT = 0x04, SETUP = 0x02;

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
export function crc32(b: Uint8Array): number { let c = 0xffffffff; for (const x of b) c = TABLE[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

export interface OutReport { id: number; data: Uint8Array<ArrayBuffer> }
/** Over Bluetooth the same block travels in a longer report with a counter and a checksum. */
function wrap(common: Uint8Array<ArrayBuffer>, bluetooth: boolean, seq: number): OutReport {
  if (!bluetooth) return { id: 0x02, data: common };
  const data = new Uint8Array(77); data[0] = (seq & 15) << 4; data[1] = 0x10; data.set(common, 2);
  new DataView(data.buffer).setUint32(73, crc32(new Uint8Array([0xa2, 0x31, ...data.subarray(0, 73)])), true);
  return { id: 0x31, data };
}
export function dualSenseLight(color: string, bluetooth: boolean, seq: number): OutReport {
  const c = new Uint8Array(COMMON), [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  c[1] = LIGHT; c[38] = SETUP; c[41] = 0x02; c[44] = r; c[45] = g; c[46] = b;
  return wrap(c, bluetooth, seq);
}
export type TriggerFeel = "off" | "stiff" | "gun";
const FEEL: Record<TriggerFeel, number[]> = { off: [0x05], stiff: [0x01, 40, 180], gun: [0x25, 0x44, 0x01, 0x07] };
export function dualSenseTrigger(side: "left" | "right" | "both", feel: TriggerFeel, bluetooth: boolean, seq: number): OutReport {
  const c = new Uint8Array(COMMON);
  if (side !== "left") { c[0] |= FLAG0.right; c.set(FEEL[feel], 10); }
  if (side !== "right") { c[0] |= FLAG0.left; c.set(FEEL[feel], 21); }
  return wrap(c, bluetooth, seq);
}
/** From an input report; null when it is one without the battery in it. */
export function readDualSense(id: number, d: DataView): { percent: number; charging: boolean } | null {
  const at = id === 0x01 && d.byteLength >= 63 ? 52 : id === 0x31 && d.byteLength >= 77 ? 53 : -1; if (at < 0) return null;
  const s = d.getUint8(at), state = s >> 4;
  return { percent: state === 2 ? 100 : Math.min(100, (s & 15) * 10 + 5), charging: state === 1 || state === 2 };
}
