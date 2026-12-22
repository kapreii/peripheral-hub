import { app, BrowserWindow, ipcMain, Menu, nativeImage, net, screen, session, shell, Tray } from "electron";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { fits, keepsRunning, merge, parse, startsHidden, STARTUP_ARG, type AppSettings } from "./app-settings.ts";
import { allowHidDevice, isAppPage, pickHidDevice } from "./device-policy.ts";
import { createPhotoService } from "./photo-service.ts";
import { createFirmwareService } from "../src/core/firmware-service.ts";

const here = dirname(fileURLToPath(import.meta.url));

const APP_PAGE = pathToFileURL(join(here, "..", "dist", "index.html")).href;
/** Windows groups the taskbar button, the tray icon and the start entry under this name. */
const APP_ID = "io.kaprei.peripheralhub";

const firmware = createFirmwareService(async (url) => {
  const res = await net.fetch(url, { headers: { "user-agent": `peripheral-hub/${app.getVersion()} (firmware check)` } });
  if (!res.ok) throw new Error(`${res.status} from ${url}`);
  return res.text();
});

/** Asks a maker's website for a page or a picture: no cookies, 15 seconds at most. */
async function fetchPublic(url: string) {
  const res = await net.fetch(url, { credentials: "omit", signal: AbortSignal.timeout(15_000), headers: { "user-agent": `peripheral-hub/${app.getVersion()} (device photo)` } });
  if (!res.ok) throw new Error(`${res.status}`);
  if (Number(res.headers.get("content-length") ?? 0) > 20_000_000) throw new Error("too large");
  return { url: res.url || url, bytes: new Uint8Array(await res.arrayBuffer()) };
}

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
    console.error("device list:", (e as Error).message);
    return [];
  }
}

// ---- the program's own settings

const settingsFile = () => join(app.getPath("userData"), "settings.json");
let settings: AppSettings;
function save(change: unknown) {
  settings = merge(settings, change);
  try { writeFileSync(settingsFile(), JSON.stringify(settings, null, 1)); } catch (e) { console.error("settings:", (e as Error).message); }
}
const login = { path: process.execPath, args: [STARTUP_ARG] };
/** What the settings screen shows. Windows is asked every time, since the switch also exists in Task Manager. */
function settingsView() {
  const w = app.getLoginItemSettings(login);
  return { startHidden: settings.startHidden, closeToTray: settings.closeToTray, openAtLogin: w.openAtLogin, blockedByWindows: w.openAtLogin && w.executableWillLaunchAtLogin === false };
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

  // Closing first hides the window, then lets a running save finish, then really ends the page. In the tray the
  // hub therefore keeps no page in memory; opening it again starts a fresh one.
  let closing = false;
  w.on("close", (event) => {
    event.preventDefault();
    if (closing) return;
    closing = true;
    if (!w.isMinimized()) save({ bounds: w.getNormalBounds() });
    w.hide();
    void finishSaving(w).then(() => w.destroy());
  });
  w.on("closed", () => { if (win === w) win = null; if (!quitting && settings.closeToTray) updateTray(); });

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
    // Grant the keyboard and mouse up front so they are detected without a chooser.
    ses.setPermissionCheckHandler((_wc, permission, origin) => permission === "hid" && origin.startsWith("file://"));
    // Copying the diagnostics is the only other thing the page ever asks for.
    ses.setPermissionRequestHandler((_wc, permission, allow) => allow(permission === "clipboard-sanitized-write"));
    ses.setDevicePermissionHandler((details) => allowHidDevice(details as never));
    ses.on("select-hid-device", (event, details, callback) => {
      event.preventDefault();
      callback(pickHidDevice(details.deviceList as never));
    });

    Menu.setApplicationMenu(null);
    let text: string | null = null;
    try { text = readFileSync(settingsFile(), "utf8"); } catch { /* first start */ }
    settings = parse(text);

    ipcMain.handle("firmware:wooting", () => firmware.latest());
    ipcMain.handle("devices:list", () => rawDevices());
    const photos = createPhotoService(join(app.getPath("userData"), "photos"), fetchPublic);
    ipcMain.handle("photo:get", (_e, q) => photos.get(q));
    ipcMain.handle("photo:own", (_e, q, data) => photos.setOwn(q, data));
    ipcMain.handle("settings:get", () => settingsView());
    ipcMain.handle("settings:save", (_e, change) => {
      if (typeof change?.openAtLogin === "boolean") app.setLoginItemSettings({ ...login, openAtLogin: change.openAtLogin });
      save(change);
      win?.setBackgroundColor(settings.ground);
      updateTray();
      return settingsView();
    });

    if (startsHidden(process.argv, settings)) updateTray(); else createWindow();
  });

  app.on("before-quit", () => { quitting = true; });
  app.on("window-all-closed", () => { if (!keepsRunning(settings, quitting)) app.quit(); });
}
