import { openAnalog, type KeyDepth } from "./analog.ts";

export interface StreamSource { device: HIDDevice; version: 1 | 2 }

/**
 * The keyboard's key-travel stream, open only while a screen shows it. An open connection makes Windows hand
 * over every movement of every key, so when nobody is looking it is closed, not just ignored.
 */
export class LiveStream {
  private now: { device: HIDDevice; stop: () => void; keep: boolean } | null = null;
  private last: Promise<void> = Promise.resolve();

  constructor(private readonly onKeys: (keys: KeyDepth[]) => void, private readonly onLost: () => void) {}

  /** What should be open now; null for nothing. `settings` is the settings' own connection, which is never closed here. */
  show(source: StreamSource | null, settings: HIDDevice | null = null): Promise<void> {
    const turn = this.last.then(() => this.change(source, settings));
    this.last = turn.catch(() => {});
    return turn;
  }

  private async change(source: StreamSource | null, settings: HIDDevice | null) {
    if (this.now && this.now.device === source?.device && this.now.device.opened) return;
    if (this.now) {
      const { device, stop, keep } = this.now;
      this.now = null;
      stop();
      if (!keep && device.opened) await device.close().catch(() => {});
      this.onLost();
    }
    if (source) this.now = { device: source.device, stop: await openAnalog(source, this.onKeys), keep: source.device === settings };
  }
}
