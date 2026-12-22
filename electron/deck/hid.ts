// The way to a Stream Deck: node-hid underneath, the open library @elgato-stream-deck/core for what is said.
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { findModelByUsb, getDriver, type HIDDevice, type HIDDeviceEvents, type StreamDeck } from "@elgato-stream-deck/core";
import { EventEmitter } from "eventemitter3";
import type { FoundDeck } from "./service.ts";

type Hid = typeof import("node-hid");
const nodeHid = () => createRequire(import.meta.url)("node-hid") as Hid;

interface Raw { vendorId: number; productId: number; path?: string; serialNumber?: string; interface: number; usagePage?: number; usage?: number }
/** One entry per deck. Its id is made from the serial number, so two of the same model keep their own pages, without the number itself being stored. */
export function decksIn(all: readonly Raw[]): FoundDeck[] {
  const out = new Map<string, FoundDeck>();
  for (const d of all) {
    const m = findModelByUsb(d.vendorId, d.productId); if (!m || !d.path || (d.vendorId !== 0x0fd9 && d.usagePage !== undefined && d.usagePage < 0xff00)) continue;
    const id = `${d.productId.toString(16).padStart(4, "0")}-${createHash("sha256").update(d.serialNumber ?? "").digest("hex").slice(0, 10)}`; if (!out.has(id)) out.set(id, { id, vendorId: d.vendorId, productId: d.productId, path: d.path });
  }
  return [...out.values()];
}
export const findDecks = async (): Promise<FoundDeck[]> => decksIn(await nodeHid().devicesAsync() as Raw[]);

type Async = Awaited<ReturnType<Hid["HIDAsync"]["open"]>>;
class DeckHid extends EventEmitter<HIDDeviceEvents> implements HIDDevice {
  private busy: Promise<unknown> = Promise.resolve();
  constructor(private readonly device: Async, private readonly found: FoundDeck) {
    super(); device.on("error", (e: unknown) => this.emit("error", e)); device.on("data", (d: Buffer) => { if (d[0] === 1) this.emit("input", d.subarray(1)); });
  }
  private queue<T>(run: () => Promise<T>): Promise<T> { const next = this.busy.then(run, run); this.busy = next.catch(() => {}); return next; }
  async close() { await this.device.close(); }
  // Some decks lose reports that come too close together on Windows.
  sendFeatureReport(d: Uint8Array) { return this.queue(async () => { await this.device.sendFeatureReport(Buffer.from(d)); await new Promise((r) => setTimeout(r, 1)); }); }
  async getFeatureReport(id: number, length: number) { return this.device.getFeatureReport(id, length); }
  sendReports(all: Uint8Array[]) { return this.queue(async () => { for (const d of all) await this.device.write(Buffer.from(d)); }); }
  async getDeviceInfo() { const { path, vendorId, productId } = this.found; return { path, vendorId, productId }; }
  async getChildDeviceInfo() { return null; }
}
export async function openDeck(found: FoundDeck, toJpeg: (rgba: Uint8Array, width: number, height: number) => Uint8Array): Promise<StreamDeck> {
  const m = findModelByUsb(found.vendorId, found.productId), driver = m && getDriver(m.id); if (!driver) throw new Error("unknown model");
  const device = await nodeHid().HIDAsync.open(found.path, { nonExclusive: true });
  try { return await driver(new DeckHid(device, found), { encodeJPEG: async (b, w, h) => toJpeg(b, w, h) }); } catch (e) { await device.close(); throw e; }
}
