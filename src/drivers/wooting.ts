import type { KeyboardStatus } from "@openmouse/keyboard-protocol/drivers";
import type { KeyboardStatusView } from "../ui/view.ts";

// Wooting analog units: raw = 16384 + mm * 4096 (confirmed by OpenMouse on a 60HE+).
const ZERO = 16384;
const PER_MM = 4096;
const mm = (raw: number) => Math.round(((raw - ZERO) / PER_MM) * 100) / 100;

/** The fields of WootingHidClient.readStatus() the hub shows. Profile field 3 = RT on, 4 = RT sensitivity. */
export function wootingStatusView(s: KeyboardStatus): KeyboardStatusView {
  const fields = s.analogProfile?.profileFields ?? [];
  const field = (n: number) => fields.find((f) => f.field === n)?.value ?? null;
  const rtRaw = field(4);
  const rtOn = field(3);
  return {
    firmwareVersion: s.firmwareVersion,
    activeProfile: s.activeProfile,
    profileCount: s.profileCount,
    profileNames: s.profileNames,
    actuationMm: s.analogProfile?.actuationMm ?? null,
    rapidTriggerEnabled: rtOn === null ? null : rtOn === 1,
    rapidTriggerSensitivityMm: rtRaw === null ? null : mm(rtRaw),
  };
}
