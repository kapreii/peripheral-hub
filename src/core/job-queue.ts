interface Job { key: string; run: () => Promise<unknown>; settle: (r: "done" | "replaced") => void; fail: (e: unknown) => void }

/**
 * One device, one job at a time. Overlapping reads and writes would share a connection and lose changes.
 * A waiting job is replaced by a newer one with the same key, so dragging a slider twice saves the last value.
 */
export class JobQueue {
  private jobs: Job[] = [];
  private running = false;

  /** Jobs still to run after the current one. */
  get waiting(): number { return this.jobs.length; }
  get busy(): boolean { return this.running; }
  private resting: (() => void)[] = [];
  /** Resolves once nothing runs and nothing waits. */
  idle(): Promise<void> { return this.running ? new Promise((done) => this.resting.push(done)) : Promise.resolve(); }
  private rest() { this.running = false; for (const done of this.resting.splice(0)) done(); }

  add(key: string, run: () => Promise<unknown>): Promise<"done" | "replaced"> {
    return new Promise((settle, fail) => {
      const older = this.jobs.findIndex((j) => j.key === key);
      if (older >= 0) this.jobs.splice(older, 1)[0].settle("replaced");
      this.jobs.push({ key, run, settle, fail });
      if (!this.running) void this.drain();
    });
  }

  private async drain() {
    this.running = true;
    for (let job = this.jobs.shift(); job; job = this.jobs.shift()) {
      let failure: { error: unknown } | null = null;
      try { await job.run(); } catch (error) { failure = { error }; }
      if (this.jobs.length === 0) this.rest(); // callers see an idle queue once the last job settles
      if (failure) job.fail(failure.error); else job.settle("done");
      if (this.jobs.length === 0) return;
    }
    this.rest();
  }
}
