// What went wrong in the program itself, for "Copy diagnostics". Kept in memory only, and without the Windows user's name.
export function createJournal({ limit = 200, now = Date.now } = {}) {
  const kept: { at: number; text: string; times: number }[] = [];
  return {
    add(text: string) {
      const clean = text.replace(/([a-z]:[\\/]+Users[\\/]+)[^\\/]+/gi, "$1…").slice(0, 600), last = kept.at(-1);
      if (last?.text === clean) { last.times++; last.at = now(); return; }
      kept.push({ at: now(), text: clean, times: 1 }); if (kept.length > limit) kept.shift();
    },
    lines: (): string[] => kept.map((k) => `${new Date(k.at).toISOString().slice(0, 19)}Z ${k.text}${k.times > 1 ? ` (${k.times} times)` : ""}`),
  };
}
