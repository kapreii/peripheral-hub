import { describe, expect, test } from "vitest";
import { createHelpers } from "../electron/helpers.ts";

function computer() {
  const c = { processes: [{ pid: 1, serviceName: "" }, { pid: 2, serviceName: "audio.mojom.AudioService" }, { pid: 3, serviceName: "video_capture.mojom.VideoCaptureService" }, { pid: 4, serviceName: "network.mojom.NetworkService" }], ended: [] as number[], due: null as null | (() => void) };
  const helpers = createHelpers({ processes: () => c.processes, end: (pid) => { c.ended.push(pid); }, later: (run) => { c.due = run; return () => { c.due = null; }; } });
  return { c, helpers };
}
describe("Chromium's sound and camera processes", () => {
  test("go once neither a screen nor the filters use them, and nothing else goes", () => { const { c, helpers } = computer(); helpers.use("page", true); helpers.use("page", false); expect(c.ended).toEqual([]); c.due!(); expect(c.ended).toEqual([2, 3]); });
  test("stay while the filters run in the tray", () => { const { c, helpers } = computer(); helpers.use("filters", true); helpers.use("page", true); helpers.use("page", false); expect(c.due).toBeNull(); helpers.use("filters", false); c.due!(); expect(c.ended).toEqual([2, 3]); });
  test("stay when a screen is opened again right away", () => { const { c, helpers } = computer(); helpers.use("page", true); helpers.use("page", false); helpers.use("page", true); expect(c.due).toBeNull(); });
  test("one that is gone already is no problem", () => { const helpers = createHelpers({ processes: () => [{ pid: 2, serviceName: "audio.mojom.AudioService" }], end: () => { throw new Error("ESRCH"); }, later: (run) => { run(); return () => {}; } }); expect(() => { helpers.use("page", true); helpers.use("page", false); }).not.toThrow(); });
  test("switching off what was never on does nothing", () => { const { c, helpers } = computer(); helpers.use("filters", false); expect(c.due).toBeNull(); });
});
