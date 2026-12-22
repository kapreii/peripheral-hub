import { describe, expect, test } from "vitest";
import { LycanClient } from "../src/drivers/lycan/client.ts";
import { ADDR, dpiStageBytes } from "../src/drivers/lycan/protocol.ts";
import { FakeLycan } from "./fixtures/fake-lycan.ts";
import { GOLDEN, hex } from "./fixtures/lycan-golden.ts";

function seeded(): FakeLycan {
  const m = new FakeLycan();
  m.setValue(ADDR.pollingRate, 16); // 2000 Hz
  m.setValue(ADDR.stageCount, 2);
  m.setValue(ADDR.activeStage, 1); // second stage
  m.setValue(ADDR.keyOperation, 1); // left SPDT on
  m.setValue(ADDR.lod, 3); // 1.2 mm
  m.setValue(ADDR.sleep, 9); // 90 s
  m.setValue(ADDR.angleTune, -12 & 0xff);
  m.setValue(ADDR.sensorPos, 137); // +37
  m.longRange = 1;
  m.memory.set(dpiStageBytes(800, 800), ADDR.dpi3955);
  m.memory.set(dpiStageBytes(3200, 3200), ADDR.dpi3955 + 6);
  const binding = (slot: number, type: number, param: number) => {
    const b = [type, param >> 8, param & 0xff];
    m.memory.set([...b, (0x55 - b.reduce((s, x) => s + x, 0)) & 0xff], ADDR.keyFunction + slot * 4);
  };
  binding(0, 1, 0x100); binding(1, 1, 0x200); binding(2, 1, 0x400); binding(3, 1, 0x800); binding(4, 1, 0x1000);
  return m;
}

const fast = { timeoutMs: 50, retries: 1 };

describe("LycanClient.readState", () => {
  test("decodes every setting the hub shows", async () => {
    const client = new LycanClient(seeded().asHid(), fast);
    await client.open();
    expect(await client.readState()).toEqual({
      pollingHz: 2000,
      sleepSeconds: 90,
      angle: -12,
      sensorPos: 37,
      spdt: { left: true, right: false },
      longRange: true,
      lodMm: 1.2,
      stageCount: 2,
      activeStage: 1,
      stages: [{ x: 800, y: 800 }, { x: 3200, y: 3200 }],
      bindings: ["left", "right", "middle", "back", "forward"],
      debounce: { press: 0, release: 0 }, wheelDebounce: 0, motionSync: false, angleSnap: false, competitive: false,
    });
  });
});

describe("LycanClient.apply", () => {
  test("sends the official packet and confirms the mouse kept the value", async () => {
    const mouse = seeded();
    const client = new LycanClient(mouse.asHid(), fast);
    await client.open();
    await client.readState();
    mouse.sent.length = 0;
    const after = await client.apply({ kind: "polling", hz: 8000 });
    expect(hex(mouse.sent[0])).toBe(GOLDEN["polling 8000"][0]);
    expect(after.pollingHz).toBe(8000);
  });

  test("reports an error when the mouse does not keep a value", async () => {
    const mouse = seeded();
    mouse.ignoreWritesTo.add(ADDR.sleep);
    const client = new LycanClient(mouse.asHid(), fast);
    await client.open();
    await client.readState();
    await expect(client.apply({ kind: "sleep", seconds: 300 })).rejects.toThrow(/kept/);
  });

  test("never sends a packet that would unbind the last Left Click", async () => {
    const mouse = seeded();
    const client = new LycanClient(mouse.asHid(), fast);
    await client.open();
    await client.readState();
    mouse.sent.length = 0;
    await expect(client.apply({ kind: "button", button: "left", action: "disabled" })).rejects.toThrow(/Left Click/);
    expect(mouse.sent).toEqual([]);
  });

  test("refuses edits before the mouse has been read", async () => {
    const mouse = seeded();
    const client = new LycanClient(mouse.asHid(), fast);
    await client.open();
    await expect(client.apply({ kind: "polling", hz: 1000 })).rejects.toThrow(/read/i);
    expect(mouse.sent).toEqual([]);
  });

  test("a silent receiver times out with a helpful message", async () => {
    const mouse = seeded();
    mouse.silent = true;
    const client = new LycanClient(mouse.asHid(), fast);
    await client.open();
    await expect(client.readState()).rejects.toThrow(/asleep|range/);
  });
});

describe("model gate", () => {
  test("the receiver handshake identifies a Lycan 8K-3955 as MID 6", async () => {
    const client = new LycanClient(seeded().asHid(), fast);
    await client.open();
    expect(await client.identify()).toEqual({ modelId: 6, supported: true });
  });

  test("a different mouse behind the shared receiver is refused before any write", async () => {
    const mouse = seeded();
    mouse.modelId = 4; // Lycan 3950: other DPI layout and lift-off levels
    const client = new LycanClient(mouse.asHid(), fast);
    await client.open();
    expect((await client.identify()).supported).toBe(false);
    await client.readState();
    mouse.sent.length = 0;
    await expect(client.apply({ kind: "polling", hz: 1000 })).rejects.toThrow(/MID 06|not supported/);
    expect(mouse.sent).toEqual([]);
  });
});

describe("a sleeping mouse", () => {
  test("is reported as asleep, not as an unknown model, and is identified once it wakes", async () => {
    const mouse = seeded();
    mouse.silent = true;
    const client = new LycanClient(mouse.asHid(), { timeoutMs: 10, retries: 0 });
    await client.open();
    await expect(client.identify()).rejects.toThrow(/asleep/);
    mouse.silent = false;
    expect(await client.identify()).toEqual({ modelId: 6, supported: true });
  });
  test("a failed send does not leave a listener behind", async () => {
    const mouse = seeded();
    mouse.sendReport = async () => { throw new Error("gone"); };
    let listening = 0;
    const add = mouse.addEventListener.bind(mouse), remove = mouse.removeEventListener.bind(mouse);
    mouse.addEventListener = (t, f) => { listening++; add(t, f); };
    mouse.removeEventListener = (t, f) => { listening--; remove(t, f); };
    await expect(new LycanClient(mouse.asHid(), { timeoutMs: 10, retries: 0 }).readBattery()).rejects.toThrow();
    expect(listening).toBe(0);
  });
});

describe("battery", () => {
  test("reads percent and charging state", async () => {
    const mouse = seeded();
    mouse.battery = { percent: 42, charging: true };
    const client = new LycanClient(mouse.asHid(), fast);
    await client.open();
    expect(await client.readBattery()).toEqual({ percent: 42, charging: true });
  });
});

describe("settings added in 0.7", () => {
  const cases: [string, object, (s: Record<string, unknown>) => unknown, unknown][] = [
    ["debounce", { kind: "debounce", press: 5, release: 10 }, (s) => s.debounce, { press: 5, release: 10 }],
    ["wheel debounce", { kind: "wheelDebounce", ms: 20 }, (s) => s.wheelDebounce, 20],
    ["motion sync", { kind: "motionSync", on: true }, (s) => s.motionSync, true],
    ["angle snapping", { kind: "angleSnap", on: true }, (s) => s.angleSnap, true],
    ["competitive mode", { kind: "competitive", on: true }, (s) => s.competitive, true],
    ["DPI stage count", { kind: "stageCount", count: 4, active: 1 }, (s) => (s.stages as unknown[]).length, 4],
    ["a keyboard shortcut", { kind: "button", button: "back", action: "key:3:41" }, (s) => (s.bindings as string[])[3], "key:3:41"],
    ["a media key", { kind: "button", button: "back", action: "media:233" }, (s) => (s.bindings as string[])[3], "media:233"],
    ["rapid fire", { kind: "button", button: "back", action: "fire:20:5" }, (s) => (s.bindings as string[])[3], "fire:20:5"],
  ];
  for (const [name, edit, read, want] of cases) test(`${name} is written, read back and confirmed`, async () => {
    const client = new LycanClient(seeded().asHid(), fast);
    await client.open(); await client.readState();
    expect(read((await client.apply(edit as never)) as never)).toEqual(want);
  });
  test("a button with a macro no longer blocks changing the other buttons", async () => {
    const mouse = seeded();
    mouse.memory.set([6, 1, 0, (0x55 - 7) & 255], ADDR.keyFunction + 4 * 4);
    const client = new LycanClient(mouse.asHid(), fast);
    await client.open();
    expect((await client.readState()).bindings[4]).toBe("other:6:256");
    expect((await client.apply({ kind: "button", button: "back", action: "dpiUp" })).bindings[3]).toBe("dpiUp");
  });
});
