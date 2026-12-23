import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, net, powerMonitor, screen, session, shell, Tray, safeStorage, systemPreferences } from "electron";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { readFile, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { fits, keepsRunning, merge, startsHidden, STARTUP_ARG, type AppSettings } from "./app-settings.ts";
import { allowHidDevice, isAppPage, pickHidDevice } from "./device-policy.ts";
import { createPhotoService } from "./photo-service.ts";
import { createBackup } from "./backup.ts";
import { createJournal } from "./journal.ts";
import { createProfileLibrary } from "./profile-library.ts";
import { readSettings, writeSafely } from "./settings-file.ts";
import { createRevival, once, readCapped } from "./steady.ts";
import { createCameraList, windowsDevices } from "./windows-cameras.ts";
import { createUnblock } from "./sound/unblock.ts";
import { createSoundService } from "./sound/service.ts";
import { createNotice, createUpdater } from "./updater.ts";
import { createFirmwareService } from "../src/core/firmware-service.ts";
import type { EngineConfig, EngineState, PlayAnswer } from "../src/engine.ts";
import { createSoundboard } from "./deck/soundboard.ts";
import type { Decks } from "./deck/host.ts";
import { createDeckStore } from "./deck/store.ts";

const here = dirname(fileURLToPath(import.meta.url));

/** What goes wrong in here, where nobody sees it. "Copy diagnostics" brings it along. */
const journal = createJournal();
const print = console.error.bind(console);
function note(...what: unknown[]) { const text = what.map(String).join(" "); print(text); journal.add(text); }
console.error = note; // the parts that talk to Windows say it that way
process.on("uncaughtExceptionMonitor", (e) => note(`unexpected: ${e.stack ?? e.message}`));
process.on("unhandledRejection", (e) => note(`unexpected: ${(e as Error)?.stack ?? e}`));

const APP_PAGE = pathToFileURL(join(here, "..", "dist", "index.html")).href, ENGINE_PAGE = pathToFileURL(join(here, "..", "dist", "engine.html")).href;
/** Windows groups the taskbar button, the tray icon and the start entry under this name. */
const APP_ID = "io.kaprei.peripheralhub";

const firmware = createFirmwareService(async (url) => {
  const res = await net.fetch(url, { headers: { "user-agent": `peripheral-hub/${app.getVersion()} (firmware check)` } });
  if (!res.ok) throw new Error(`${res.status} from ${url}`);
  return res.text();
});

/** Asks a maker's website for a page or a picture: no cookies, 15 seconds at most. */
async function fetchPublic(url: string) {
  const res = await net.fetch(url, { credentials: "omit", cache: "no-store", signal: AbortSignal.timeout(15_000), headers: { "user-agent": `peripheral-hub/${app.getVersion()} (device photo)` } });
  if (!res.ok) throw new Error(`${res.status}`);
  return { url: res.url || url, bytes: await readCapped(res, 20_000_000) };
}

/** Looks for a newer version on GitHub, and installs it. Both only after a click in Settings. */
const agent = () => ({ "user-agent": `peripheral-hub/${app.getVersion()} (update)` });
const updater = () => createUpdater({
  current: app.getVersion(), dir: join(app.getPath("temp"), "peripheral-hub-update"),
  getJson: async (url) => {
    const res = await net.fetch(url, { credentials: "omit", cache: "no-store", signal: AbortSignal.timeout(15_000), headers: { ...agent(), accept: "application/vnd.github+json" } });
    return { status: res.status, body: await res.json().catch(() => null) };
  },
  download: async (url, onBytes, signal) => {
    const res = await net.fetch(url, { credentials: "omit", cache: "no-store", headers: agent(), signal });
    if (!res.ok || !res.body) throw new Error(`The download failed (${res.status}). Try again later.`);
    for (const reader = res.body.getReader(); ;) { const { done, value } = await reader.read(); if (done) return; await onBytes(value); }
  },
  start: async (path) => {
    if (process.platform !== "win32") throw new Error("Updates only install on Windows.");
    if (win) await finishSaving(win);
    // Silent, and the installer opens the hub again when it is done.
    const child = spawn(path, ["--updated", "/S", "--force-run"], { detached: true, stdio: "ignore" });
    await new Promise<void>((ok, no) => { child.once("spawn", ok); child.once("error", no); });
    child.unref();
    setTimeout(() => app.quit(), 300);
  },
});

/**
 * Every HID interface Windows knows. The page's own device list leaves out plain keyboards and mice, so this
 * asks Windows (node-hid). It only lists them: no device is opened. Paths and serial numbers stay here.
 */
async function rawDevices() {
  try {
    const hid = createRequire(import.meta.url)("node-hid") as typeof import("node-hid");
    return (await hid.devicesAsync()).map((d) => ({
      vendorId: d.vendorId, productId: d.productId, usagePage: d.usagePage ?? 0, usage: d.usage ?? 0,
      product: d.product ?? "", manufacturer: d.manufacturer ?? "", interface: d.interface,
    }));
  } catch (e) {
    note("device list:", (e as Error).message);
    return [];
  }
}

// ---- the program's own settings

const settingsFile = () => join(app.getPath("userData"), "settings.json");
let settings: AppSettings;
function save(change: unknown) {
  settings = merge(settings, change);
  try { writeSafely(settingsFile(), JSON.stringify(settings, null, 1)); } catch (e) { note("settings:", (e as Error).message); }
}
const login = { path: process.execPath, args: [STARTUP_ARG] };
/** What the settings screen shows. Windows is asked every time, since the switch also exists in Task Manager. */
function settingsView() {
  const w = app.getLoginItemSettings(login);
  return { startHidden: settings.startHidden, closeToTray: settings.closeToTray, tellUpdates: settings.tellUpdates, openAtLogin: w.openAtLogin, blockedByWindows: w.openAtLogin && w.executableWillLaunchAtLogin === false };
}

// ---- window and tray

const WM_DEVICECHANGE = 0x0219;
let win: BrowserWindow | null = null;
let tray: Tray | null = null;
let quitting = false;

function show() {
  if (!win) return createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

/** The icon is there whenever closing or hiding the window would otherwise leave no way back to the hub. */
function updateTray() {
  const wanted = settings.closeToTray || !win;
  if (wanted && !tray) {
    tray = new Tray(nativeImage.createFromPath(join(here, "icons", "tray.png")));
    tray.setToolTip("Peripheral Hub");
    tray.setContextMenu(Menu.buildFromTemplate([{ label: "Open Peripheral Hub", click: show }, { type: "separator" }, { label: "Quit", click: () => app.quit() }]));
    tray.on("click", show);
  } else if (!wanted && tray) { tray.destroy(); tray = null; }
}

/** Gives the page up to 3 seconds to finish saving to the devices. */
const finishSaving = (w: BrowserWindow) => new Promise<void>((done) => {
  const wc = w.webContents, end = () => { clearTimeout(timer); ipcMain.off("hub:finished", answer); done(); };
  const answer = (e: Electron.IpcMainEvent) => { if (e.sender === wc) end(); };
  const timer = setTimeout(end, 3000);
  ipcMain.on("hub:finished", answer);
  wc.once("render-process-gone", end);
  wc.send("hub:finish");
});

// ---- the voice filters and the soundboard: a page without a window, there only while one of them needs it

const revive = createRevival();
let engine: BrowserWindow | null = null, engineReady = false, engineState: EngineState | null = null;
const filtersView = () => ({ ...settings.sound, state: engineState });
function runFilters() {
  const { filters, mic, out } = settings.sound, config: EngineConfig | null = filters.on && mic && out ? { filters, mic, out } : null;
  if (!config && !board.busy) { engine?.destroy(); engine = null; engineState = null; engineReady = false; tellFilters(); return; }
  if (engine) { if (engineReady) { engine.webContents.send("engine:config", config); board.ready(); } if (!config) engineState = null; else engineState ??= { state: "starting" }; tellFilters(); return; }
  engineState = config ? { state: "starting" } : null;
  const e = engine = new BrowserWindow({ show: false, width: 200, height: 200, skipTaskbar: true, webPreferences: { preload: join(here, "engine-preload.cjs"), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: false, autoplayPolicy: "no-user-gesture-required" } });
  e.webContents.on("will-navigate", (event) => event.preventDefault());
  e.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  e.webContents.on("render-process-gone", () => { if (engine === e) { engine = null; engineReady = false; board.lost(); e.destroy(); note("the voice filters' page stopped"); setTimeout(runFilters, Math.max(500, revive())); } });
  e.loadURL(ENGINE_PAGE);
  tellFilters();
}
/** Plays the sounds of a deck's keys in that page, and lets the page go when it is quiet again. */
const board = createSoundboard({ send: (order) => { engine?.webContents.send("engine:play", { ...order, also: settings.sound.out }); }, wake: () => runFilters(), isReady: () => engineReady, quiet: () => runFilters() });
const tellFilters = () => { if (win && !win.isDestroyed()) win.webContents.send("filters:state", engineState); };

function createWindow() {
  const at = settings.bounds && fits(settings.bounds, screen.getAllDisplays().map((d) => d.workArea)) ? settings.bounds : { width: 1340, height: 920 };
  const w = win = new BrowserWindow({
    ...at,
    minWidth: 760,
    minHeight: 600,
    title: "Peripheral Hub",
    backgroundColor: settings.ground,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(here, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });

  if (settings.maximized) w.maximize();
  let closing = false;

  // The page crashed: it is opened again instead of leaving an empty window. What it was saving is read again from the devices.
  const again = createRevival();
  w.webContents.on("render-process-gone", (_e, { reason }) => {
    if (closing || reason === "clean-exit") return;
    note(`the window's page stopped (${reason})`);
    setTimeout(() => { if (!w.isDestroyed() && !closing) w.loadURL(APP_PAGE); }, again());
  });

  // Closing first hides the window, then lets a running save finish, then really ends the page. In the tray the
  // hub therefore keeps no page in memory; opening it again starts a fresh one.
  w.on("close", (event) => {
    event.preventDefault();
    if (closing) return;
    closing = true;
    if (!w.isMinimized()) save({ bounds: w.getNormalBounds(), maximized: w.isMaximized() });
    w.hide();
    void finishSaving(w).then(() => w.destroy());
  });
  w.on("closed", () => {
    if (win === w) win = null;
    if (keepsRunning(settings, quitting)) updateTray(); else if (engine) app.quit(); // Windows' "last window closed" never comes while the filters' page is there
  });

  // External links (release notes) open in the user's default browser, never inside the app.
  w.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  w.webContents.on("will-navigate", (event, url) => {
    if (!isAppPage(url, APP_PAGE)) event.preventDefault();
  });

  // Windows announces every plugged or unplugged device to all windows.
  if (process.platform === "win32") {
    let soon: ReturnType<typeof setTimeout> | undefined;
    w.hookWindowMessage(WM_DEVICECHANGE, () => {
      clearTimeout(soon);
      soon = setTimeout(() => { if (!w.isDestroyed()) w.webContents.send("devices:changed"); }, 500);
    });
  }

  // There is no menu, so its shortcuts can't fire while keys are being tried out. Zooming still has to work.
  w.webContents.on("before-input-event", (event, input) => {
    if (input.type !== "keyDown" || !input.control || input.alt) return;
    const wc = w.webContents, level = wc.getZoomLevel();
    if (input.key === "=" || input.key === "+") wc.setZoomLevel(Math.min(4, level + 0.5));
    else if (input.key === "-") wc.setZoomLevel(Math.max(-2, level - 0.5));
    else if (input.key === "0") wc.setZoomLevel(0);
    else return;
    event.preventDefault();
  });

  w.loadURL(APP_PAGE);
  updateTray();
}

// Pages and photos are kept by the hub itself, so Chromium may keep next to nothing.
app.commandLine.appendSwitch("disk-cache-size", "1000000");
// The hub goes online a few times a month, which is not worth a process of its own for.
app.commandLine.appendSwitch("enable-features", "NetworkServiceInProcess2");

app.setAppUserModelId(APP_ID);
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", show);

  app.whenReady().then(() => {
    const ses = session.defaultSession;
    // Electron otherwise downloads a spell-check dictionary from Google (redirector.gvt1.com) at the first start.
    ses.setSpellCheckerEnabled(false);
    ses.setSpellCheckerLanguages([]);
    // Grant the keyboard and mouse up front so they are detected without a chooser. The microphone and camera are only
    // ever opened after a press on a button that says so, or while the voice filters are on.
    const ours = (url: string) => isAppPage(url, APP_PAGE) || isAppPage(url, ENGINE_PAGE);
    ses.setPermissionCheckHandler((_wc, permission, origin) => ["hid", "media", "speaker-selection"].includes(permission) && origin.startsWith("file://"));
    // Copying the diagnostics is the only other thing the page ever asks for.
    ses.setPermissionRequestHandler((wc, permission, allow) => allow(permission === "clipboard-sanitized-write" || ((permission === "media" || permission === "speaker-selection") && ours(wc.getURL()))));
    ses.setDevicePermissionHandler((details) => allowHidDevice(details as never));
    ses.on("select-hid-device", (event, details, callback) => {
      event.preventDefault();
      callback(pickHidDevice(details.deviceList as never));
    });

    Menu.setApplicationMenu(null);
    settings = readSettings(settingsFile());
    // Asked for before the page draws anything, so it never shows in another theme first.
    ipcMain.on("look:get", (e) => { e.returnValue = settings.look; });

    ipcMain.handle("firmware:wooting", () => firmware.latest());
    ipcMain.handle("devices:list", () => rawDevices());
    ipcMain.handle("idle", () => powerMonitor.getSystemIdleTime());
    const photos = createPhotoService(join(app.getPath("userData"), "photos"), fetchPublic);
    ipcMain.handle("photo:get", (_e, q) => photos.get(q));
    ipcMain.handle("photo:own", (_e, q, data) => photos.setOwn(q, data));
    const library = createProfileLibrary(join(app.getPath("userData"), "keyboard-profiles.json"));
    ipcMain.handle("profiles:list", () => library.list());
    ipcMain.handle("profiles:get", (_e, id) => library.get(id));
    ipcMain.handle("profiles:save", (_e, profile, over) => library.save(profile, over));
    ipcMain.handle("profiles:keep", (_e, profile, why) => library.keep(profile, String(why)));
    ipcMain.handle("profiles:remove", (_e, id) => library.remove(id));
    ipcMain.handle("settings:get", () => settingsView());
    ipcMain.handle("journal", () => journal.lines());
    const cameras = createCameraList(() => (process.platform === "win32" ? windowsDevices() : Promise.reject(new Error("only on Windows"))), (t) => note(t));
    ipcMain.handle("cameras:list", () => cameras());
    ipcMain.handle("cameras:get", () => settings.cameras);
    ipcMain.handle("cameras:set", (_e, name, values) => save({ camera: { name, values } }));
    ipcMain.handle("settings:save", (_e, change) => {
      if (typeof change?.openAtLogin === "boolean") app.setLoginItemSettings({ ...login, openAtLogin: change.openAtLogin });
      save(change);
      win?.setBackgroundColor(settings.ground);
      updateTray();
      return settingsView();
    });

    const sound = createSoundService(() => (process.platform === "win32" ? import("./sound/windows-sound.ts") : Promise.reject(new Error("only on Windows"))));
    ipcMain.handle("sound:list", () => sound.list());
    ipcMain.handle("sound:trouble", () => sound.trouble());
    const unblock = createUnblock({ status: () => systemPreferences.getMediaAccessStatus("microphone"), processes: () => app.getAppMetrics(), end: (pid) => { process.kill(pid); } });
    ipcMain.handle("sound:unblock", () => unblock());
    ipcMain.handle("sound:change", (_e, id, change) => sound.change(id, change));
    ipcMain.handle("sound:formats", (_e, id, channels) => sound.formats(id, channels));
    ipcMain.handle("filters:get", () => filtersView());
    ipcMain.handle("filters:set", (_e, change) => { save({ sound: { ...settings.sound, ...change } }); runFilters(); return filtersView(); });
    const fromEngine = (e: Electron.IpcMainEvent) => !!engine && e.sender === engine.webContents;
    ipcMain.on("engine:ready", (e) => { if (fromEngine(e)) { engineReady = true; runFilters(); } });
    ipcMain.on("engine:state", (e, s) => { if (fromEngine(e)) { engineState = s; tellFilters(); } });
    ipcMain.on("engine:meters", (e, m) => { if (fromEngine(e) && win?.isVisible()) win.webContents.send("filters:meters", m); });

    ipcMain.on("engine:played", (e, a: PlayAnswer) => { if (fromEngine(e)) board.played(a); });

    // Stream Decks. Everything about them is loaded when one is there, or was switched on before.
    const store = createDeckStore(join(app.getPath("userData"), "decks.json"), { seal: (t) => safeStorage.encryptString(t).toString("base64"), open: (t) => safeStorage.decryptString(Buffer.from(t, "base64")) });
    let decks: Decks | null = null; // once they are there; asking goes through allDecks
    const tellDecks = () => { if (decks && win && !win.isDestroyed()) win.webContents.send("decks:changed", decks.now()); };
    const allDecks = once(async () => decks = (await import("./deck/host.ts")).createDecks({
      store, sound, changed: tellDecks, log: (t) => note(t), play: board.play,
      pixels: (art, width, height) => { const i = nativeImage.createFromDataURL(art); return i.isEmpty() ? null : i.resize({ width, height, quality: "best" }).toBitmap(); },
      toJpeg: (b, width, height) => { const bgra = Buffer.from(b); for (let i = 0; i < bgra.length; i += 4) { const r = bgra[i]; bgra[i] = bgra[i + 2]; bgra[i + 2] = r; } return nativeImage.createFromBitmap(bgra, { width, height }).toJPEG(94); },
      openPath: (p) => shell.openPath(p), openAddress: (u) => shell.openExternal(u),
      filtersOn: () => settings.sound.filters.on, toggleFilters: () => { const s = settings.sound; if (!s.mic || !s.out) return "Choose a microphone and a cable for the voice filters first."; save({ sound: { ...s, filters: { ...s.filters, on: !s.filters.on } } }); runFilters(); return null; },
    }));
    ipcMain.handle("decks:list", async () => (await allDecks()).view());
    ipcMain.handle("decks:set", async (_e, id, deck) => (await allDecks()).set(String(id), deck));
    ipcMain.handle("decks:show", async (_e, id, page) => (await allDecks()).show(String(id), Number(page)));
    ipcMain.handle("decks:press", async (_e, id, key) => (await allDecks()).press(String(id), Number(key)));
    ipcMain.handle("decks:obs", async (_e, c) => (await allDecks()).setObs(c));
    ipcMain.handle("decks:obs-lists", async () => (await allDecks()).obsLists());
    ipcMain.handle("decks:choose", async (_e, what) => {
      if (!win) return null; const sounds = what === "sound";
      const r = await dialog.showOpenDialog(win, { title: sounds ? "Choose a sound" : "Choose a program or file", properties: ["openFile"], filters: sounds ? [{ name: "Sounds", extensions: ["mp3", "wav", "ogg", "flac", "m4a", "opus"] }] : [{ name: "Programs", extensions: ["exe", "lnk", "bat", "cmd", "url"] }, { name: "All files", extensions: ["*"] }] });
      return r.canceled ? null : r.filePaths[0] ?? null;
    });
    if (store.anyOn()) void allDecks().then((d) => d.view());
    // Every deck gets its logo back before the program ends.
    let left = false;
    app.on("will-quit", (e) => { if (!decks || left) return; e.preventDefault(); left = true; void Promise.race([decks.stop(), new Promise((r) => setTimeout(r, 1500))]).finally(() => app.quit()); });

    // Everything in one file. The page only says when; where to is picked in Windows' own window.
    const backup = createBackup({ app: app.getVersion(), settings: () => settings, saveSettings: save, library, store, photos }), wrong = (e: unknown) => ({ error: (e as Error).message });
    const JSONS = [{ name: "Peripheral Hub backup", extensions: ["json"] }];
    ipcMain.handle("backup:save", async () => {
      if (!win) return null;
      const day = new Date(), stamp = [day.getFullYear(), day.getMonth() + 1, day.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
      const r = await dialog.showSaveDialog(win, { title: "Save everything in the hub", defaultPath: join(app.getPath("documents"), `Peripheral Hub backup ${stamp}.json`), filters: JSONS });
      if (r.canceled || !r.filePath) return null;
      try { await writeFile(r.filePath, await backup.collect(), { flush: true }); return { file: basename(r.filePath) }; } catch (e) { note(`backup: ${(e as Error).message}`); return wrong(e); }
    });
    ipcMain.handle("backup:open", async () => {
      if (!win) return null; const r = await dialog.showOpenDialog(win, { title: "Bring a backup back", properties: ["openFile"], filters: JSONS });
      const path = r.canceled ? undefined : r.filePaths[0]; if (!path) return null;
      try { if ((await stat(path)).size > 200_000_000) throw new Error("That file is too large to be a backup of this hub."); return backup.open(await readFile(path, "utf8")); } catch (e) { return wrong(e); }
    });
    ipcMain.handle("backup:apply", async () => {
      try {
        await backup.apply(); win?.setBackgroundColor(settings.ground); updateTray(); runFilters();
        for (const d of decks?.now().decks ?? []) await decks!.set(d.id, store.load(d.id));
        setTimeout(() => win?.webContents.reload(), 300); // the page reads its look only when it starts
        return null;
      } catch (e) { note(`backup: ${(e as Error).message}`); return (e as Error).message; }
    });

    const updates = updater();
    const notice = createNotice({ current: app.getVersion(), isOn: () => settings.tellUpdates, get: () => settings.noticed, set: (noticed) => save({ noticed }), check: () => updates.check() });
    ipcMain.handle("update:notice", () => notice());
    ipcMain.handle("update:check", () => updates.check());
    ipcMain.handle("update:install", async (e) => {
      try { await updates.install((percent) => { if (!e.sender.isDestroyed()) e.sender.send("update:progress", percent); }); return null; } catch (err) { return (err as Error).message; }
    });

    // Room on the disk: the last update's download goes, and Chromium's own cache, which the hub has no use for.
    setTimeout(() => { void updates.tidy(); void ses.clearCache().catch(() => {}); }, 8000);

    if (startsHidden(process.argv, settings)) updateTray(); else createWindow();
    runFilters();
  });

  app.on("before-quit", () => { quitting = true; });
  app.on("window-all-closed", () => { if (!keepsRunning(settings, quitting)) app.quit(); });
}
