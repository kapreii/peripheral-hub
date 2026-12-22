import { mkdtempSync, writeFileSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { createSoundboard } from "../electron/deck/soundboard.ts";

const dir = mkdtempSync(join(tmpdir(), "snd-")), horn = join(dir, "horn.mp3"); writeFileSync(horn, "ID3x");
function setup(ready = false) { const c = { ready, sent: [] as { id: number; file: string; volume: number; bytes: Uint8Array }[], wakes: 0, quiet: 0, due: null as null | (() => void) }; const b = createSoundboard({ send: (o) => { c.sent.push(o); }, wake: () => { c.wakes++; }, isReady: () => c.ready, quiet: () => { c.quiet++; }, later: (run) => { c.due = run; return () => { c.due = null; }; } }); return { b, c }; }
describe("soundboard", () => {
  test("the page is woken for the first sound, and gets it once it is there", async () => { const { b, c } = setup(); const p = b.play(horn, 80); await new Promise((r) => setTimeout(r, 20)); expect(c.wakes).toBe(1); expect(c.sent).toEqual([]); expect(b.busy).toBe(true); c.ready = true; b.ready(); expect(c.sent).toMatchObject([{ file: horn, volume: 80 }]); expect(c.sent[0].bytes).toHaveLength(4); b.played({ id: c.sent[0].id, error: null, ended: false }); expect(await p).toBeNull(); });
  test("the page goes a while after the last sound", async () => { const { b, c } = setup(true); const p = b.play(horn, 80); await new Promise((r) => setTimeout(r, 20)); b.played({ id: c.sent[0].id, error: null, ended: false }); await p; b.played({ id: c.sent[0].id, error: null, ended: true }); expect(b.busy).toBe(true); c.due!(); expect(b.busy).toBe(false); expect(c.quiet).toBe(1); });
  test("what can't be played is said", async () => { const { b, c } = setup(true); expect(await b.play(join(dir, "gone.mp3"), 80)).toMatch(/gone\.mp3/); const p = b.play(horn, 80); await new Promise((r) => setTimeout(r, 20)); b.played({ id: c.sent[0].id, error: "can't", ended: true }); expect(await p).toBe("can't"); });
  test("only sound files, and none that fills the memory", async () => { const { b, c } = setup(true); writeFileSync(join(dir, "x.exe"), "MZ"); expect(await b.play(join(dir, "x.exe"), 80)).toMatch(/sound file/); writeFileSync(join(dir, "big.wav"), Buffer.alloc(41_000_000)); expect(await b.play(join(dir, "big.wav"), 80)).toMatch(/too large/); expect(c.sent).toEqual([]); });
});
