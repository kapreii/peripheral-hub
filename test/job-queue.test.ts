import { describe, expect, test } from "vitest";
import { JobQueue } from "../src/core/job-queue.ts";

const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));

describe("JobQueue", () => {
  test("runs one job at a time, in order", async () => {
    const q = new JobQueue(), log: string[] = [];
    const job = (n: string) => async () => { log.push(`${n}+`); await tick(); log.push(`${n}-`); };
    await Promise.all([q.add("a", job("a")), q.add("b", job("b"))]);
    expect(log).toEqual(["a+", "a-", "b+", "b-"]);
  });
  test("a newer waiting job with the same key replaces the older one; the running one is left alone", async () => {
    const q = new JobQueue(), log: number[] = [];
    const job = (n: number) => async () => { await tick(); log.push(n); };
    const r = await Promise.all([q.add("slider", job(1)), q.add("slider", job(2)), q.add("slider", job(3))]);
    expect(log).toEqual([1, 3]);
    expect(r).toEqual(["done", "replaced", "done"]);
  });
  test("a failing job rejects its own caller and the next one still runs", async () => {
    const q = new JobQueue();
    const bad = q.add("a", async () => { throw new Error("boom"); });
    const good = q.add("b", async () => {});
    await expect(bad).rejects.toThrow("boom");
    expect(await good).toBe("done");
  });
  test("tells whether more work is waiting, so a job can skip a needless re-read", async () => {
    const q = new JobQueue(), seen: number[] = [];
    await Promise.all([q.add("a", async () => { await tick(); seen.push(q.waiting); }), q.add("b", async () => { seen.push(q.waiting); })]);
    expect(seen).toEqual([1, 0]);
    expect(q.busy).toBe(false);
  });
});

test("idle() waits for everything that is still to be saved, failures included", async () => {
  const q = new JobQueue(), done: string[] = [];
  const slow = (name: string, fail = false) => async () => { await new Promise((r) => setTimeout(r, 5)); done.push(name); if (fail) throw new Error("x"); };
  await q.idle(); // nothing to wait for
  void q.add("a", slow("a")); q.add("b", slow("b", true)).catch(() => {}); void q.add("c", slow("c"));
  await q.idle();
  expect(done).toEqual(["a", "b", "c"]);
});
