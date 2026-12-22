// A pretend ARM Wooting board for the hub's read/write layer. It stores one body per (read
// command, profile), answers queries like the board (d1 da cmd 88 len16 body), and applies an
// output frame to the profile named in its flags byte. `lag` makes a write invisible for that
// many queries, like boards that acknowledge before the read reflects the write.
import type { WootingIo } from "../../src/drivers/wooting/ops.ts";

const WRITE_TO_READ: Record<number, number> = { 0x15: 0x31, 0x1d: 0x3d, 0x11: 0x27, 0x16: 0x32, 0x18: 0x34, 0x0e: 0x23, 0x0f: 0x24, 0x17: 0x33, 0x1a: 0x37 };

export class FakeWooting implements WootingIo {
  active = 0;
  lag = 0;
  /** Queries that answer nothing before the board replies normally. */
  silentQueries = 0;
  /** When true, writes are accepted but never show up. */
  ignoreWrites = false;
  store = new Map<string, Uint8Array>();
  outputs: { command: number; profile: number; save: boolean; body: Uint8Array }[] = [];
  saves: { command: number; profile: number }[] = [];
  queries: { command: number; param: number }[] = [];
  private pending: { key: string; body: Uint8Array; after: number }[] = [];
  private akcChunks: Uint8Array[] = [];

  set(command: number, profile: number, body: Uint8Array | number[]) {
    this.store.set(`${command}:${profile}`, Uint8Array.from(body));
  }
  get(command: number, profile: number) {
    return this.store.get(`${command}:${profile}`) ?? null;
  }

  async query(command: number, param: number): Promise<Uint8Array | null> {
    this.queries.push({ command, param });
    for (const p of this.pending) p.after--;
    for (const p of this.pending.filter((x) => x.after < 0)) this.store.set(p.key, p.body);
    this.pending = this.pending.filter((x) => x.after >= 0);
    if (this.silentQueries > 0) { this.silentQueries--; return null; }
    if (command === 0x0b) return Uint8Array.from([0xd1, 0xda, 0x0b, 0x88, this.active, 0, this.active]);
    const selector = param & 0xffff;
    const profile = selector === 0xffff ? this.active : selector & 0x1f;
    const body = this.get(command, command === 0x33 ? 0 : profile); // 0x33 is keyboard-wide
    if (!body) return Uint8Array.from([0xd1, 0xda, command, 0x66, 0, 0]);
    return Uint8Array.from([0xd1, 0xda, command, 0x88, body.length & 0xff, body.length >> 8, ...body]);
  }

  async output(packet: { reportId: number; data: Uint8Array }): Promise<void> {
    const d = packet.data;
    const command = d[2], flags = d[3], len = d[4] | (d[5] << 8);
    const body = d.slice(6, 6 + len);
    const profile = (flags >> 1) & 0x1f, save = (flags & 1) === 1;
    this.outputs.push({ command, profile, save, body });
    if (this.ignoreWrites) return;
    let stored = body;
    if (command === 0x18) {
      // PartialAKCProfile chunks: items (field 1) + startPoint (2) + totalItems (3); keep the items.
      this.akcChunks.push(body);
      if (!save) return;
      const items: number[] = [];
      let total = 0;
      for (const chunk of this.akcChunks) {
        let at = 0;
        while (at < chunk.length) {
          const tag = chunk[at];
          if (tag === 0x0a) { const n = chunk[at + 1]; items.push(...chunk.slice(at, at + 2 + n)); at += 2 + n; }
          else { if (tag === 0x18) total = chunk[at + 1]; at += 2; }
        }
      }
      this.akcChunks = [];
      stored = Uint8Array.from([...items, 0x18, total]);
    }
    const key = `${WRITE_TO_READ[command]}:${profile}`;
    if (this.lag > 0) this.pending.push({ key, body: stored, after: this.lag });
    else this.store.set(key, stored);
  }

  async save(command: number, profile: number): Promise<boolean> {
    this.saves.push({ command, profile });
    return true;
  }

  async wait(): Promise<void> {}
}
