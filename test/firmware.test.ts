import { describe, expect, test } from "vitest";
import {
  compareVersions,
  firmwareStatus,
  parseFirmwareVersion,
} from "../src/core/firmware.ts";

// Text shapes observed on wooting.io/wootility/changelogs/* pages (Dec 2026).
const CHANGELOG_WITH_FIRMWARE = `
- Enforced compatibility between Wootility release channels (stable/beta) and firmware versions.
- Minor fixes and improvements.
Firmware 2.12.5
Changes since 2.12.3
- Added support for 80HE TenZ Takeover keyboards.
Versions
Latest Version
v5.2.4 - 80HE TenZ Takeover
Released: 30 January 2026`;

const CHANGELOG_WITHOUT_FIRMWARE = `
Changes since v5.2.1
- Added notifications for when the Background Service has an update available
Versions
Latest Version
v5.2.2 - Follow-up fixes`;

describe("compareVersions", () => {
  test("lower minor is older", () => expect(compareVersions("2.13.0", "2.14.0")).toBeLessThan(0));
  test("equal versions compare as 0", () => expect(compareVersions("2.13.0", "2.13.0")).toBe(0));
  test("numeric not lexical: 2.10.0 is newer than 2.9.9", () =>
    expect(compareVersions("2.10.0", "2.9.9")).toBeGreaterThan(0));
  test("a beta is older than its release", () =>
    expect(compareVersions("2.14.0-beta.6", "2.14.0")).toBeLessThan(0));
  test("beta.10 is newer than beta.7", () =>
    expect(compareVersions("2.13.0-beta.10", "2.13.0-beta.7")).toBeGreaterThan(0));
  test("leading v is ignored", () => expect(compareVersions("v2.13.0", "2.13.0")).toBe(0));
});

describe("release-note parsing", () => {
  test("finds the firmware version in a changelog", () =>
    expect(parseFirmwareVersion(CHANGELOG_WITH_FIRMWARE)).toBe("2.12.5"));
  test("finds a beta firmware version", () =>
    expect(parseFirmwareVersion("Firmware 2.14.0-beta.6\nChanges since 2.14.0-beta.2")).toBe("2.14.0-beta.6"));
  test("returns null when no firmware is listed", () =>
    expect(parseFirmwareVersion(CHANGELOG_WITHOUT_FIRMWARE)).toBeNull());
  test("ignores HTML tags around the text", () =>
    expect(parseFirmwareVersion("<h3>Firmware <span>2.13.1</span></h3>")).toBe("2.13.1"));
});

describe("firmwareStatus", () => {
  test("older installed firmware means an update is available", () =>
    expect(firmwareStatus("2.13.0", "2.13.1")).toBe("update-available"));
  test("same version is up to date", () => expect(firmwareStatus("2.13.1", "2.13.1")).toBe("up-to-date"));
  test("installed beta newer than latest stable is ahead", () =>
    expect(firmwareStatus("2.14.0-beta.6", "2.13.1")).toBe("ahead"));
  test("missing data is unknown", () => {
    expect(firmwareStatus(null, "2.13.1")).toBe("unknown");
    expect(firmwareStatus("2.13.1", null)).toBe("unknown");
  });
});
