// Sounds for a deck's keys. They play in the helper page (src/engine.ts), which is only there while it is needed.
import { readFile, stat } from "node:fs/promises";
import type { PlayAnswer, PlayOrder } from "../../src/engine.ts";

type Order = Omit<PlayOrder, "also">;
interface Parts { send(order: Order): void; /** Opens the page if it isn't there. */ wake(): void; isReady(): boolean; /** Nothing has been played for a while. */ quiet(): void; later?(run: () => void): () => void }
const MAX = 40_000_000, SOUNDS = /\.(mp3|wav|ogg|flac|m4a|opus)$/i;

export function createSoundboard({ send, wake, isReady, quiet, later = (run) => { const t = setTimeout(run, 10_000); return () => clearTimeout(t); } }: Parts) {
  let last = 0, off: (() => void) | null = null, busy = false; const waiting: Order[] = [], answers = new Map<number, (error: string | null) => void>(), sounding = new Set<number>();
  const rest = () => { off?.(); off = sounding.size ? null : later(() => { off = null; busy = false; quiet(); }); };
  return {
    /** The page is needed. */ get busy() { return busy; },
    ready() { for (const o of waiting.splice(0)) send(o); },
    async play(file: string, volume: number): Promise<string | null> {
      const name = file.split(/[\\/]/).at(-1)!; if (!SOUNDS.test(file)) return `${name} is no sound file.`;
      let bytes: Uint8Array<ArrayBuffer>; try { if ((await stat(file)).size > MAX) return `${name} is too large. Sounds can be up to 40 MB.`; bytes = new Uint8Array(await readFile(file)); } catch { return `${name} is not there any more.`; }
      const id = ++last; off?.(); off = null; busy = true; sounding.add(id); const answer = new Promise<string | null>((r) => answers.set(id, r)), order = { id, file, bytes, volume };
      if (isReady()) send(order); else { waiting.push(order); wake(); } return answer;
    },
    /** The page is gone, with whatever was playing. */
    lost() { for (const a of answers.values()) a("The sound stopped unexpectedly."); answers.clear(); sounding.clear(); waiting.length = 0; busy = false; off?.(); off = null; },
    played({ id, error, ended }: PlayAnswer) { answers.get(id)?.(error); answers.delete(id); if (ended && sounding.delete(id)) rest(); },
  };
}
