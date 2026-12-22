// Run by GitHub on a real Windows: does Windows' list of devices give names? Its machines have no camera, so this asks
// for sound outputs, which the virtual cable adds. The hub uses the same code for cameras.
import { CAMERAS, OUTPUTS, windowsDevices } from "../electron/windows-cameras.ts";
const d = await windowsDevices(), outputs = d.interfaces(OUTPUTS).map((p) => d.nameOf(p)), cameras = d.interfaces(CAMERAS);
const ok = outputs.some((n) => /VB-Audio Virtual Cable/.test(n)) && Array.isArray(cameras);
console.log(ok ? "PASS" : "FAIL", "Windows' device list:", JSON.stringify(outputs), "cameras:", cameras.length); process.exit(ok ? 0 : 1);
