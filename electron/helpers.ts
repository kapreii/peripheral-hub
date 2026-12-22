// Chromium starts a process of its own for sound and one for cameras, and keeps both long after they were last used. The
// hub ends them when nothing needs them; the next use starts them again.
import type { Process } from "./sound/unblock.ts";

type User = "page" | "filters";
interface Parts { processes(): Process[]; end(pid: number): void; /** Runs something a moment later; returns how to call it off. */ later?(run: () => void): () => void }
const HELPERS = ["audio.mojom.AudioService", "video_capture.mojom.VideoCaptureService"];

export function createHelpers({ processes, end, later = (run) => { const t = setTimeout(run, 2000); return () => clearTimeout(t); } }: Parts) {
  const users = new Set<User>(); let off: (() => void) | null = null;
  return {
    use(who: User, on: boolean) {
      if (on === users.has(who)) return; if (on) users.add(who); else users.delete(who);
      off?.(); off = null; if (users.size) return;
      off = later(() => { off = null; for (const p of processes()) if (HELPERS.includes(p.serviceName ?? "")) try { end(p.pid); } catch { /* gone already */ } });
    },
  };
}
