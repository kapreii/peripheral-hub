// Windows' privacy switch for the microphone. Chromium's sound process keeps the "no" it once got, also after the switch
// was turned on (measured on Windows). Ending that one process is enough: the next try starts a new one.
export interface Process { pid: number; serviceName?: string }
interface Parts { status(): string; processes(): Process[]; end(pid: number): void; wait?(ms: number): Promise<void> }

export function createUnblock({ status, processes, end, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }: Parts): () => Promise<boolean> {
  let done = false; // since Windows last said no
  return async () => {
    if (status() !== "granted") { done = false; return false; }
    const sound = processes().filter((p) => p.serviceName === "audio.mojom.AudioService"); if (done || !sound.length) return false;
    done = true; for (const p of sound) end(p.pid); await wait(1000); return true;
  };
}
