import { GWOLVES_PRODUCTS, GWOLVES_VENDOR_ID } from "@openmouse/protocol/drivers/gwolves/products";

export type DeviceKind = "keyboard" | "mouse";
export type DriverId = "wooting" | "gwolves";
export interface DeviceIdentity {
  kind: DeviceKind;
  brand: string;
  model: string;
  driver: DriverId | null;
  /** The keyboard picture and factory keys that fit this board; null when the hub has none for it. */
  layout: "60he" | null;
}

export const WOOTING_VENDOR_ID = 0x31e3;

/**
 * Base PIDs from Wootility 5.4.2's device descriptors, as recorded in
 * @openmouse/keyboard-protocol docs/wooting-support.md. Variant PIDs match on
 * productId & 0xfff0. `arm` marks the firmware family whose settings writes
 * the driver implements; Standard/AVR boards are recognised but not writable.
 */
const WOOTING_MODELS = new Map<number, { model: string; arm: boolean; layout?: "60he" }>([
  [0x1100, { model: "One", arm: false }],
  [0x1200, { model: "Two", arm: false }],
  [0x1210, { model: "Two Lekker Edition", arm: false }],
  [0x1220, { model: "Two HE (AVR)", arm: false }],
  [0x1230, { model: "Two HE (ARM)", arm: true }],
  [0x1300, { model: "60HE (AVR)", arm: false }],
  [0x1310, { model: "60HE (ARM)", arm: true, layout: "60he" }],
  [0x1320, { model: "60HE+", arm: true, layout: "60he" }],
  [0x1340, { model: "60HE v2", arm: true, layout: "60he" }],
  [0x1400, { model: "80HE", arm: true }],
  [0x1410, { model: "80HE+", arm: true }],
  [0x1500, { model: "UwU", arm: true }],
  [0x1510, { model: "UwU RGB", arm: true }],
]);

function hex4(n: number): string {
  return "0x" + n.toString(16).padStart(4, "0");
}

export function identify(vendorId: number, productId: number): DeviceIdentity | null {
  if (vendorId === WOOTING_VENDOR_ID) {
    const entry = WOOTING_MODELS.get(productId & 0xfff0);
    if (!entry) {
      return { kind: "keyboard", brand: "Wooting", model: `Unknown Wooting (PID ${hex4(productId)})`, driver: null, layout: null };
    }
    return { kind: "keyboard", brand: "Wooting", model: entry.model, driver: entry.arm ? "wooting" : null, layout: entry.layout ?? null };
  }
  if (vendorId === GWOLVES_VENDOR_ID) {
    const product = GWOLVES_PRODUCTS.get(productId);
    if (!product) return null;
    return {
      kind: "mouse",
      brand: "G-Wolves",
      model: product.model,
      driver: product.protocol === "gwolves" ? "gwolves" : null,
      layout: null,
    };
  }
  return null;
}
