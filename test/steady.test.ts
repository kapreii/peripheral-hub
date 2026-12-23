import { describe, expect, test, vi } from "vitest";
import { createJournal } from "../electron/journal.ts";
import { createRevival, once, readCapped } from "../electron/steady.ts";

const pause = (ms = 5) => new Promise((r) => setTimeout(r, ms));
describe("once", () => {
  test("asked twice at the same moment, it is made one time", async () => {
    let made = 0; const get = once(async () => { await pause(); return ++made; });
    expect(await Promise.all([get(), get(), get()])).toEqual([1, 1, 1]); expect(await get()).toBe(1);
  });
  test("a failure is not kept: the next one tries again", async () => {
    let tries = 0; const get = once(async () => { if (++tries === 1) throw new Error("no"); return "yes"; });
    await expect(get()).rejects.toThrow("no"); expect(await get()).toBe("yes");
  });
});
describe("coming back after a crash", () => {
  test("right away at first, then ever later, and like new after a quiet while", () => {
    let now = 0; const next = createRevival({ now: () => now, calmMs: 60_000 });
    expect([next(), next(), next(), next()]).toEqual([0, 2000, 4000, 8000]); for (let i = 0; i < 10; i++) next();
    expect(next()).toBe(60_000); now += 60_001 + 60_000; expect(next()).toBe(0);
  });
});
describe("reading from the internet", () => {
  const answer = (size: number, parts = 4) => new Response(new ReadableStream({ start(c) { for (let i = 0; i < parts; i++) c.enqueue(new Uint8Array(size / parts).fill(i)); c.close(); } }));
  test("everything arrives, in order", async () => { const b = await readCapped(answer(4000), 4000); expect(b).toHaveLength(4000); expect([b[0], b[999], b[1000], b[3999]]).toEqual([0, 0, 1, 3]); });
  test("too much is stopped on the way, also when the server doesn't say how much it is", async () => {
    let given = 0; const endless = new Response(new ReadableStream({ pull(c) { given++; c.enqueue(new Uint8Array(1000)); } }));
    await expect(readCapped(endless, 5000)).rejects.toThrow("too large"); expect(given).toBeLessThan(12);
  });
});
describe("what the program noted", () => {
  test("keeps the newest, with the time, and without the name of the Windows user", () => {
    const at = new Date("2026-12-23T10:00:00Z").getTime(), j = createJournal({ limit: 3, now: () => at });
    for (const t of ["one", "two", "three", "C:\\Users\\Some One\\AppData\\x.exe could not be opened"]) j.add(t);
    expect(j.lines()).toEqual(["2026-12-23T10:00:00Z two", "2026-12-23T10:00:00Z three", "2026-12-23T10:00:00Z C:\\Users\\…\\AppData\\x.exe could not be opened"]);
  });
  test("the same thing over and over is one line with a count", () => { const j = createJournal({ now: () => 0 }); for (let i = 0; i < 5; i++) j.add("deck: gone"); expect(j.lines()).toEqual(["1970-01-01T00:00:00Z deck: gone (5 times)"]); });
});
void vi;
