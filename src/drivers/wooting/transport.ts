import { decodeWootingReplyBody, encodeWootingCommand, encodeWootingSaveCommand, wootingReplyOk } from "@openmouse/keyboard-protocol/wooting";
import type { WootingIo } from "./ops.ts";
import type { KeymapTransport } from "./remap.ts";
import { KEYMAP_READ } from "./keymap.ts";

/**
 * The parts of WootingHidClient the remap path uses. They are internal in the
 * driver (TypeScript-private), so this adapter pins @openmouse/keyboard-protocol
 * 1.24.1 and goes through the driver's own command lock to keep replies apart.
 */
interface DriverInternals {
  commandLock: Promise<unknown>;
  probeRawCommand(buffer: Uint8Array): Promise<Uint8Array | null>;
  sendOutput(packet: { reportId: number; data: Uint8Array }): Promise<void>;
}

function locked<T>(client: DriverInternals, run: () => Promise<T>): Promise<T> {
  const next = client.commandLock.then(run);
  client.commandLock = next.then(() => undefined, () => undefined);
  return next;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Layer reads name the profile they want. Selector 0xFFFF ("whichever is active") would read another
 * profile's layer after a switch on the keyboard, and the write would then copy it over this one.
 */
export function keymapTransport(client: DriverInternals, profileIndex: number): KeymapTransport {
  return {
    readLayerBody: (layer) => locked(client, async () => {
      const reply = await client.probeRawCommand(encodeWootingCommand(KEYMAP_READ, 0, layer, 0, profileIndex & 0x1f, { multiReport: true }));
      return reply ? decodeWootingReplyBody(reply, KEYMAP_READ, { multiReport: true }) : null;
    }),
    sendOutput: (packet) => locked(client, () => client.sendOutput(packet)),
    wait,
  };
}

/** The hub's read/write channel (see ops.ts), on the driver's command lock so replies never mix. */
export function hubIo(client: DriverInternals): WootingIo {
  return {
    query: (command, param) => locked(client, () => client.probeRawCommand(encodeWootingCommand(
      command, (param >>> 24) & 0xff, (param >>> 16) & 0xff, (param >>> 8) & 0xff, param & 0xff, { multiReport: true },
    ))),
    output: (packet) => locked(client, () => client.sendOutput(packet)),
    save: async (command, profile) => {
      const reply = await locked(client, () => client.probeRawCommand(encodeWootingSaveCommand(command, profile, { confirmed: true, multiReport: true })));
      return !!reply && wootingReplyOk(reply);
    },
    wait,
  };
}
