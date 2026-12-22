import { GWolvesHidClient } from "@openmouse/protocol/drivers/gwolves/hid";
import { WootingHidClient } from "@openmouse/keyboard-protocol/drivers/wooting/hid";
import { identify, type DeviceIdentity, type DriverId } from "./catalog.ts";

export interface DetectedDevice {
  identity: DeviceIdentity;
  /** True when the hub has a driver and holds the interface that driver talks to. */
  configurable: boolean;
  /** The HID interface to hand the driver, or null when none was granted. */
  handle: HIDDevice | null;
}
export interface OtherDevice { name: string; vendorId: number; productId: number }
export interface Detection { keyboard: DetectedDevice | null; mouse: DetectedDevice | null; other: OtherDevice[] }

const SUPPORTS: Record<DriverId, (d: HIDDevice) => boolean> = {
  wooting: (d) => WootingHidClient.isSupported(d),
  gwolves: (d) => GWolvesHidClient.isSupported(d),
};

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
    const handle = (supports && interfaces.find(supports)) || null;
    const entry: DetectedDevice = { identity, configurable: handle !== null, handle };
    const slot = identity.kind;
    // Prefer a configurable device if two of the same kind are plugged in.
    if (!result[slot] || (!result[slot]!.configurable && entry.configurable)) result[slot] = entry;
  }
  return result;
}
