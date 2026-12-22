// A pretend ARM Wooting board for the hub's read/write layer. It stores one body per (read
// command, profile), answers queries like the board (d1 da cmd 88 len16 body), and applies an
// output frame to the profile named in its flags byte. `lag` makes a write invisible for that
// many queries, like boards that acknowledge before the read reflects the write.
//
// Like the 60HE this was checked against (firmware 2.14.2), it holds every setting twice: the saved profile
// (selector 0-3) and the copy it is running (selector 0xFFFF). A write with the save flag changes only the saved
// one, an RGB write without it only the running one; 0x08 saves the running lights, 0x26 loads the saved profile.
//
// Tachyon is stored twice: a flag (KBase field 5) and, on newer firmware, a mode (field 9, 0 = off). When it loads a
// profile the board follows the mode, so "flag on, mode off" runs with Tachyon off. Read from the real 60HE.
import type { WootingIo } from "../../src/drivers/wooting/ops.ts";
import { getBytes, getVarint, setBytes, setVarint } from "../../src/drivers/wooting/proto.ts";

const WRITE_TO_READ: Record<number, number> = { 0x15: 0x31, 0x1d: 0x3d, 0x11: 0x27, 0x16: 0x32, 0x18: 0x34, 0x0e: 0x23, 0x0f: 0x24, 0x17: 0x33, 0x1a: 0x37, 0x12: 0x28, 0x13: 0x29 };

const RGB_READS = [0x32, 0x23, 0x24];
/** What the board runs after loading a block. */
function loaded(read: number, body: Uint8Array | null) {
  const kbase = read === 0x27 && body ? getBytes(body, 1) : null;
  return body && kbase && getVarint(kbase, 5) === 1 && getVarint(kbase, 9) === 0 ? setBytes(body, 1, setVarint(kbase, 5, 0)) : body;
}
/** Reads a 60HE answers for an empty slot too, with nothing in it; it refuses commands it doesn't know. */
const BLOCKS = [0x23, 0x24, 0x27, 0x28, 0x29, 0x31, 0x32, 0x34, 0x37, 0x3d];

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
  /** When true, the reload command is acknowledged but nothing is loaded. */
  ignoreReload = false;
  /** When true, 0x08 is acknowledged but does not store the running lights. */
  ignoreRgbSave = false;
  /** Goes up with every saved profile name block (0x1A); Wootility reads a profile again only when it moved. */
  counters: Record<number, number> = { 0: 97, 1: 97, 2: 97, 3: 97 };
  reloads: number[] = [];
  /**
   * How many profiles the board holds (firmware 2.10 and newer): 0x3e counts, 0x40 adds the next slot, 0x3f removes the
   * last one, and a slot without content answers with nothing. null = older firmware, which always has four.
   */
  count: number | null = null;
  /** Blocks the board will not take for a slot, to break a change half-way. */
  refuse: ((read: number, profile: number) => boolean) | null = null;
  /** Key layers: [profile][layer]. */
  layers: Uint8Array[][] = [];
  /** Boards may pack a block their own way when they store it. */
  repack: ((read: number, body: Uint8Array) => Uint8Array) | null = null;
  private live = new Map<number, Uint8Array>();
  private pending: { key: string; body: Uint8Array; after: number }[] = [];
  private show(key: string, body: Uint8Array) {
    const [read, profile, layer] = key.split(":").map(Number);
    if (read === 0x30) (this.layers[profile] ??= [])[layer] = body; else this.store.set(key, body);
  }
  private akcChunks: Uint8Array[] = [];

  set(command: number, profile: number, body: Uint8Array | number[]) {
    this.store.set(`${command}:${profile}`, Uint8Array.from(body));
  }
  get(command: number, profile: number) {
    return this.store.get(`${command}:${profile}`) ?? null;
  }

  /** What the keyboard is doing right now, whatever its profile holds. */
  running(command: number) {
    return this.live.get(command) ?? loaded(command, this.get(command, this.active));
  }
  /** Changes only the running copy, like the brightness and Tachyon keys on the keyboard itself. */
  run(command: number, body: Uint8Array | number[]) {
    this.live.set(command, Uint8Array.from(body));
  }

  async query(command: number, param: number): Promise<Uint8Array | null> {
    this.queries.push({ command, param });
    for (const p of this.pending) p.after--;
    for (const p of this.pending.filter((x) => x.after < 0)) this.show(p.key, p.body);
    this.pending = this.pending.filter((x) => x.after >= 0);
    if (this.silentQueries > 0) { this.silentQueries--; return null; }
    if (command === 0x0b) return Uint8Array.from([0xd1, 0xda, 0x0b, 0x88, this.active, 0, this.active]);
    const selector = param & 0xffff;
    if (command === 0x26) {
      this.reloads.push(selector);
      if (!this.ignoreReload) {
        for (const p of this.pending) this.show(p.key, p.body);
        this.pending = []; this.live.clear();
      }
      return Uint8Array.from([0xd1, 0xda, command, 0x88, 0, 0]);
    }
    const ok = (...body: number[]) => Uint8Array.from([0xd1, 0xda, command, 0x88, body.length, 0, ...body]);
    const no = Uint8Array.from([0xd1, 0xda, command, 0x66, 0, 0]);
    if (command === 0x17) {
      if (selector >= (this.count ?? 4)) return no;
      // What was running goes on until the reload.
      if (selector !== this.active) for (const key of [...this.store.keys()]) { const [read, p] = key.split(":").map(Number); if (p === this.active && !this.live.has(read) && read !== 0x33) this.live.set(read, loaded(read, this.store.get(key)!)!); }
      this.active = selector;
      return ok();
    }
    if (command === 0x3e) return this.count === null ? no : ok(this.count);
    if (command === 0x40) {
      if (this.count === null || selector !== this.count || this.count >= 4) return no;
      this.count++;
      return ok();
    }
    if (command === 0x3f) {
      if (this.count === null || selector !== this.count - 1 || this.count < 2) return no;
      this.count--;
      for (const key of [...this.store.keys()]) if (key.endsWith(`:${selector}`)) this.store.delete(key);
      delete this.layers[selector];
      return ok();
    }
    if (command === 0x30) {
      const body = this.layers[selector === 0xffff ? this.active : selector & 0x1f]?.[(param >>> 16) & 0xff] ?? (this.count === null && !this.layers.length ? null : new Uint8Array());
      return body ? Uint8Array.from([0xd1, 0xda, command, 0x88, body.length & 0xff, body.length >> 8, ...body]) : no;
    }
    if (command === 0x48 && selector !== 0xffff) return Uint8Array.from([0xd1, 0xda, command, 0x88, 4, 0, this.counters[selector & 0x1f], 0, 0, 0]);
    const profile = selector === 0xffff ? this.active : selector & 0x1f;
    const body = command === 0x33 ? this.get(command, 0) : selector === 0xffff ? this.running(command) : this.get(command, profile); // 0x33 is keyboard-wide
    if (!body) return this.count !== null && BLOCKS.includes(command) ? ok() : no;
    return Uint8Array.from([0xd1, 0xda, command, 0x88, body.length & 0xff, body.length >> 8, ...body]);
  }

  async output(packet: { reportId: number; data: Uint8Array }): Promise<void> {
    const d = packet.data;
    const command = d[2], flags = d[3], at = command === 0x14 ? 7 : 4, len = d[at] | (d[at + 1] << 8);
    const body = d.slice(at + 2, at + 2 + len);
    const profile = (flags >> 1) & 0x1f, save = (flags & 1) === 1;
    this.outputs.push({ command, profile, save, body });
    if (this.ignoreWrites || this.refuse?.(WRITE_TO_READ[command] ?? 0x30, profile) || (this.count !== null && profile >= this.count)) return;
    if (command === 0x14) {
      const key = `48:${profile}:${d[4]}`;
      if (this.lag > 0) this.pending.push({ key, body, after: this.lag }); else this.show(key, body);
      return;
    }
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
    const read = WRITE_TO_READ[command];
    if (RGB_READS.includes(read) && !save) return void this.live.set(read, stored);
    if (command === 0x1a && save) this.counters[profile]++;
    this.keep(read, profile, stored);
  }
  /** Stores a block; what the keyboard runs stays as it was. */
  private keep(read: number, profile: number, sent: Uint8Array) {
    const body = this.repack?.(read, sent) ?? sent;
    const old = this.get(read, profile);
    if (profile === this.active && old && !this.live.has(read) && read !== 0x33) this.live.set(read, loaded(read, old)!);
    const key = `${read}:${profile}`;
    if (this.lag > 0) this.pending.push({ key, body, after: this.lag });
    else this.store.set(key, body);
  }

  async save(command: number, profile: number): Promise<boolean> {
    this.saves.push({ command, profile });
    if (command === 0x08 && !this.ignoreRgbSave) for (const read of RGB_READS) { const lit = this.live.get(read); if (lit) this.keep(read, profile, lit); }
    return true;
  }

  async wait(): Promise<void> {}
}
