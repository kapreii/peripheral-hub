// The hub's own Wooting (ARM) read/write layer, built from the driver's encoders and decoders.
//
// Why not the driver's write methods: in @openmouse/keyboard-protocol 1.24.1 some writes ignore the
// active profile (per-key actuation always goes to profile 0; the RGB core write puts the raw slot in
// the flags byte, see test/wooting-driver-quirks.test.ts), an empty advanced-key profile decodes as
// "unreadable", and every read-back is a single immediate read, while some boards acknowledge a write
// before the read reflects it. Here every read is fresh and retried, every write is tagged with the
// profile it was read from, and the result is confirmed by reading again over about two seconds.
//
// The keyboard holds each setting twice: in the saved profile, and in the copy it is running. A write with the save
// flag reaches only the saved one. `commit` ends every change the way Wootility does, by loading the saved profile.
import {
  decodeWootingActuationProfile, decodeWootingAkcProfile, decodeWootingFullRapidTriggerProfile, decodeWootingReplyBody,
  decodeWootingProfileIndex, decodeWootingRapidTriggerProfileBody, decodeWootingRgbColors, decodeWootingRgbCore,
  encodeWootingRgbColorsReport, encodeWootingActuationProfileReport, encodeWootingAkcChunkReport,
  encodeWootingAkcChunks, encodeWootingAkcItem, encodeWootingAkcPayload, encodeWootingAkcProfileFromItems,
  encodeWootingKeyboardBaseReport, encodeWootingRapidTriggerProfileReport, encodeWootingRgbCore, patchWootingActuationProfile,
  patchWootingAkcProfile, patchWootingKeyboardBase, patchWootingRapidTriggerProfile, wootingReplyOk,
  type WootingAkcPayloadWrite, type WootingRapidTriggerTarget, type WootingRgbEffect,
} from "@openmouse/keyboard-protocol/wooting";
import { decodeKeyMapping, encodeKeyMapping, frameProfileOutput, keymapWritePacket } from "./keymap.ts";
import { WOOTING_NO_KEY } from "./keycodes.ts";
import { WOOTING_60HE_LAYOUT } from "./layout.ts";
import { getBytes, getVarint, protoFields, setBytes, setVarint } from "./proto.ts";
import { rgbLayersFor, tachyonMode } from "./keyboard-data.ts";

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
  /** Loads a saved profile into the running copy (Wootility `reloadProfile`). */
  reload: 0x26,
  /** The profile's save counter: Wootility reads a profile again only when it moved since last time. */
  saveCounter: 0x48,
  /** Profile slots, firmware 2.10 and newer: how many there are, add the next one, remove the last one. */
  profileCount: 0x3e, addProfile: 0x40, removeProfile: 0x3f,
  /** Switches the keyboard to a profile. */
  activate: 0x17,
  gamepadMapping: 0x28, gamepad: 0x29, outGamepadMapping: 0x12, outGamepad: 0x13,
} as const;
/** Onboard profiles a keyboard can hold (Wootility `c0`). */
export const MAX_PROFILES = 4;
/** Every new profile gets these where it starts clean: 1.5 mm, as in Wootility. */
const CLEAN_ACTUATION_MM = 1.5;
/** Selector for whatever the keyboard is running right now. */
const RUNNING = 0xffff;
/** The driver waits this long after a reload before it reads again. */
const RELOAD_MS = 100;
/** Wootility's brightness limit while Tachyon is on: `Math.round(0.7 * 255)`. */
export const TACHYON_BRIGHTNESS = 179;

const READ_TRIES = 3;
/** When to look again after a write: immediately, then up to about 2.8 s in total. */
export const CONFIRM_DELAYS = [0, 60, 150, 300, 500, 800, 1000];
const NAMES: Record<number, string> = { 0x27: "profile settings", 0x31: "actuation points", 0x32: "RGB settings", 0x34: "advanced keys", 0x3d: "Rapid Trigger settings", 0x23: "key colors", 0x24: "key colors", 0x33: "keyboard settings", 0x37: "profile name", 0x30: "key layer", 0x28: "gamepad keys", 0x29: "gamepad settings" };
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

/** The KBase fields the hub knows: actuation, Rapid Trigger on and sensitivity, Tachyon flag, tick rate, Tachyon mode. */
const BASE_FIELDS = [1, 3, 4, 5, 6, 9];
const tachyonOf = (kbase: Uint8Array) => tachyonMode((n) => getVarint(kbase, n));
/** Both places Tachyon is stored in, as Wootility writes them. A keyboard without a mode doesn't get one. */
function withTachyon(kbase: Uint8Array, on: boolean) {
  const mode = getVarint(kbase, 9), flagged = setVarint(kbase, 5, on ? 1 : 0);
  return mode === null ? flagged : setVarint(flagged, 9, on ? mode || 1 : 0);
}

/** What the keyboard is doing right now, where that isn't what its profile holds; null for what is the same. */
export interface RunningNow { tachyon: boolean | null }
export interface BaseChanges { actuationMm?: number; rapidTriggerEnabled?: boolean; rapidTriggerSensitivityMm?: number; tachyon?: boolean; tickRate?: 0 | 1 | 2 }
export interface GlobalSettings { dimMinutes: number | null; offMinutes: number | null; debounceFilter: boolean; invertNumLock: boolean }

const lightOf = (rgbCore: Uint8Array | null) => { const b = rgbCore && getBytes(rgbCore, 1); return b ? getVarint(b, 1) ?? 0 : null; };

export class WootingOps {
  constructor(readonly io: WootingIo, readonly profile: number) {}

  /** The same keyboard, another profile. */
  forProfile(slot: number) { return new WootingOps(this.io, slot); }

  // ---- saved profile and running copy

  /**
   * Runs one change, then makes the keyboard use it: moves the save counter if the change didn't, and loads the saved
   * profile into the running copy. `running` is false when the keyboard goes on running something else.
   * Unless the change is about the light's brightness (`light`), the light stays the way it is on the keyboard.
   */
  async commit(change: () => Promise<unknown>, { light = false } = {}): Promise<{ running: boolean; counter: number | null }> {
    const before = await this.saveCounter();
    try {
      if (!light) await this.keepLight();
      await change();
    } catch (e) {
      await this.reload().catch(() => {}); // half-sent lights must not stay on
      throw e;
    }
    if (before !== null && (await this.saveCounter()) === before) await this.touch();
    await this.reload();
    let running = false;
    for (const ms of CONFIRM_DELAYS) {
      if (ms) await this.io.wait(ms);
      running = (await this.runningDiffers({ light }).catch(() => ({}))) === null;
      if (running) break;
    }
    return { running, counter: await this.saveCounter() };
  }

  private async saveCounter(): Promise<number | null> {
    const reply = await this.io.query(CMD.saveCounter, this.profile & 0x1f);
    const body = reply && reply[2] === CMD.saveCounter && wootingReplyOk(reply) ? decodeWootingReplyBody(reply, CMD.saveCounter, { multiReport: true }) : null;
    return body?.length === 4 ? new DataView(body.buffer, body.byteOffset, 4).getUint32(0, true) : null;
  }
  /** Saves the profile's name block again, unchanged: the part of Wootility's save that moves the counter. */
  async touch() {
    const body = await this.body(CMD.metadata).catch(() => null);
    if (body?.length) await this.io.output(frameProfileOutput(CMD.outMetadata, { save: true, profileIndex: this.profile }, body));
  }
  // ---- profile slots

  /** Onboard profiles the keyboard holds; null on firmware that can't add or remove any (it always has four). */
  async profileCount(): Promise<number | null> {
    const reply = await this.io.query(CMD.profileCount, 0);
    const body = reply && reply[2] === CMD.profileCount && wootingReplyOk(reply) ? decodeWootingReplyBody(reply, CMD.profileCount, { multiReport: true }) : null;
    return body?.length ? body[0] : null;
  }
  private async slots(): Promise<number> {
    const count = await this.profileCount();
    if (count === null) throw new Error("This keyboard's firmware can't add or delete profiles. Version 2.10 or newer can: update it in Wootility.");
    return count;
  }
  private async accepted(command: number, slot: number) {
    const reply = await this.io.query(command, slot);
    return !!reply && reply[2] === command && wootingReplyOk(reply);
  }

  /** Switches the keyboard to a profile and makes it run that one. */
  async activate(slot: number) {
    const took = await this.accepted(CMD.activate, slot);
    await this.io.wait(RELOAD_MS);
    if (took) await this.confirm("profile", async () => (await this.activeProfile()) === slot).catch(() => {});
    if ((await this.activeProfile()) !== slot) throw new Error(`The keyboard did not switch to profile ${slot + 1}.`);
    await this.reload();
  }

  /**
   * Adds a profile behind the others and fills it completely, as Wootility does: an empty slot has no keys at all.
   * Everything is read before the slot is made, and a slot that can't be filled is removed again.
   */
  async addProfile(name: string, start: "copy" | "clean" | ProfileBackup): Promise<number> {
    if (typeof start === "object" && !validBackup(start)) throw new Error(NOT_A_BACKUP);
    const label = profileName(name), slot = await this.slots();
    if (slot >= MAX_PROFILES) throw new Error(`The keyboard holds up to ${MAX_PROFILES} profiles. Delete one first.`);
    const own = typeof start === "object" ? start.blocks : (await this.exportProfile(name)).blocks, meta = await this.body(CMD.metadata);
    if (!hasKeys(own.layers[0])) throw new Error("The keys of this profile could not be read, so nothing was copied.");
    if (!(await this.accepted(CMD.addProfile, slot)) || (await this.profileCount()) !== slot + 1) throw new Error("The keyboard did not add a profile. Nothing was changed.");
    try {
      const target = this.forProfile(slot);
      await target.writeBackup(start === "clean" ? cleanBlocks(own) : own);
      await target.writeMetadata(setBytes(meta, 1, label));
    } catch (e) {
      await this.accepted(CMD.removeProfile, slot);
      await this.reload();
      throw new Error(`The new profile could not be filled, so it was removed again. ${(e as Error).message}`);
    }
    return slot;
  }

  /**
   * Deletes a profile. The keyboard can only drop its last slot, so the profiles behind the deleted one move up first,
   * and the last slot goes only when every one of them has arrived.
   */
  async removeProfile(slot: number) {
    const count = await this.slots(), last = count - 1;
    if (count < 2) throw new Error("The last profile can't be deleted.");
    if (!Number.isInteger(slot) || slot < 0 || slot > last) throw new Error("That profile does not exist.");
    for (let to = slot; to < last; to++) {
      const from = this.forProfile(to + 1), target = this.forProfile(to);
      const meta = await from.body(CMD.metadata);
      await target.writeBackup((await from.exportProfile("")).blocks);
      await target.writeMetadata(meta);
    }
    const active = (await this.activeProfile()) ?? 0;
    await this.activate(active > slot ? active - 1 : Math.min(active, last - 1));
    if (!(await this.accepted(CMD.removeProfile, last)) || (await this.profileCount()) !== last) throw new Error("The keyboard did not delete the profile.");
  }

  private async reload() {
    await this.io.query(CMD.reload, (await this.activeProfile()) ?? this.profile);
    await this.io.wait(RELOAD_MS);
  }

  private async running(command: number): Promise<Uint8Array | null> {
    const reply = await this.io.query(command, RUNNING);
    return reply && reply[2] === command && wootingReplyOk(reply) ? decodeWootingReplyBody(reply, command, { multiReport: true }) : null;
  }
  /** Brightness the keyboard shows right now, 0 to 255, whatever its profile holds; null when it doesn't tell. */
  async runningLight(): Promise<number | null> { return lightOf(await this.running(CMD.rgbCore)); }

  /**
   * Loading the saved profile would undo a light that was turned down or off on the keyboard itself. So the profile
   * takes over the brightness the keyboard has, before anything else is saved. Tachyon's own limit is no such choice.
   */
  private async keepLight() {
    const now = await this.runningLight(), saved = lightOf(await this.body(CMD.rgbCore).catch(() => null));
    if (now === null || saved === null || now === saved || now === Math.min(saved, TACHYON_BRIGHTNESS)) return;
    await this.setRgbBrightness(now);
  }

  /**
   * What the keyboard runs when that isn't what this profile holds; null when it is, or when the board doesn't tell.
   * The light counts only after changing it (`light`): turned down on the keyboard, it is a choice and not a fault.
   * During Tachyon it never does, because the keyboard may limit it itself.
   */
  async runningDiffers({ light = false } = {}): Promise<RunningNow | null> {
    const runs = getBytes((await this.running(CMD.base)) ?? new Uint8Array(), 1);
    if (!runs) return null;
    const { kbase } = await this.readBase();
    const tachyon = tachyonOf(runs), sameTachyon = tachyon === tachyonOf(kbase);
    const now = light && tachyon === 0 ? await this.runningLight() : null;
    const sameLight = now === null || now === (lightOf(await this.body(CMD.rgbCore).catch(() => null)) ?? now);
    const sameRest = BASE_FIELDS.every((f) => f === 5 || f === 9 || (getVarint(runs, f) ?? 0) === (getVarint(kbase, f) ?? 0));
    return sameTachyon && sameLight && sameRest ? null : { tachyon: sameTachyon ? null : tachyon > 0 };
  }

  /** The other way around: saves what the keyboard is running, such as a brightness set with its own keys. */
  async keepRunning() {
    const base = getBytes((await this.running(CMD.base)) ?? new Uint8Array(), 1), light = getBytes((await this.running(CMD.rgbCore)) ?? new Uint8Array(), 1);
    if (!base) throw new Error("The keyboard did not say what it is running.");
    const { body, kbase } = await this.readBase();
    let next = kbase;
    for (const f of BASE_FIELDS) { const v = getVarint(base, f) ?? 0; if (v !== (getVarint(next, f) ?? 0)) next = setVarint(next, f, v); }
    if (next !== kbase) await this.writeBase(setBytes(body, 1, next));
    if (light) await this.setRgbBrightness(getVarint(light, 1) ?? 0);
  }

  /** Prepares the saved profile for being loaded: switching to one with Tachyon on keeps to its brightness limit. */
  async useSaved() {
    if ((await this.runningDiffers())?.tachyon === false) await this.limitLight();
  }

  /** A complete, OK reply for one read command on this profile. Throws with the reason when there is none. */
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
    if (tachyon !== undefined) edited = setBytes(edited, 1, withTachyon(getBytes(edited, 1)!, tachyon));
    await this.writeBase(edited);
  }

  /**
   * Tachyon as Wootility switches it: turning it on lowers a brighter light to the limit, and on firmware that can't
   * keep effects during Tachyon it takes them out.
   */
  async setTachyon(on: boolean, keepEffects = true) {
    if (on) await this.limitLight(keepEffects);
    await this.setBase({ tachyon: on });
  }
  private async limitLight(keepEffects = true) {
    const body = await this.body(CMD.rgbCore).catch(() => null);
    if (!body) return; // no lights to limit
    const base = getBytes(body, 1) ?? new Uint8Array();
    let next = body;
    if ((getVarint(base, 1) ?? 0) > TACHYON_BRIGHTNESS) next = setBytes(next, 1, setVarint(base, 1, TACHYON_BRIGHTNESS));
    if (!keepEffects && getBytes(body, 4)?.length) next = setBytes(next, 4, new Uint8Array());
    if (next !== body) await this.writeRgb({ core: next });
  }

  async writeBase(edited: Uint8Array) {
    const want = getBytes(edited, 1)!;
    const fields = BASE_FIELDS.filter((f) => getVarint(want, f) !== null);
    await this.io.output(encodeWootingKeyboardBaseReport(edited, { multiReport: true, save: true, profileIndex: this.profile }));
    await this.confirm("profile setting", async () => {
      const { kbase } = await this.readBase();
      return fields.every((f) => (getVarint(kbase, f) ?? 0) === getVarint(want, f));
    });
  }

  // ---- lights: core (read 0x32, write 0x16) and two color pages (read 0x23/0x24, write 0x0E/0x0F)

  /**
   * Writes the lights the way Wootility saves them: core and both color pages go to the running copy (no save flag, no
   * profile), then 0x08 stores all of it in this profile. Always the whole set, because 0x08 takes everything that is
   * running, also what was never saved. The saved profile shows the change only after 0x08.
   */
  private async writeRgb(change: { core?: Uint8Array; colors?: number[][] }) {
    const core = change.core ?? await this.body(CMD.rgbCore).catch(() => null);
    const pageOf = (command: number) => this.pageRows(command).catch(() => [] as number[][]);
    const pages = [await pageOf(CMD.colors1), await pageOf(CMD.colors2)];
    const split = pages[0].length || Math.ceil((change.colors?.length ?? 0) / 2); // a new slot may have no pages yet
    const next = change.colors ? [change.colors.slice(0, split), change.colors.slice(split)] : pages;
    const send = async (options: { save: boolean; profileIndex: number }) => {
      if (core) await this.io.output(frameProfileOutput(CMD.outRgbCore, options, core));
      for (const [i, rows] of next.entries()) if (rows.length) await this.io.output(encodeWootingRgbColorsReport((i + 1) as 1 | 2, rows, { multiReport: true, ...options }));
    };
    // Compared by meaning: a board may leave zeros out when it packs a block again.
    const meaning = (body: Uint8Array) => { const c = decodeWootingRgbCore(frameOf(CMD.rgbCore, body), { multiReport: true }); return JSON.stringify([c?.base?.brightness ?? 0, c?.layers ?? []]); };
    const stored = () => this.confirm("RGB", async () => {
      if (core && meaning(await this.body(CMD.rgbCore)) !== meaning(core)) return false;
      for (const [i, command] of [CMD.colors1, CMD.colors2].entries()) if (next[i].length && JSON.stringify(await this.pageRows(command)) !== JSON.stringify(next[i])) return false;
      return true;
    });
    await send({ save: false, profileIndex: 0 });
    await this.save(CMD.saveRgb, "RGB settings");
    await stored().catch(async () => {
      // Not how the checked boards work, but the save flag is the other way a block reaches a profile.
      await send({ save: true, profileIndex: this.profile });
      await stored();
    });
  }

  async setRgbBrightness(raw: number) {
    const body = await this.body(CMD.rgbCore);
    const base = getBytes(body, 1) ?? new Uint8Array();
    await this.writeRgb({ core: setBytes(body, 1, setVarint(base, 1, Math.max(0, Math.min(255, Math.round(raw))))) });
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
    if (!first) return this.writeRgb({ core: setBytes(body, 4, new Uint8Array()) }); // Static: no effect at all
    const layers = [{ ...first, ...options } as WootingRgbEffect, ...rest];
    const encoded = encodeWootingRgbCore({ base: core?.base ?? null, legacy: core?.legacy ?? null, layers } as Parameters<typeof encodeWootingRgbCore>[0]);
    const effects = getBytes(encoded, 4);
    if (!effects) throw new Error("Could not encode that RGB effect.");
    await this.writeRgb({ core: setBytes(body, 4, effects) });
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

  /** RGB565 colors by matrix index; other keys keep theirs. */
  async setKeyColors(colors: Record<number, number>) {
    await this.writeRgb({ colors: (await this.readColors()).map((row, r) => row.map((c, col) => colors[(r << 5) | col] ?? c)) });
  }

  /** Every key the same RGB565 colour, unlit positions included. */
  async setRgbColor(rgb565: number) {
    await this.writeRgb({ colors: (await this.readColors()).map((row) => row.map(() => rgb565)) });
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
    await this.writeMetadata(setBytes(await this.body(CMD.metadata), 1, profileName(name)));
  }
  /** Name, color and icon of the profile. */
  private async writeMetadata(body: Uint8Array) {
    const want = hex(getBytes(body, 1) ?? new Uint8Array());
    await this.io.output(frameProfileOutput(CMD.outMetadata, { save: true, profileIndex: this.profile }, body));
    await this.confirm("profile name", async () => hex(getBytes(await this.body(CMD.metadata), 1) ?? new Uint8Array()) === want);
  }

  // ---- gamepad (read 0x28 keys and 0x29 settings, write 0x12 and 0x13): only ever copied as stored

  private async readGamepad() {
    const [mapping, settings] = [await this.body(CMD.gamepadMapping).catch(() => null), await this.body(CMD.gamepad).catch(() => null)];
    return { mapping: hex(mapping ?? new Uint8Array()), settings: hex(settings ?? new Uint8Array()) };
  }
  private async writeGamepad(want: { mapping: string; settings: string }) {
    const now = await this.readGamepad();
    for (const [part, command, read] of [["mapping", CMD.outGamepadMapping, CMD.gamepadMapping], ["settings", CMD.outGamepad, CMD.gamepad]] as const) {
      if (now[part] === want[part]) continue;
      await this.io.output(frameProfileOutput(command, { save: true, profileIndex: this.profile }, unhex(want[part])));
      await this.confirm("gamepad", async () => (await this.body(read)).length > 0 === want[part].length > 0);
    }
  }

  // ---- backup: every block of the profile exactly as the keyboard stores it

  async exportProfile(name: string): Promise<ProfileBackup> {
    const layers: string[] = [];
    for (let layer = 0; layer < 4; layer++) {
      const reply = await this.io.query(CMD.keymap, (this.profile & 0x1f) | (layer << 16));
      if (reply && reply[2] === CMD.keymap && !wootingReplyOk(reply)) break; // this board has no more layers
      layers.push(hex(await this.body(CMD.keymap, layer))); // a layer that can't be read must not go missing silently
    }
    return {
      kind: BACKUP_KIND, version: 1, name,
      blocks: {
        base: hex(await this.body(CMD.base)), actuation: hex(await this.body(CMD.actuation)), rapid: hex(await this.body(CMD.rapid)),
        akc: (await this.readAkc()).combos.map((c) => hex(c.raw)), rgb: hex(await this.body(CMD.rgbCore)), colors: await this.readColors(), layers,
        gamepad: await this.readGamepad(),
      },
    };
  }

  /** @internal used by importProfile once the whole file has been checked */
  async writeBackup(b: ProfileBackup["blocks"]) {
    await this.writeBase(unhex(b.base));
    await this.writeActuation(unhex(b.actuation));
    await this.writeRapid(unhex(b.rapid));
    await this.writeRgb({ core: unhex(b.rgb), colors: b.colors });
    for (const [layer, h] of b.layers.entries()) {
      const rows = decodeKeyMapping(unhex(h))!;
      await this.io.output(keymapWritePacket({ layer, save: true, profileIndex: this.profile, rows }));
      await this.confirm("key layer", async () => hex(await this.body(CMD.keymap, layer)) === h);
    }
    await this.writeAkc(encodeWootingAkcProfileFromItems(b.akc.map(unhex)));
    if (b.gamepad) await this.writeGamepad(b.gamepad);
    await this.touch();
  }
}

const BACKUP_KIND = "peripheral-hub/wooting-60he-profile";
export interface ProfileBackup {
  kind: string; version: number; name: string;
  /** `gamepad` is missing in backups from before 0.10.1. */
  blocks: { base: string; actuation: string; rapid: string; akc: string[]; rgb: string; colors: number[][]; layers: string[]; gamepad?: { mapping: string; settings: string } };
}

/** The bytes of a profile name; throws what is wrong with it. */
function profileName(name: string): Uint8Array {
  const clean = name.trim(), bytes = new TextEncoder().encode(clean);
  if (!clean) throw new Error("Type a name for the profile.");
  if (bytes.length > PROFILE_NAME_MAX) throw new Error(`Profile names can be up to ${PROFILE_NAME_MAX} characters.`);
  return bytes;
}
const hasKeys = (layer: string | undefined) => !!layer && (decodeKeyMapping(unhex(layer)) ?? []).some((row) => row.some((c) => c !== WOOTING_NO_KEY));

/** A fresh start: factory keys, 1.5 mm, no Rapid Trigger, Tachyon or advanced keys, white light. Fn layers and gamepad stay. */
function cleanBlocks(b: ProfileBackup["blocks"]): ProfileBackup["blocks"] {
  const base = unhex(b.base), rgb = unhex(b.rgb);
  let kbase = getBytes(base, 1) ?? new Uint8Array();
  for (const [field, value] of [[1, depthRaw(CLEAN_ACTUATION_MM)], [3, 0]]) kbase = setVarint(kbase, field, value);
  kbase = withTachyon(kbase, false);
  const main = decodeKeyMapping(unhex(b.layers[0]))!.map((row) => [...row]);
  for (const k of WOOTING_60HE_LAYOUT.flat()) if (main[k.matrix >> 5]) main[k.matrix >> 5][k.matrix & 31] = k.defaultCode;
  return {
    ...b, base: hex(setBytes(base, 1, kbase)), actuation: "", rapid: "", akc: [],
    rgb: hex(setBytes(setBytes(rgb, 1, setVarint(getBytes(rgb, 1) ?? new Uint8Array(), 1, 255)), 4, new Uint8Array())),
    colors: b.colors.map((row) => row.map(() => 0xffff)),
    layers: [hex(encodeKeyMapping(main)), ...b.layers.slice(1)],
  };
}

const NOT_A_BACKUP = "That is not a keyboard profile from this hub, or it is damaged. Nothing was changed.";
/** Everything in it can be decoded, so writing it can't leave the keyboard half configured. */
export function validBackup(file: ProfileBackup): boolean {
  const isHex = (v: unknown) => typeof v === "string" && /^([0-9a-f]{2})*$/.test(v);
  try {
    const b = file?.blocks;
    if (file?.kind !== BACKUP_KIND || file.version !== 1 || !b) return false;
    if (![b.base, b.actuation, b.rapid, b.rgb, ...b.akc, ...b.layers, ...(b.gamepad ? [b.gamepad.mapping, b.gamepad.settings] : [])].every(isHex) || b.layers.length > 4) return false;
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
}
/** Checks a profile completely, then writes it to `ops`' slot. Nothing is written when any part is wrong. */
export async function importProfile(ops: WootingOps, file: ProfileBackup): Promise<void> {
  if (!validBackup(file)) throw new Error(NOT_A_BACKUP);
  await ops.writeBackup(file.blocks);
}
