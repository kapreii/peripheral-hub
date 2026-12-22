import { describe, expect, test } from "vitest";
import { encodeEdit, readPacket, readLongRangePacket, actionFromBytes, shortcutFromBytes } from "../src/drivers/lycan/protocol.ts";
import { GOLDEN, hex } from "./fixtures/lycan-golden.ts";

const enc = (edit: Parameters<typeof encodeEdit>[0]) => encodeEdit(edit).map(hex);

describe("Lycan packets match G-Wolves' web driver byte for byte", () => {
  test("polling 125 Hz", () => expect(enc({ kind: "polling", hz: 125 })).toEqual(GOLDEN["polling 125"]));
  test("polling 8000 Hz", () => expect(enc({ kind: "polling", hz: 8000 })).toEqual(GOLDEN["polling 8000"]));
  test("sleep 30 s", () => expect(enc({ kind: "sleep", seconds: 30 })).toEqual(GOLDEN["sleep 30"]));
  test("sleep 600 s", () => expect(enc({ kind: "sleep", seconds: 600 })).toEqual(GOLDEN["sleep 600"]));
  test("sensor angle -30", () => expect(enc({ kind: "angle", degrees: -30 })).toEqual(GOLDEN["angle -30"]));
  test("sensor angle +30", () => expect(enc({ kind: "angle", degrees: 30 })).toEqual(GOLDEN["angle 30"]));
  test("sensor angle 0", () => expect(enc({ kind: "angle", degrees: 0 })).toEqual(GOLDEN["angle 0"]));
  test("sensor center -100", () => expect(enc({ kind: "sensorPos", value: -100 })).toEqual(GOLDEN["sensorPos -100"]));
  test("sensor center +101", () => expect(enc({ kind: "sensorPos", value: 101 })).toEqual(GOLDEN["sensorPos 101"]));
  test("SPDT left only", () => expect(enc({ kind: "spdt", left: true, right: false })).toEqual(GOLDEN["spdt left"]));
  test("SPDT both", () => expect(enc({ kind: "spdt", left: true, right: true })).toEqual(GOLDEN["spdt both"]));
  test("long distance on", () => expect(enc({ kind: "longRange", on: true })).toEqual(GOLDEN["longRange on"]));
  test("long distance off", () => expect(enc({ kind: "longRange", on: false })).toEqual(GOLDEN["longRange off"]));
  test("lift-off 1.2 mm", () => expect(enc({ kind: "lod", mm: 1.2 })).toEqual(GOLDEN["lod 1.2"]));
  test("DPI stage 1 at 40000", () =>
    expect(enc({ kind: "dpiStage", stage: 0, x: 40000, y: 40000 })).toEqual(GOLDEN["dpi stage0 40000"]));
  test("DPI stage 2 at 400", () =>
    expect(enc({ kind: "dpiStage", stage: 1, x: 400, y: 400 })).toEqual(GOLDEN["dpi stage1 400"]));
  test("DPI stage 3 with separate X/Y", () =>
    expect(enc({ kind: "dpiStage", stage: 2, x: 3200, y: 1600 })).toEqual(GOLDEN["dpi stage2 3200x1600"]));
  test("active DPI stage 3", () => expect(enc({ kind: "activeStage", stage: 2 })).toEqual(GOLDEN["active stage 3"]));
  test("bind right button to left click", () =>
    expect(enc({ kind: "button", button: "right", action: "left" })).toEqual(GOLDEN["button right -> left click"]));
  test("disable back button", () =>
    expect(enc({ kind: "button", button: "back", action: "disabled" })).toEqual(GOLDEN["button back -> disabled"]));
  test("forward button to DPI up", () =>
    expect(enc({ kind: "button", button: "forward", action: "dpiUp" })).toEqual(GOLDEN["button forward -> dpi up"]));
});

describe("read requests", () => {
  test("read polling rate", () => expect(hex(readPacket(0x00, 2))).toEqual(GOLDEN["read polling"][0]));
  test("read sensor angle", () => expect(hex(readPacket(0xbd, 2))).toEqual(GOLDEN["read angle"][0]));
  test("read long distance mode", () => expect(hex(readLongRangePacket())).toEqual(GOLDEN["read longRange"][0]));
});

describe("battery", () => {
  test("request matches mouse.xyz's getBatPerRetry", async () => {
    const { batteryPacket } = await import("../src/drivers/lycan/protocol.ts");
    expect(hex(batteryPacket())).toBe(GOLDEN["read battery"][0]);
  });
  test("reply byte 5 is percent and byte 6 is the charging flag", async () => {
    const { decodeBattery } = await import("../src/drivers/lycan/protocol.ts");
    const reply = new Uint8Array(16); reply[0] = 4; reply[5] = 87; reply[6] = 1;
    expect(decodeBattery(reply)).toEqual({ percent: 87, charging: true });
  });
  test("a percent above 100 is not trusted", async () => {
    const { decodeBattery } = await import("../src/drivers/lycan/protocol.ts");
    const reply = new Uint8Array(16); reply[0] = 4; reply[5] = 250;
    expect(decodeBattery(reply)).toBeNull();
  });
});

// Byte layouts read from mouse.xyz's own driver (class Die: setDebounceTime, setTrackingMode, setDPIStageNum,
// SetButton and the page's action table `ba`, 2026-12-21).
describe("settings added in 0.7", () => {
  const body = (p: Uint8Array) => [...p.slice(0, 15)];
  const value = (addr: number, v: number) => [7, 0, addr >> 8, addr & 255, 2, v, (0x55 - v) & 255, 0, 0, 0, 0, 0, 0, 0, 0];
  test("debounce writes press then release time", () =>
    expect(encodeEdit({ kind: "debounce", press: 5, release: 10 }).map(body)).toEqual([value(169, 5), value(229, 10)]));
  test("wheel debounce, motion sync, angle snapping and competitive mode are single values", () => {
    expect(encodeEdit({ kind: "wheelDebounce", ms: 20 }).map(body)).toEqual([value(227, 20)]);
    expect(encodeEdit({ kind: "motionSync", on: true }).map(body)).toEqual([value(171, 1)]);
    expect(encodeEdit({ kind: "angleSnap", on: true }).map(body)).toEqual([value(175, 1)]);
    expect(encodeEdit({ kind: "competitive", on: true }).map(body)).toEqual([value(225, 1)]);
  });
  test("changing the number of DPI stages keeps the active stage inside it", () => {
    expect(encodeEdit({ kind: "stageCount", count: 2, active: 3 }).map(body)).toEqual([value(2, 2), value(4, 1)]);
    expect(encodeEdit({ kind: "stageCount", count: 5, active: 1 }).map(body)).toEqual([value(2, 5), value(4, 1)]);
  });
  const fn = (slot: number, b: number[]) => { const a = 96 + slot * 4; const d = [...b, (0x55 - b.reduce((s, x) => s + x, 0)) & 255]; return [7, 0, a >> 8, a & 255, 4, ...d, 0, 0, 0, 0, 0, 0]; };
  test("scroll, polling-rate and rapid-fire buttons", () => {
    expect(encodeEdit({ kind: "button", button: "back", action: "scrollUp" }).map(body)).toEqual([fn(3, [11, 1, 0])]);
    expect(encodeEdit({ kind: "button", button: "back", action: "scrollDown" }).map(body)).toEqual([fn(3, [11, 2, 0])]);
    expect(encodeEdit({ kind: "button", button: "back", action: "pollingCycle" }).map(body)).toEqual([fn(3, [7, 0, 0])]);
    expect(encodeEdit({ kind: "button", button: "back", action: "fire:10:3" }).map(body)).toEqual([fn(3, [4, 10, 3])]);
  });
  test("a media key stores its key press first, then points the button at it", () => {
    const [data, button] = encodeEdit({ kind: "button", button: "forward", action: "media:233" }).map(body); // volume up
    const bytes = [2, 130, 233, 0, 66, 233, 0];
    expect(data).toEqual([7, 0, 1, 128, 8, ...bytes, (0x55 - bytes.reduce((s, x) => s + x, 0)) & 255, 0, 0]);
    expect(button).toEqual(fn(4, [5, 0, 0]));
  });
  test("Ctrl+Shift+Esc presses in order and releases in reverse, split over two packets", () => {
    const packets = encodeEdit({ kind: "button", button: "forward", action: "key:3:41" }).map(body);
    const bytes = [6, 128, 1, 0, 128, 2, 0, 129, 41, 0, 65, 41, 0, 64, 2, 0, 64, 1, 0];
    const all = [...bytes, (0x55 - bytes.reduce((s, x) => s + x, 0)) & 255];
    expect(packets[0].slice(5, 15)).toEqual(all.slice(0, 10));
    expect(packets[1].slice(5, 5 + packets[1][4])).toEqual(all.slice(10));
    expect(shortcutFromBytes(all)).toBe("key:3:41");
  });
  test("anything the hub does not know is kept as 'other', never mistaken for Left Click", () => {
    expect(actionFromBytes(6, 0x0100)).toBe("other:6:256");
    expect(actionFromBytes(4, 0x0a03)).toBe("fire:10:3");
    expect(shortcutFromBytes([2, 130, 205, 0, 66, 205, 0, 0])).toBe("media:205");
  });
});
