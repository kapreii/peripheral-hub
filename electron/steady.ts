// Small helpers that keep the program steady: things made once, coming back after a crash, and downloads with a limit.

/** Makes something the first time it is asked for. Asked again meanwhile, everyone gets the same one; a failure is not kept. */
export function once<T>(make: () => Promise<T>): () => Promise<T> {
  let made: Promise<T> | null = null;
  return () => made ??= make().catch((e) => { made = null; throw e; });
}

/** How long to wait before a crashed page is opened again: not at all, then ever longer, so a page that can't run doesn't keep the PC busy. */
export function createRevival({ now = Date.now, calmMs = 120_000 } = {}): () => number {
  let falls = 0, last = -Infinity;
  return () => {
    const pause = Math.min(60_000, falls ? 1000 * 2 ** falls : 0);
    if (now() - last > calmMs) falls = 0;
    const wait = falls ? pause : 0; falls++; last = now();
    return wait;
  };
}

/** The whole answer, but never more than `max` bytes, whatever the server says about its size. */
export async function readCapped(res: Response, max: number): Promise<Uint8Array> {
  const parts: Uint8Array[] = []; let size = 0; if (!res.body) return new Uint8Array();
  for (const reader = res.body.getReader(); ;) {
    const { done, value } = await reader.read(); if (done) break;
    size += value.length; if (size > max) { await reader.cancel().catch(() => {}); throw new Error("too large"); }
    parts.push(value);
  }
  const all = new Uint8Array(size); let at = 0; for (const p of parts) { all.set(p, at); at += p.length; }
  return all;
}
