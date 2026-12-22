import type { LycanClient } from "./client.ts";

/**
 * A G-Wolves mouse that is charging is there twice: as its receiver and on its cable. Only one of the two leads to its
 * settings, and which one depends on the mouse, so each is asked, in the order given. Asking changes nothing.
 */
export async function reachLycan(ways: readonly HIDDevice[], clientFor: (device: HIDDevice) => LycanClient, patienceMs = 700): Promise<{ device: HIDDevice; client: LycanClient }> {
  for (const device of ways) {
    const client = clientFor(device);
    if (ways.length === 1) { await client.open(); return { device, client }; } // nothing to choose from
    try { await client.open(); if (await client.answers(patienceMs)) return { device, client }; } catch { /* the next one, then */ }
  }
  throw new Error("The Lycan did not answer, neither on its cable nor through its receiver. It may be asleep: move it, then retry.");
}
