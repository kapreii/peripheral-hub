// The settings screen behind the cog: themes, starting and closing, device photos.
import type { AppSettings } from "../../electron/app-settings.ts";
import type { BackupContents } from "../../electron/backup.ts";
import type { UpdateView } from "../../electron/updater.ts";
import { diagnostics, esc, slider } from "./parts.ts";
import { deskPicker, glowPicker, photoSection, themePicker, type LookRow } from "./desk.ts";
import { TEXT_MAX, TEXT_MIN, TEXT_STEP, type Look } from "./look.ts";

/** What the page knows about the program's own settings. */
export type AppView = Pick<AppSettings, "startHidden" | "closeToTray" | "tellUpdates"> & { openAtLogin: boolean; /** Switched off in Windows' own list. */ blockedByWindows: boolean };

const line = (edit: string, on: boolean, name: string, about: string, off = false) =>
  `<label class="toggle big${off ? " off" : ""}"><input type="checkbox" class="switch" data-edit="${edit}"${on ? " checked" : ""}${off ? " disabled" : ""}> <span><b>${name}</b><span class="small">${about}</span></span></label>`;

const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" });
const some = (n: number, one: string) => (n ? [`${n} ${one}${n === 1 ? "" : "s"}`] : []);
function backupSection(b: BackupContents | null): string {
  const parts = b && ["looks and settings", ...some(b.profiles, "keyboard profile"), ...some(b.decks, "Stream Deck"), ...some(b.cameras, "camera"), ...some(b.photos, "own picture")];
  const ask = !b || !parts ? "" : `<div class="ask" role="alert"><b>Bring back the backup from ${b.at ? DAY.format(b.at) : "an unknown day"}?</b>
<p>In it: ${parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0]}. They take the place of the settings and Stream Deck pages here. Keyboard profiles are added to yours, and nothing on your devices changes.</p>
<div class="chips"><button class="primary" data-action="backup-yes">Yes, bring it back</button><button data-action="backup-no">Cancel</button></div></div>`;
  return `<section data-backup><h2>Backup</h2><p>Everything you set up in the hub, in one file: its looks, saved keyboard profiles, Stream Deck pages, voice filters, camera settings and your own pictures. For a new PC, or before Windows is installed again.</p>
${ask || `<div class="chips"><button data-action="backup-save">Save a backup</button><button data-action="backup-open">Bring one back</button></div>`}
<p class="hint">Your OBS password is not in it. What is on the keyboard itself is only in it once you save it under Profiles.</p></section>`;
}

function updates(version: string, u: UpdateView | null, app: AppView, fresh: string | null): string {
  const busy = u?.state === "checking" || u?.state === "downloading";
  const look = `<button data-action="update-check"${busy ? " disabled" : ""}>${u?.state === "checking" ? "Looking…" : "Check for updates"}</button>`;
  const said = !u || u.state === "checking" ? `<p class="hint">${fresh ? `Version ${esc(fresh)} is out.` : `Looks at the hub's page on GitHub${app.tellUpdates ? "" : ", only when you press the button"}.`}</p>`
    : u.state === "current" ? `<p role="status">You have the newest version.</p>`
    : u.state === "error" ? `<p class="warn" role="alert">${esc(u.error)}</p>`
    : u.state === "downloading" ? `<p role="status">Getting version ${esc(u.version)}: ${u.percent}%</p><progress max="100" value="${u.percent}"></progress><p class="hint">The hub closes, updates itself and opens again. Give it up to a minute.</p>`
    : `<p role="status"><b>Version ${esc(u.version)} is out.</b></p>${u.notes ? `<div class="notes">${esc(u.notes.replace(/\*\*|`/g, ""))}</div>` : ""}<p><button class="primary" data-action="update-install">Install and restart</button></p>`;
  return `<section data-updates><h2>Updates</h2><p>You have Peripheral Hub <b>${version}</b>.</p>${said}${u?.state === "downloading" ? "" : `<div class="chips">${look}</div>${line("tellUpdates", app.tellUpdates, "Tell me when a new version is out", "Looks once a day while the hub is open. You decide when to install.")}`}</section>`;
}

export function settingsScreen(app: AppView | null, look: Look, rows: readonly LookRow[], version: string, update: UpdateView | null, fresh: string | null = null, backup: BackupContents | null = null): string {
  return `<div class="settings"><section data-reading><h2>Reading and comfort</h2>
${slider("textSize", "Text size", { min: TEXT_MIN, max: TEXT_MAX, step: TEXT_STEP, value: look.textSize, unit: "%" })}
<p class="sample">This is how text looks. Everything around it moves over to make room.</p>
${line("bold", look.bold, "Heavier letters", "Thicker strokes everywhere, which stand out more from the background.")}
${line("calm", look.calm, "No movement", "Cards, the sidebar, switches and screens change without sliding or fading. This switch counts, not Windows' own animation setting.")}
<p class="hint">For even stronger contrast, pick the High contrast theme. Ctrl and + or − makes the whole window bigger or smaller, pictures included.</p></section>
<section><h2>Theme</h2>${themePicker(look.mat, look.custom)}</section>
<section><h2>Desk</h2><p class="hint">What your devices lie on. It follows the theme until you pick something else.</p>${deskPicker(look.mat, look.desk, look.custom)}</section>
<section data-glow-section><h2>Glow</h2><p class="hint">The light under the devices.</p>${glowPicker(look.mat, look.glow, look.custom)}</section>
${app ? `<section><h2>Starting and closing</h2>
${line("openAtLogin", app.openAtLogin, "Start with Windows", "Opens the hub when you sign in.")}${app.openAtLogin && app.blockedByWindows ? `<p class="warn">Windows has this switched off. Turn Peripheral Hub on in Task Manager, under Startup apps.</p>` : ""}
${line("startHidden", app.startHidden, "Start in the tray", "No window when Windows starts it, just the icon next to the clock.", !app.openAtLogin)}
${line("closeToTray", app.closeToTray, "Keep running in the tray when I close it", "The X puts the hub away next to the clock, where it does nothing but wait. Right-click the icon there to quit.")}</section>` : ""}
${photoSection(look.photos, rows)}
${app ? backupSection(backup) + updates(version, update, app, fresh) : `<p class="small">Peripheral Hub ${version}</p>`}
<section data-help><h2>Something not working?</h2><p>For any device: copy the diagnostics right after it went wrong, and send them along.</p>${diagnostics(true)}
<p class="hint"><a href="https://github.com/kapreii/peripheral-hub/issues/new" target="_blank" rel="noreferrer">Report it on GitHub</a>. Everyone can read what you write there.</p></section></div>`;
}
