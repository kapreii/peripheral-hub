// The settings screen behind the cog: themes, starting and closing, device photos.
import type { AppSettings } from "../../electron/app-settings.ts";
import { deskPicker, photoSection, themePicker, type LookRow } from "./desk.ts";
import type { DeskChoice, ThemeId } from "./themes.ts";

/** What the page knows about the program's own settings. */
export type AppView = Pick<AppSettings, "startHidden" | "closeToTray"> & { openAtLogin: boolean; /** Switched off in Windows' own list. */ blockedByWindows: boolean };

const line = (edit: string, on: boolean, name: string, about: string, off = false) =>
  `<label class="toggle big${off ? " off" : ""}"><input type="checkbox" class="switch" data-edit="${edit}"${on ? " checked" : ""}${off ? " disabled" : ""}> <span><b>${name}</b><span class="small">${about}</span></span></label>`;

export function settingsScreen(app: AppView | null, look: { mat: ThemeId; desk: DeskChoice; photos: boolean }, rows: readonly LookRow[], version: string): string {
  return `<div class="settings"><section class="hue-lilac"><h2>Theme</h2>${themePicker(look.mat)}</section>
<section class="hue-amber"><h2>Desk</h2><p class="hint">The mat your devices lie on. It follows the theme until you pick another one.</p>${deskPicker(look.mat, look.desk)}</section>
${app ? `<section class="hue-mint"><h2>Starting and closing</h2>
${line("openAtLogin", app.openAtLogin, "Start with Windows", "Opens the hub when you sign in.")}${app.openAtLogin && app.blockedByWindows ? `<p class="warn">Windows has this switched off. Turn Peripheral Hub on in Task Manager, under Startup apps.</p>` : ""}
${line("startHidden", app.startHidden, "Start in the tray", "No window when Windows starts it, just the icon next to the clock.", !app.openAtLogin)}
${line("closeToTray", app.closeToTray, "Keep running in the tray when I close it", "The X puts the hub away next to the clock, where it does nothing but wait. Right-click the icon there to quit.")}</section>` : ""}
${photoSection(look.photos, rows)}
<p class="small">Peripheral Hub ${version}</p></div>`;
}
