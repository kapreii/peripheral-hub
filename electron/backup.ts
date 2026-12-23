// Everything set up in the hub, in one file: for a new computer, or before Windows is installed again. What comes back
// goes through the same checks as what the page sends, so a damaged or changed file can't put anything else in.
import type { AppSettings } from "./app-settings.ts";
import type { DeckStore } from "./deck/store.ts";
import type { PhotoService } from "./photo-service.ts";
import type { ProfileLibrary } from "./profile-library.ts";

const KIND = "peripheral-hub/backup", MAX = 200_000_000;
/** What is in it, for the question before it is used. */
export interface BackupContents { at: number; profiles: number; decks: number; cameras: number; photos: number }
interface File { kind: string; version: number; app: string; at: number; settings: Partial<AppSettings>; profiles: unknown[]; decks: Record<string, unknown>; photos: Record<string, unknown> }
interface Parts { app: string; now?(): number; settings(): AppSettings; saveSettings(change: unknown): void; library: ProfileLibrary; store: DeckStore; photos: PhotoService }

const NOT_ONE = "That is not a backup of this hub, or it is damaged. Nothing was changed.";
const object = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null && !Array.isArray(v) ? v as Record<string, unknown> : {});

export function createBackup({ app, now = Date.now, settings, saveSettings, library, store, photos }: Parts) {
  let opened: File | null = null;
  return {
    async collect(): Promise<string> {
      // Where the window was belongs to this screen, and OBS' password stays locked in this Windows account.
      const { bounds: _b, maximized: _m, ...rest } = settings();
      return JSON.stringify({ kind: KIND, version: 1, app, at: now(), settings: rest, profiles: library.everything(), decks: store.everything(), photos: await photos.everything() } satisfies File);
    },
    /** Looks into a file. Nothing changes before `apply`. */
    open(text: string): BackupContents {
      opened = null; let f: File;
      try { if (text.length > MAX) throw 0; f = JSON.parse(text) as File; } catch { throw new Error(NOT_ONE); }
      if (f?.kind !== KIND || f.version !== 1) throw new Error(NOT_ONE);
      const file: File = { ...f, settings: object(f.settings), profiles: (Array.isArray(f.profiles) ? f.profiles : []).filter(library.isOne), decks: object(f.decks), photos: Object.fromEntries(Object.entries(object(f.photos)).filter(([name, data]) => photos.isOwn(name, data))) };
      opened = file;
      return { at: Number(file.at) || 0, profiles: file.profiles.length, decks: Object.keys(file.decks).length, cameras: Object.keys(object(file.settings.cameras)).length, photos: Object.keys(file.photos).length };
    },
    /** Settings and decks take the place of the ones here. Profiles and pictures come on top: none that is here goes away. */
    async apply(): Promise<void> {
      const f = opened; opened = null; if (!f) throw new Error("Choose a backup first.");
      const { bounds: _b, maximized: _m, ...rest } = f.settings;
      library.take(f.profiles); store.take(f.decks); await photos.take(f.photos as Record<string, string>); saveSettings(rest);
    },
    forget() { opened = null; },
  };
}
