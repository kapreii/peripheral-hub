import { describe, expect, test } from "vitest";
import { wootingStatusView } from "../src/drivers/wooting.ts";

// Shape of WootingHidClient.readStatus() for the fields the hub uses.
const status = {
  firmwareVersion: "2.13.0",
  activeProfile: 1,
  profileCount: 4,
  profileNames: ["main", "fps", null, null],
  analogProfile: {
    actuationRaw: 16384 + 1.5 * 4096,
    actuationMm: 1.5,
    profileFields: [{ field: 1, value: 16384 + 1.5 * 4096 }, { field: 3, value: 1 }, { field: 4, value: 16384 + 0.3 * 4096 }],
    global: null,
  },
};

describe("wootingStatusView", () => {
  test("maps firmware, profiles and analog settings", () => {
    expect(wootingStatusView(status as never)).toEqual({
      firmwareVersion: "2.13.0",
      activeProfile: 1,
      profileCount: 4,
      profileNames: ["main", "fps", null, null],
      actuationMm: 1.5,
      rapidTriggerEnabled: true,
      rapidTriggerSensitivityMm: 0.3,
    });
  });

  test("missing analog profile leaves the values unknown", () => {
    const v = wootingStatusView({ ...status, analogProfile: null } as never);
    expect([v.actuationMm, v.rapidTriggerEnabled, v.rapidTriggerSensitivityMm]).toEqual([null, null, null]);
  });
});
