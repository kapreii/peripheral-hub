// The hub's own Wooting (ARM) read/write layer, built from the driver's encoders and decoders.
//
// Why not the driver's write methods: in @openmouse/keyboard-protocol 1.24.1 some writes ignore the
// active profile (per-key actuation always goes to profile 0; the RGB core write puts the raw slot in
// the flags byte, see test/wooting-driver-quirks.test.ts), an empty advanced-key profile decodes as
// "unreadable", and every read-back is a single immediate read, while some boards acknowledge a write
// before the read reflects it. Here every read is fresh and retried, every write is tagged with the
// profile it was read from, and the result is confirmed by reading again over about two seconds.
import {
  decodeWootingActuationProfile, decodeWootingAkcProfile, decodeWootingFullRapidTriggerProfile, decodeWootingReplyBody,
  decodeWootingProfileIndex, decodeWootingRapidTriggerProfileBody, decodeWootingRgbColors, decodeWootingRgbCore,
  encodeWootingRgbColorsReport, encodeWootingActuationProfileReport, encodeWootingAkcChunkReport,
  encodeWootingAkcChunks, encodeWootingAkcItem, encodeWootingAkcPayload, encodeWootingAkcProfileFromItems,
  encodeWootingKeyboardBaseReport, encodeWootingRapidTriggerProfileReport, encodeWootingRgbCore, patchWootingActuationProfile,
  patchWootingAkcProfile, patchWootingKeyboardBase, patchWootingRapidTriggerProfile, wootingReplyOk,
  type WootingAkcPayloadWrite, type WootingRapidTriggerTarget, type WootingRgbEffect,
} from "@openmouse/keyboard-protocol/wooting";
import { decodeKeyMapping, frameProfileOutput, keymapWritePacket } from "./keymap.ts";
import { getBytes, getVarint, protoFields, setBytes, setVarint } from "./proto.ts";
import { rgbLayersFor } from "./keyboard-data.ts";

export interface WootingIo {
  /** Feature command with Wootility's parameter `selector | param1 << 16 | param2 << 24`; the raw reply or null. */
  query(command: number, param: number): Promise<Uint8Array | null>;
  output(packet: { reportId: number; data: Uint8Array }): Promise<void>;
  /** A flash save command (0x08 RGB, 0x35 advanced keys) for one profile; true when the board accepts it. */
  save(command: number, profile: number): Promise<boolean>;
  wait(ms: number): Promise<void>;
}

export const CMD = {
  activeProfile: 0x0b, base: 0x27, actuation: 0x31, rgbCore: 0x32, akc: 0x34, rapid: 0x3d, colors1: 0x23, colors2: 0x24,
  global: 0x33, metadata: 0x37, keymap: 0x30,
  outGlobal: 0x17, outMetadata: 0x1a,
  saveRgb: 0x08, saveAkc: 0x35, outRgbCore: 0x16,
} as const;

const READ_TRIES = 3;
/** When to look again after a write: immediately, then up to about 2.8 s in total. */
export const CONFIRM_DELAYS = [0, 60, 150, 300, 500, 800, 1000];
const NAMES: Record<number, string> = { 0x27: "profile settings", 0x31: "actuation points", 0x32: "RGB settings", 0x34: "advanced keys", 0x3d: "Rapid Trigger settings", 0x23: "key colors", 0x24: "key colors", 0x33: "keyboard settings", 0x37: "profile name", 0x30: "key layer" };
/** Depths are 14-bit: 4.0 mm is stored as 16383 steps, because 16384 spills into the flag bits (Wootility: `Zg`). */
export const FULL_TRAVEL_MM = 16383 / 4096;
export const storableMm = (mm: number) => Math.min(mm, FULL_TRAVEL_MM);
/** The same depth as Wootility stores it, for fields the driver takes raw. */
export const depthRaw = (mm: number) => 16384 + Math.min(16383, Math.round(mm * 4096));
const unhex = (h: string) => Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16));
/** Longest profile name Wootility accepts. */
export const PROFILE_NAME_MAX = 30;

const frameOf = (command: number, body: Uint8Array) =>
  Uint8Array.from([0xd1, 0xda, command, 0x88, body.length & 0xff, body.length >> 8, ...body]);
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");

export interface BaseChanges { actuationMm?: number; rapidTriggerEnabled?: boolean; rapidTriggerSensitivityMm?: number; tachyon?: boolean; tickRate?: 0 | 1 | 2 }
export interface GlobalSettings { dimMinutes: number | null; offMinutes: number | null; debounceFilter: boolean; invertNumLock: boolean }

export class WootingOps {
  constructor(readonly io: WootingIo, readonly profile: number) {}

  /** A complete, OK reply for one read command on this profile. Throws with the reason when there is none. */
  /** The same keyboard, another profile. */
  forProfile(slot: number) { return new WootingOps(this.io, slot); }

  async reply(command: number, param1 = 0): Promise<Uint8Array> {
    const param = (this.profile & 0x1f) | ((param1 & 0xff) << 16);
    let last: Uint8Array | null = null;
    for (let i = 0; i < READ_TRIES; i++) {
      if (i) await this.io.wait(40 * i);
      last = await this.io.query(command, param);
      if (!last || last[2] !== command) continue;
      if (!wootingReplyOk(last)) break; // the board answered "not supported": retrying won't change that
      if (decodeWootingReplyBody(last, command, { multiReport: true })) return last;
    }
    const what = NAMES[command] ?? `command 0x${command.toString(16)}`;
    const why = !last ? "the keyboard did not answer" : !wootingReplyOk(last) ? `the keyboard answered status 0x${(last[3] ?? 0).toString(16)}` : "the reply was incomplete";
    throw new Error(`The ${what} could not be read from profile ${this.profile + 1}: ${why}.`);
  }
  private async body(command: number, param1 = 0) {
    return decodeWootingReplyBody(await this.reply(command, param1), command, { multiReport: true })!;
  }

  /** Re-reads until `check` passes; throws when the keyboard never shows the change. */
  private async confirm(what: string, check: () => Promise<boolean>) {
    for (const ms of CONFIRM_DELAYS) {
      if (ms) await this.io.wait(ms);
      if (await check().catch(() => false)) return;
    }
    throw new Error(`The keyboard did not take the ${what} change: it still reads the old value.`);
  }
  private async save(command: number, what: string) {
    if (!(await this.io.save(command, this.profile))) throw new Error(`The keyboard refused to save the ${what}.`);
  }

  /** The profile the keyboard is on right now, which its own Fn keys can change; null when it doesn't say. */
  async activeProfile(): Promise<number | null> {
    const reply = await this.io.query(CMD.activeProfile, 0);
    return reply && reply[2] === CMD.activeProfile ? decodeWootingProfileIndex(reply)?.active ?? null : null;
  }

  // ---- advanced keys (read 0x34, write 0x18 chunks, save 0x35)

  async readAkc() {
    const first = await this.reply(CMD.akc);
    const body = decodeWootingReplyBody(first, CMD.akc, { multiReport: true })!;
    const items = protoFields(body).filter((f) => f.field === 1 && f.bytes);
    // An OK reply without items is an empty profile; newer firmware sends just the count trailer.
    if (!items.length) return { combos: [] as NonNullable<ReturnType<typeof decodeWootingAkcProfile>>["combos"], raw: body };
    const decoded = decodeWootingAkcProfile(first);
    if (!decoded) throw new Error("The advanced keys could not be decoded.");
    const combos = [...decoded.combos];
    const total = getVarint(body, 3) ?? combos.length;
    while (combos.length < total) {
      const chunk = decodeWootingAkcProfile(await this.reply(CMD.akc, combos.length));
      if (!chunk?.combos.length) throw new Error("The keyboard stopped sending advanced keys part-way.");
      combos.push(...chunk.combos);
    }
    return { combos, raw: body };
  }

  async editAkc(keyIndex: number, layer: number, binding: WootingAkcPayloadWrite | null) {
    const current = await this.readAkc();
    const original = encodeWootingAkcProfileFromItems(current.combos.map((c) => c.raw));
    const item = binding
      ? encodeWootingAkcItem({ keyIndex, layer, kind: binding.kind, payload: encodeWootingAkcPayload(binding) })
      : null;
    const edited = patchWootingAkcProfile(original, keyIndex, layer, item);
    await this.writeAkc(edited);
  }

  /** Writes a complete advanced-key message in chunks, saves it, and confirms every item. */
  async writeAkc(edited: Uint8Array) {
    const signature = (raws: Uint8Array[]) => raws.map(hex).sort().join("|");
    const expected = signature(protoFields(edited).filter((f) => f.field === 1 && f.bytes).map((f) => f.bytes!));
    const chunks = encodeWootingAkcChunks(edited);
    for (let i = 0; i < chunks.length; i++) {
      await this.io.output(encodeWootingAkcChunkReport(chunks[i], { multiReport: true, save: i === chunks.length - 1, profileIndex: this.profile }));
    }
    await this.save(CMD.saveAkc, "advanced keys");
    await this.confirm("advanced key", async () => signature((await this.readAkc()).combos.map((c) => c.raw)) === expected);
  }

  // ---- per-key actuation (read 0x31, write 0x15)

  async readActuation() {
    const decoded = decodeWootingActuationProfile(await this.reply(CMD.actuation), { multiReport: true });
    if (!decoded) throw new Error("The actuation points could not be decoded.");
    return decoded;
  }

  async setActuation(keys: readonly number[], mm: number | null) {
    if (!keys.length) throw new Error("Select one or more keys first.");
    let edited = (await this.readActuation()).raw;
    for (const key of keys) edited = patchWootingActuationProfile(edited, key, mm === null ? null : storableMm(mm));
    await this.writeActuation(edited);
  }

  async writeActuation(edited: Uint8Array) {
    const describe = (p: { overrides: { key: number; actuationRaw: number }[] }) => p.overrides.map((o) => `${o.key}:${o.actuationRaw}`).sort().join(",");
    const expected = describe(decodeWootingActuationProfile(frameOf(CMD.actuation, edited), { multiReport: true })!);
    await this.io.output(encodeWootingActuationProfileReport(edited, { multiReport: true, save: true, profileIndex: this.profile }));
    await this.confirm("actuation", async () => describe(await this.readActuation()) === expected);
  }

  // ---- per-key Rapid Trigger (read 0x3D, write 0x1D)

  async readRapid() {
    const decoded = decodeWootingFullRapidTriggerProfile(await this.reply(CMD.rapid));
    if (!decoded) throw new Error("The Rapid Trigger settings could not be decoded.");
    return decoded;
  }

  async setRapid(keys: readonly number[], target: WootingRapidTriggerTarget | null) {
    if (!keys.length) throw new Error("Select one or more keys first.");
    const depth = target && "sensitivityMm" in target
      ? { ...target, sensitivityMm: storableMm(target.sensitivityMm!), ...(target.secondarySensitivityMm ? { secondarySensitivityMm: storableMm(target.secondarySensitivityMm) } : {}) }
      : target;
    await this.writeRapid(patchWootingRapidTriggerProfile((await this.readRapid()).raw, [...keys], depth));
  }

  async writeRapid(edited: Uint8Array) {
    const describe = (groups: ReturnType<typeof decodeWootingRapidTriggerProfileBody>) => {
      const out: string[] = [];
      for (const g of groups) {
        const v = g.config ? `c${g.config.primarySensitivityRaw}:${g.config.secondarySensitivityRaw ?? "-"}:${Number(g.config.continuousMode ?? 0)}` : `e${g.enabled}`;
        for (const k of g.keys) out.push(`${k}=${v}`);
      }
      return out.sort().join(",");
    };
    const expected = describe(decodeWootingRapidTriggerProfileBody(edited));
    await this.io.output(encodeWootingRapidTriggerProfileReport(edited, { multiReport: true, save: true, profileIndex: this.profile }));
    await this.confirm("Rapid Trigger", async () => describe((await this.readRapid()).groups) === expected);
  }

  // ---- profile base: default actuation, default Rapid Trigger, Tachyon (read 0x27, write 0x11)

  async readBase() {
    const body = await this.body(CMD.base);
    const kbase = getBytes(body, 1);
    if (!kbase) throw new Error("The profile settings could not be decoded.");
    return { body, kbase };
  }

  async setBase(changes: BaseChanges) {
    const { body } = await this.readBase();
    const { tachyon, tickRate, ...analog } = changes;
    if (analog.actuationMm !== undefined) analog.actuationMm = storableMm(analog.actuationMm);
    if (analog.rapidTriggerSensitivityMm !== undefined) analog.rapidTriggerSensitivityMm = storableMm(analog.rapidTriggerSensitivityMm);
    let edited = Object.keys(analog).length ? patchWootingKeyboardBase(body, analog) : body;
    // Field 6 = tick rate of DKS and Mod Tap: 0 as fast as possible, 1 60 Hz, 2 30 Hz (Wootility DKSTickRate).
    if (tickRate !== undefined) edited = setBytes(edited, 1, setVarint(getBytes(edited, 1)!, 6, tickRate));
    // KBase field 5 is Wootility's `tachyonModeEnabled` (bool).
    if (tachyon !== undefined) edited = setBytes(edited, 1, setVarint(getBytes(edited, 1)!, 5, tachyon ? 1 : 0));
    await this.writeBase(edited);
  }

  async writeBase(edited: Uint8Array) {
    const want = getBytes(edited, 1)!;
    const fields = [1, 3, 4, 5, 6].filter((f) => getVarint(want, f) !== null);
    await this.io.output(encodeWootingKeyboardBaseReport(edited, { multiReport: true, save: true, profileIndex: this.profile }));
    await this.confirm("profile setting", async () => {
      const { kbase } = await this.readBase();
      return fields.every((f) => (getVarint(kbase, f) ?? 0) === getVarint(want, f));
    });
  }

  // ---- RGB core (read 0x32, write 0x16 without the save flag, then save 0x08)

  private async writeRgbCore(edited: Uint8Array, changedField: number) {
    await this.io.output(frameProfileOutput(CMD.outRgbCore, { save: false, profileIndex: this.profile }, edited));
    const want = hex(getBytes(edited, changedField) ?? new Uint8Array());
    await this.confirm("RGB", async () => hex(getBytes(await this.body(CMD.rgbCore), changedField) ?? new Uint8Array()) === want);
    await this.save(CMD.saveRgb, "RGB settings");
  }

  async setRgbBrightness(raw: number) {
    const body = await this.body(CMD.rgbCore);
    const base = getBytes(body, 1) ?? new Uint8Array();
    await this.writeRgbCore(setBytes(body, 1, setVarint(base, 1, Math.max(0, Math.min(255, Math.round(raw))))), 1);
  }

  /** The first effect layer with its options, or null when there is none. */
  async readRgbLayer(): Promise<WootingRgbEffect | null> {
    return decodeWootingRgbCore(await this.reply(CMD.rgbCore), { multiReport: true })?.layers?.[0] ?? null;
  }

  async setRgbEffect(effect: string, options: Record<string, number | boolean> = {}) {
    const reply = await this.reply(CMD.rgbCore);
    const body = decodeWootingReplyBody(reply, CMD.rgbCore, { multiReport: true })!;
    const core = decodeWootingRgbCore(reply, { multiReport: true });
    const [first, ...rest] = rgbLayersFor(effect);
    const layers = [{ ...first, ...options } as WootingRgbEffect, ...rest];
    const encoded = encodeWootingRgbCore({ base: core?.base ?? null, legacy: core?.legacy ?? null, layers } as Parameters<typeof encodeWootingRgbCore>[0]);
    const effects = getBytes(encoded, 4);
    if (!effects) throw new Error("Could not encode that RGB effect.");
    await this.writeRgbCore(setBytes(body, 4, effects), 4);
  }

  /** The RGB565 colour most lit positions use, or null when every position is dark. */
  async readRgbColor(): Promise<number | null> {
    const count = new Map<number, number>();
    for (const command of [CMD.colors1, CMD.colors2]) {
      const page = decodeWootingRgbColors(await this.reply(command), { multiReport: true });
      for (const c of page?.rows.flat() ?? []) if (c) count.set(c, (count.get(c) ?? 0) + 1);
    }
    return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  }

  /** The 6 x 21 color grid: the same row and column as the key matrix (Wootility's CHANGE_SINGLE_COLOR_GRID index). */
  async readColors(): Promise<number[][]> {
    const rows: number[][] = [];
    for (const command of [CMD.colors1, CMD.colors2]) {
      const page = decodeWootingRgbColors(await this.reply(command), { multiReport: true });
      if (!page) throw new Error("The key colors could not be decoded.");
      rows.push(...page.rows);
    }
    return rows;
  }

  /** RGB565 colors by matrix index; other keys keep theirs, and a page without changes is not written. */
  async setKeyColors(colors: Record<number, number>) {
    const rows = await this.readColors();
    const next = rows.map((row, r) => row.map((c, col) => colors[(r << 5) | col] ?? c));
    await this.writeColors(next, rows);
  }

  /** Every key the same RGB565 colour, unlit positions included. */
  async setRgbColor(rgb565: number) {
    const rows = await this.readColors();
    await this.writeColors(rows.map((row) => row.map(() => rgb565)), null);
  }

  private async writeColors(next: number[][], current: number[][] | null) {
    const firstPage = (await this.pageRows(CMD.colors1)).length;
    const pages = [[1, CMD.colors1, 0, firstPage], [2, CMD.colors2, firstPage, next.length]] as const;
    for (const [part, command, from, to] of pages) {
      const rows = next.slice(from, to), want = JSON.stringify(rows);
      if (current && JSON.stringify(current.slice(from, to)) === want) continue;
      await this.io.output(encodeWootingRgbColorsReport(part, rows, { multiReport: true, save: true, profileIndex: this.profile }));
      await this.confirm("color", async () => JSON.stringify(await this.pageRows(command)) === want);
    }
    await this.save(CMD.saveRgb, "RGB settings");
  }
  private async pageRows(command: number) {
    return decodeWootingRgbColors(await this.reply(command), { multiReport: true })?.rows ?? [];
  }

  // ---- keyboard-wide settings (read 0x33, write 0x17) and the profile's name (read 0x37, write 0x1A)

  private async globalBody() {
    const reply = await this.io.query(CMD.global, 0);
    const body = reply && wootingReplyOk(reply) ? decodeWootingReplyBody(reply, CMD.global, { multiReport: true }) : null;
    if (!body) throw new Error("The keyboard settings could not be read.");
    return body;
  }
  async readGlobal(): Promise<GlobalSettings> {
    const body = await this.globalBody(), sleep = getBytes(body, 1) ?? new Uint8Array();
    return { dimMinutes: getVarint(sleep, 1), offMinutes: getVarint(sleep, 2), debounceFilter: getVarint(body, 3) === 1, invertNumLock: getVarint(body, 2) === 1 };
  }
  async setGlobal(c: Partial<GlobalSettings>) {
    let body = await this.globalBody();
    let sleep = getBytes(body, 1) ?? new Uint8Array();
    for (const [field, v] of [[1, c.dimMinutes], [2, c.offMinutes]] as const) if (v !== undefined && v !== null) sleep = setVarint(sleep, field, v);
    if (c.dimMinutes !== undefined || c.offMinutes !== undefined) body = setBytes(body, 1, sleep);
    if (c.invertNumLock !== undefined) body = setVarint(body, 2, Number(c.invertNumLock));
    if (c.debounceFilter !== undefined) body = setVarint(body, 3, Number(c.debounceFilter));
    await this.io.output(frameProfileOutput(CMD.outGlobal, { save: true, profileIndex: 0 }, body));
    const want = JSON.stringify(c);
    await this.confirm("keyboard setting", async () => {
      const now = await this.readGlobal();
      return JSON.stringify(Object.fromEntries(Object.keys(c).map((k) => [k, now[k as keyof GlobalSettings]]))) === want;
    });
  }

  async rename(name: string) {
    const clean = name.trim(), bytes = new TextEncoder().encode(clean);
    if (!clean) throw new Error("Type a name for the profile.");
    if (bytes.length > PROFILE_NAME_MAX) throw new Error(`Profile names can be up to ${PROFILE_NAME_MAX} characters.`);
    const body = await this.body(CMD.metadata);
    await this.io.output(frameProfileOutput(CMD.outMetadata, { save: true, profileIndex: this.profile }, setBytes(body, 1, bytes)));
    await this.confirm("profile name", async () => hex(getBytes(await this.body(CMD.metadata), 1) ?? new Uint8Array()) === hex(bytes));
  }

  // ---- backup: every block of the profile exactly as the keyboard stores it

  async exportProfile(name: string): Promise<ProfileBackup> {
    const layers: string[] = [];
    for (let layer = 0; layer < 4; layer++) {
      const body = await this.body(CMD.keymap, layer).catch(() => null);
      if (!body) break;
      layers.push(hex(body));
    }
    return {
      kind: BACKUP_KIND, version: 1, name,
      blocks: {
        base: hex(await this.body(CMD.base)), actuation: hex(await this.body(CMD.actuation)), rapid: hex(await this.body(CMD.rapid)),
        akc: (await this.readAkc()).combos.map((c) => hex(c.raw)), rgb: hex(await this.body(CMD.rgbCore)), colors: await this.readColors(), layers,
      },
    };
  }

  /** @internal used by importProfile once the whole file has been checked */
  async writeBackup(b: ProfileBackup["blocks"]) {
    await this.writeBase(unhex(b.base));
    await this.writeActuation(unhex(b.actuation));
    await this.writeRapid(unhex(b.rapid));
    await this.writeRgbCore(setBytes(unhex(b.rgb), 1, getBytes(unhex(b.rgb), 1) ?? new Uint8Array()), 1);
    await this.writeColors(b.colors, null);
    for (const [layer, h] of b.layers.entries()) {
      const rows = decodeKeyMapping(unhex(h))!;
      await this.io.output(keymapWritePacket({ layer, save: true, profileIndex: this.profile, rows }));
      await this.confirm("key layer", async () => hex(await this.body(CMD.keymap, layer)) === h);
    }
    await this.writeAkc(encodeWootingAkcProfileFromItems(b.akc.map(unhex)));
  }
}

const BACKUP_KIND = "peripheral-hub/wooting-60he-profile";
export interface ProfileBackup {
  kind: string; version: number; name: string;
  blocks: { base: string; actuation: string; rapid: string; akc: string[]; rgb: string; colors: number[][]; layers: string[] };
}

/** Checks a backup completely, then writes it to `ops`' profile. Nothing is written when any part is wrong. */
export async function importProfile(ops: WootingOps, file: ProfileBackup): Promise<void> {
  const isHex = (v: unknown) => typeof v === "string" && /^([0-9a-f]{2})*$/.test(v);
  const ok = (() => {
    try {
      const b = file?.blocks;
      if (file?.kind !== BACKUP_KIND || file.version !== 1 || !b) return false;
      if (![b.base, b.actuation, b.rapid, b.rgb, ...b.akc, ...b.layers].every(isHex) || b.layers.length > 4) return false;
      const colors = b.colors.length === 6 && b.colors.every((r) => r.length <= 21 && r.every((c) => Number.isInteger(c) && c >= 0 && c <= 0xffff));
      const kbase = getBytes(unhex(b.base), 1);
      for (const item of b.akc) protoFields(unhex(item));
      protoFields(unhex(b.rgb));
      protoFields(unhex(b.actuation));
      return colors && !!kbase && getVarint(kbase, 1) !== null
        && !!decodeWootingActuationProfile(frameOf(CMD.actuation, unhex(b.actuation)), { multiReport: true })
        && !!decodeWootingRapidTriggerProfileBody(unhex(b.rapid))
        && b.layers.every((l) => decodeKeyMapping(unhex(l)) !== null);
    } catch { return false; }
  })();
  if (!ok) throw new Error("That file is not a keyboard profile backup from this hub, or it is damaged. Nothing was changed.");
  await ops.writeBackup(file.blocks);
}
