// Which cameras are plugged in, from Windows' own list of devices (cfgmgr32). Nothing is opened. Asking Chromium instead
// would start two more processes that stay (measured: 5 instead of 3), only to put a name on the home screen.
import { createRequire } from "node:module";
import { guid } from "./sound/formats.ts";

export interface CameraFound { name: string; usb: { vendorId: number; productId: number } | null }
export interface DeviceList { interfaces(kind: string): string[]; nameOf(path: string): string }
/** Windows' kinds of devices: cameras, and sound outputs, which the check on GitHub's Windows uses because it has no camera. */
export const CAMERAS = "{E5323777-F976-4F5B-9B55-B94699C46E44}", OUTPUTS = "{E6327CAD-DCEC-4949-AE8A-991E976A79D2}";

export function cameraAt(path: string, name: string): CameraFound {
  const m = /vid_([0-9a-f]{4})&pid_([0-9a-f]{4})/i.exec(path);
  return { name: name.trim() || "Camera", usb: m ? { vendorId: parseInt(m[1], 16), productId: parseInt(m[2], 16) } : null };
}
export function createCameraList(load: () => Promise<DeviceList>, log: (text: string) => void): () => Promise<CameraFound[]> {
  let said = false;
  return async () => { try { const d = await load(); return d.interfaces(CAMERAS).map((p) => cameraAt(p, d.nameOf(p))); } catch (e) { if (!said) log(`cameras: ${(e as Error).message}`); said = true; return []; } };
}

const PRESENT = 0, STRING = 18;
const key = (id: string, n: number) => { const b = Buffer.alloc(20); guid(id).copy(b); b.writeUInt32LE(n, 16); return b; };
const INSTANCE = key("{78C34FC8-104A-4ACA-9EA4-524D52996E57}", 256), FRIENDLY = key("{A45C254E-DF1C-4EFD-8020-67D146A850E0}", 14), DESCRIPTION = key("{A45C254E-DF1C-4EFD-8020-67D146A850E0}", 2);
let windows: DeviceList | null = null;
/** Loaded with the first look. */
export async function windowsDevices(): Promise<DeviceList> {
  if (windows) return windows;
  const lib = (createRequire(import.meta.url)("koffi") as typeof import("koffi")).load("cfgmgr32.dll");
  const size = lib.func("CM_Get_Device_Interface_List_SizeW", "uint", ["void *", "void *", "void *", "uint"]), list = lib.func("CM_Get_Device_Interface_ListW", "uint", ["void *", "void *", "void *", "uint", "uint"]);
  const ofPath = lib.func("CM_Get_Device_Interface_PropertyW", "uint", ["str16", "void *", "void *", "void *", "void *", "uint"]), node = lib.func("CM_Locate_DevNodeW", "uint", ["void *", "str16", "uint"]), ofNode = lib.func("CM_Get_DevNode_PropertyW", "uint", ["uint", "void *", "void *", "void *", "void *", "uint"]);
  const text = (ask: (type: Buffer, value: Buffer, length: Buffer) => number): string => { const type = Buffer.alloc(4), value = Buffer.alloc(1024), length = Buffer.alloc(4); length.writeUInt32LE(value.length); if (ask(type, value, length) !== 0 || type.readUInt32LE() !== STRING) return ""; return value.toString("utf16le", 0, length.readUInt32LE()).replace(/\0.*$/s, ""); };
  return windows = {
    interfaces(kind) {
      const id = guid(kind), n = Buffer.alloc(4); if (size(n, id, null, PRESENT) !== 0 || n.readUInt32LE() < 2) return [];
      const chars = n.readUInt32LE() + 256, all = Buffer.alloc(chars * 2); return list(id, null, all, chars, PRESENT) === 0 ? all.toString("utf16le").split("\0").filter(Boolean) : [];
    },
    nameOf(path) {
      const instance = text((t, v, l) => ofPath(path, INSTANCE, t, v, l, 0) as number); if (!instance) return "";
      const at = Buffer.alloc(4); if (node(at, instance, 0) !== 0) return ""; const n = at.readUInt32LE(), read = (k: Buffer) => text((t, v, l) => ofNode(n, k, t, v, l, 0) as number);
      return read(FRIENDLY) || read(DESCRIPTION);
    },
  };
}
