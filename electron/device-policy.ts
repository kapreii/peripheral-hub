/** Vendors the hub drives: Wooting and G-Wolves. */
export const HUB_VENDOR_IDS: readonly number[] = [0x31e3, 0x33e4];

/** The app page is loaded from disk, so its origin is file://. */
const APP_ORIGIN = "file://";

/** FIDO security keys: the hub has no business with them, whatever Chromium itself blocks. */
const SECURITY_KEY_PAGE = 0xf1d0;

/**
 * Answers Electron's setDevicePermissionHandler. Granting here lets navigator.hid.getDevices() list
 * devices without any chooser. Every brand is granted, to the hub's own page only; a device that is not
 * driven by the hub itself is not opened until the user opens its screen.
 */
export function allowHidDevice(details: { deviceType: string; origin: string; device: { vendorId?: number; collections?: readonly { usagePage?: number }[] } }): boolean {
  return details.deviceType === "hid"
    && details.origin === APP_ORIGIN
    && !details.device.collections?.some((c) => c.usagePage === SECURITY_KEY_PAGE);
}

/** Answers select-hid-device: pick the first supported device, or "" to cancel. */
export function pickHidDevice(list: readonly { deviceId: string; vendorId: number }[]): string {
  return list.find((d) => HUB_VENDOR_IDS.includes(d.vendorId))?.deviceId ?? "";
}

/** Only the hub's own page may load in the window: the HID grant covers any file:// page shown there. */
export function isAppPage(url: string, appUrl: string): boolean {
  try {
    const strip = (u: string) => { const x = new URL(u); x.hash = ""; return x.href; };
    return strip(url) === strip(appUrl);
  } catch { return false; }
}
