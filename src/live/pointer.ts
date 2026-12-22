/** How often the mouse reports, from the time stamps of raw pointer events. */
export class ReportRate {
  private at: number[] = [];
  private static WINDOW = 250;
  add(ms: number) {
    this.at.push(ms);
    if (this.at.length > 4000) this.at.splice(0, 2000);
  }
  /** Reports per second over the last quarter second, or null while the mouse rests. */
  hz(now: number): number | null {
    const from = now - ReportRate.WINDOW;
    const keep = this.at.findIndex((t) => t >= from);
    this.at.splice(0, keep < 0 ? this.at.length : keep);
    const n = this.at.length;
    if (n < 8) return null;
    const span = this.at[n - 1] - this.at[0];
    return span > 0 ? ((n - 1) / span) * 1000 : null;
  }
}
