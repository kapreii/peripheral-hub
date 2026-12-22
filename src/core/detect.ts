import { GWolvesHidClient } from "@openmouse/protocol/drivers/gwolves/hid";
import { GWOLVES_PRODUCTS } from "@openmouse/protocol/drivers/gwolves/products";
import { WootingHidClient } from "@openmouse/keyboard-protocol/drivers/wooting/hid";
import { identify, type DeviceIdentity, type DriverId } from "./catalog.ts";

export interface DetectedDevice {
  identity: DeviceIdentity;
  /** True when the hub has a driver and holds the interface that driver talks to. */
  configurable: boolean;
  /** The HID interface to hand the driver, or null when none was granted. */
  handle: HIDDevice | null;
  /** Every interface that may lead to it, the likeliest first: a wireless mouse on its cable is there twice. */
  ways: HIDDevice[];
}
export interface OtherDevice { name: string; vendorId: number; productId: number }
export interface Detection { keyboard: DetectedDevice | null; mouse: DetectedDevice | null; other: OtherDevice[] }

const SUPPORTS: Record<DriverId, (d: HIDDevice) => boolean> = {
  wooting: (d) => WootingHidClient.isSupported(d),
  gwolves: (d) => GWolvesHidClient.isSupported(d),
};

/** A receiver says little about its mouse, and nothing once the mouse has moved to its cable. */
const isReceiver = (d: DetectedDevice) => d.identity.driver === "gwolves" && GWOLVES_PRODUCTS.get(d.ways[0]?.productId)?.wireless === true;

/** Groups WebHID interfaces into physical devices and assigns the keyboard and mouse slots. */
export function detect(devices: readonly HIDDevice[]): Detection {
  const groups = new Map<string, HIDDevice[]>();
  for (const d of devices) {
    const key = `${d.vendorId}:${d.productId}`;
    groups.set(key, [...(groups.get(key) ?? []), d]);
  }

  const result: Detection = { keyboard: null, mouse: null, other: [] };
  for (const interfaces of groups.values()) {
    const first = interfaces[0];
    const identity = identify(first.vendorId, first.productId);
    if (!identity) {
      result.other.push({ name: first.productName, vendorId: first.vendorId, productId: first.productId });
      continue;
    }
    const supports = identity.driver ? SUPPORTS[identity.driver] : null;
    const ways = supports ? interfaces.filter(supports) : [];
    const entry: DetectedDevice = { identity, configurable: ways.length > 0, handle: ways[0] ?? null, ways };
    const slot = identity.kind, there = result[slot];
    // Prefer a configurable device if two of the same kind are plugged in, and a mouse itself to its receiver.
    if (!there || (!there.configurable && entry.configurable)) result[slot] = entry;
    else if (there.identity.driver === "gwolves" && identity.driver === "gwolves" && entry.configurable) {
      const [first, second] = isReceiver(there) && !isReceiver(entry) ? [entry, there] : [there, entry];
      result[slot] = { ...first, ways: [...first.ways, ...second.ways] };
    }
  }
  return result;
}
