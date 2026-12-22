// End-to-end checks for live travel, the 0.7 settings and other brands. Part of npm run e2e.
import puppeteer from "puppeteer-core";
const URL_ = "http://127.0.0.1:8765/scripts/e2e/e2e.html";
const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const results = [], errors = [];
const check = (name, pass, detail = "") => results.push(`${pass ? "PASS" : "FAIL"} ${name}${detail !== "" ? " — " + detail : ""}`);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pg;
async function open(query = "") {
  await pg?.close();
  pg = await b.newPage();
  await pg.setViewport({ width: 1340, height: 1000 });
  pg.on("pageerror", (e) => errors.push(e.message));
  pg.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await pg.goto(URL_ + query);
  await pg.waitForSelector('[data-tile="mouse"] [data-battery]', { timeout: 15000 });
  await pg.waitForSelector('[data-tile="keyboard"] .fact', { timeout: 15000 });
  await wait(700); // the key stream opens after the settings have been read; keys pressed before that don't count
}
const press = (sel) => pg.$eval(sel, (e) => e.click());
/** A real mouse click, found again if the page redraws in between. */
async function click(sel) { for (let i = 0; ; i++) { try { return await pg.click(sel); } catch (e) { if (i > 5) throw e; await wait(60); } } }
const saved = async () => { for (let i = 0; i < 160; i++) { const t = await pg.$eval(".toast", (t) => t.textContent).catch(() => ""); if (/^Saved|Diagnostics|could not|must|kept/i.test(t)) { const ok = /^Saved/.test(t); await pg.$eval(".toast", (t) => t.remove()).catch(() => {}); return ok ? true : t; } await wait(50); } return "nothing happened"; };
const set = (sel, v) => pg.$eval(sel, (el, v) => { if (el.type === "checkbox") el.checked = v; else el.value = String(v); el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); }, v);
/** Presses, then waits for two drawn frames, however slow this computer is. */
const hold = (keys) => pg.evaluate((k) => new Promise((done) => { __press(k); requestAnimationFrame(() => requestAnimationFrame(done)); }), keys);
const depth = (sel) => pg.$eval(sel, (e) => Number(e.style.getPropertyValue("--d") || 0));
const val = (sel) => pg.$eval(sel, (e) => (e.type === "checkbox" ? e.checked : e.value));
const S = 0x62, W = 0x42, ESC = 0x20;

try {
  await open();
  // ---- live travel
  // The home screen is a still picture. Everything that could move it is tried while the page counts what happens.
  await pg.evaluate(() => { window.__n = { frames: 0, changes: 0, listeners: 0 }; const raf = requestAnimationFrame; window.requestAnimationFrame = (f) => { __n.frames++; return raf(f); };
    new MutationObserver((m) => { __n.changes += m.length; }).observe(document.getElementById("app"), { subtree: true, childList: true, attributes: true, characterData: true }); });
  const still = await pg.screenshot({ encoding: "base64", clip: { x: 0, y: 90, width: 1340, height: 440 } });
  await pg.evaluate(() => __press({ 0x62: 2, 0x42: 4 })); await pg.keyboard.down("KeyW"); await pg.mouse.move(300, 300, { steps: 25 }); await pg.mouse.move(1100, 350, { steps: 25 }); await pg.mouse.wheel({ deltaY: 100 }); await wait(400);
  const moved = await pg.evaluate(() => ({ ...__n, animations: document.getAnimations().length }));
  check("home stands still while keys are pressed and the mouse moves", moved.frames === 0 && moved.changes === 0 && moved.animations === 0, JSON.stringify(moved));
  check("home: not one pixel of the desk changes", (await pg.screenshot({ encoding: "base64", clip: { x: 0, y: 90, width: 1340, height: 440 } })) === still);
  await pg.keyboard.up("KeyW"); await pg.evaluate(() => __press({}));
  check("home: the keyboard's key stream is not even open", (await pg.evaluate(() => __stream())) === false);
  await press('[data-action="open-keyboard"]'); await pg.waitForSelector("[data-live-mm]"); await pg.waitForFunction(() => __stream());
  const seen = [];
  for (const mm of [0.4, 0.9, 1.4, 1.6, 2.8, 4, 2.8, 1.4, 0.4]) {
    await hold({ [S]: mm });
    seen.push(await pg.evaluate((m) => { const k = document.querySelector(`.kb .key[data-live="${m}"]`), p = document.querySelector("[data-live-panel]");
      return [Number(document.querySelector("[data-live-mm]").textContent), Number(k.style.getPropertyValue("--d")) * 4, Number(p.style.getPropertyValue("--d")) * 4, k.classList.contains("actuated"), new DOMMatrix(getComputedStyle(document.querySelector(".sw-move")).transform).m42 / 20]; }, S));
  }
  const want = [0.4, 0.9, 1.4, 1.6, 2.8, 4, 2.8, 1.4, 0.4];
  check("slowly down and up: number, key and switch all follow", seen.every((s, i) => [s[0], s[1], s[2], s[4]].every((x) => Math.abs(x - want[i]) < 0.03)), seen.map((s) => s[0]).join(" "));
  check("the key turns amber exactly when the board says it actuated", seen.map((s) => s[3]).join() === "false,false,false,true,true,true,true,false,false");
  const ink = await pg.$eval("canvas[data-live-trace]", (c) => c.getContext("2d").getImageData(0, 0, c.width, c.height).data.filter((v, i) => i % 4 === 3 && v > 0).length);
  check("the trace is drawn", ink > 500, `${ink} pixels`);
  await hold({}); 
  check("letting go brings the key back up", (await depth(`.kb .key[data-live="${S}"]`)) === 0 && /Released/.test(await pg.$eval("[data-live-state]", (e) => e.textContent)));
  await hold({ [S]: 3 });
  await pg.evaluate(() => window.dispatchEvent(new Event("blur"))); await wait(60);
  check("leaving the window stops showing keys", (await depth(`.kb .key[data-live="${S}"]`)) === 0);

  await click(`.kb .key[data-matrix="${W}"]`);
  const range = 'input[type="range"][data-edit="keyActuation"]';
  await pg.$eval(range, (e) => { e.value = "1"; e.dispatchEvent(new Event("input", { bubbles: true })); });
  const line = await pg.$eval(`.kb .key[data-matrix="${W}"]`, (e) => e.style.getPropertyValue("--a"));
  const writes = await pg.evaluate(() => __board.outputs.length);
  check("the actuation line follows the slider before anything is written", line === "0.250" && writes === 0, `${line}, ${writes} writes`);
  await click('[data-action="actuation-preset"][data-mm="4"]');
  check("4.0 mm saves", (await saved()) === true);
  await click('[data-action="select-group"][data-group="letters"]');
  check("quick selection takes the letters", (await pg.$$('.kb .key[aria-pressed="true"]')).length === 26);

  // Trying keys after clicking around must not press the last button again.
  await click('[data-action="clear-selection"]'); await click(`.kb .key[data-matrix="${ESC}"]`);
  await click('label.toggle:has([data-edit="tachyon"])'); check("Tachyon by a real click", (await saved()) === true && (await val('[data-edit="tachyon"]')) === true);
  const before = await pg.evaluate(() => __board.outputs.length), y = await pg.evaluate(() => scrollY);
  for (const k of ["Space", "Enter", "ArrowRight"]) await pg.keyboard.press(k);
  await wait(200);
  check("then pressing Space, Enter and an arrow changes nothing and does not scroll", (await pg.evaluate(() => __board.outputs.length)) === before && (await pg.evaluate(() => scrollY)) === y);
  await click('label.toggle:has([data-edit="tachyon"])'); await saved();

  // ---- keyboard settings
  await click('[data-tab="rapid"]'); await set('[data-edit="keyRtEnabled"]', true); await saved();
  await set('[data-edit="keyRtSplit"]', true); await saved(); await set('input[type="range"][data-edit="keyRtRelease"]', 0.6);
  check("Rapid Trigger: its own release sensitivity", (await saved()) === true && (await val('input[type="range"][data-edit="keyRtRelease"]')) === "0.6" && (await val('input[type="range"][data-edit="keyRtSensitivity"]')) === "0.3");
  await click('[data-tab="rgb"]'); await click('[data-action="paint"][data-color="#ff2020"]');
  const t1 = await saved(), color = (m) => pg.$eval(`.kb .key[data-matrix="${m}"]`, (e) => e.style.getPropertyValue("--c"));
  check("painting one key colors only that key", t1 === true && /^#ff2/.test(await color(ESC)) && !/^#ff/.test(await color(S)), `${t1} ${await color(ESC)} ${await color(S)}`);
  await pg.select('[data-edit="rgbEffect"]', "wave"); await saved();
  await pg.select('select[data-edit="effectOption"][data-key="direction"]', "2");
  check("effect option saves and the other options stay", (await saved()) === true && (await val('select[data-key="direction"]')) === "2" && (await val('input[type="number"][data-key="speed"]')) === "16");
  await click('[data-tab="advanced"]'); await pg.select('[data-edit="tickRate"]', "1");
  check("tick rate", (await saved()) === true && (await val('[data-edit="tickRate"]')) === "1");
  await click('[data-tab="profiles"]');
  await set('input[type="range"][data-edit="dimMinutes"]', 20);
  check("light timer keeps the other timer", (await saved()) === true && (await val('input[type="number"][data-edit="dimMinutes"]')) === "20" && (await val('input[type="number"][data-edit="offMinutes"]')) === "10");
  await set('[data-edit="debounceFilter"]', false); check("debounce filter", (await saved()) === true && (await val('[data-edit="debounceFilter"]')) === false);
  await pg.click("[data-profile-name]"); await pg.keyboard.down("Control"); await pg.keyboard.press("KeyA"); await pg.keyboard.up("Control"); await pg.keyboard.type("Aim lab"); await click('[data-action="profile-rename"]');
  { const r = await saved(), n = await pg.$eval('[data-action="profile"][aria-pressed="true"]', (e) => e.textContent); check("rename", r === true && n === "Aim lab", `${r} ${n}`); }
  await click('[data-action="profile-copy-ask"][data-slot="2"]'); await click('[data-action="profile-copy"]');
  const copied = await saved(), same = await pg.evaluate(() => [0x27, 0x31, 0x3d, 0x24].map((c) => String(__board.get(c, 1)) === String(__board.get(c, 2))).concat(String(__board.get(0x27, 0)) !== String(__board.get(0x27, 1))));
  check("copy a profile: the target matches, the others stay", copied === true && same.every(Boolean), `${copied} ${same}`);
  // Backup: catch the file, change something, put it back.
  await pg.evaluate(() => { const o = URL.createObjectURL; URL.createObjectURL = (x) => { x.text().then((t) => { window.__file = t; }); return o(x); }; });
  await click('[data-action="profile-export"]'); await pg.waitForFunction(() => window.__file, { timeout: 15000 });
  await click('[data-tab="actuation"]'); await set('input[type="range"][data-edit="actuation"]', 1.3); await saved();
  await click('[data-tab="profiles"]');
  const [chooser] = await Promise.all([pg.waitForFileChooser(), pg.click('[data-action="profile-import"]')]);
  const fs = await import("node:fs"); fs.writeFileSync("/tmp/backup.json", await pg.evaluate(() => window.__file));
  await chooser.accept(["/tmp/backup.json"]); await pg.waitForSelector('[data-action="profile-import-yes"]');
  await click('[data-action="profile-import-yes"]'); const back = await saved(); await click('[data-tab="actuation"]');
  check("restore a backup file", back === true && (await val('input[type="range"][data-edit="actuation"]')) === "4", `${back} ${await val('input[type="range"][data-edit="actuation"]')}`);

  // ---- mouse
  await click('[data-action="home"]'); await click('[data-action="open-mouse"]'); await pg.waitForSelector('[data-edit="debouncePress"]');
  await click('[data-action="stage-add"]'); const add = await saved(); const n = (await pg.$$(".stage")).length;
  await click('[data-action="stage-remove"]'); check("add and remove a DPI stage", add === true && n === 4 && (await saved()) === true && (await pg.$$(".stage")).length === 3, `${add} ${n}`);
  await click('[data-action="dpi-split"][data-stage="0"]'); await set('input[type="number"][data-edit="dpiY"][data-stage="0"]', 1200);
  check("Y DPI on its own", (await saved()) === true && (await val('input[type="number"][data-edit="dpi"][data-stage="0"]')) === "800" && (await val('input[type="number"][data-edit="dpiY"][data-stage="0"]')) === "1200");
  await click('[data-action="debounce-level"][data-press="10"][data-release="20"]');
  check("debounce level", (await saved()) === true && (await val('input[type="number"][data-edit="debouncePress"]')) === "10" && (await val('input[type="number"][data-edit="debounceRelease"]')) === "20");
  await set('[data-edit="motionSync"]', true); check("Motion Sync", (await saved()) === true && (await val('[data-edit="motionSync"]')) === true);
  const sel = (b) => `select[data-edit="button"][data-button="${b}"]`;
  await pg.select(sel("back"), "media:226"); check("Mute on the back button", (await saved()) === true && (await val(sel("back"))) === "media:226");
  await pg.select(sel("back"), "fire:10:3"); await saved(); await set('input[type="range"][data-edit="fireInterval"]', 40);
  check("rapid fire keeps its count when the time changes", (await saved()) === true && (await val(sel("back"))) === "fire:40:3");
  await pg.select(sel("forward"), "shortcut"); await pg.waitForSelector(".capture");
  await pg.keyboard.down("Control"); await pg.keyboard.press("KeyC"); await pg.keyboard.up("Control");
  check("a pressed shortcut lands on the button", (await saved()) === true && (await pg.$eval(sel("forward"), (s) => s.options[s.selectedIndex].text)) === "Shortcut: Ctrl + C");
  await pg.evaluate(() => scrollTo(0, 0));
  const box = await (await pg.$(".ms-stage > :first-child")).boundingBox(), cx = box.x + 40, cy = box.y + 60;
  await pg.mouse.move(cx, cy); await pg.mouse.down(); await wait(40);
  const lit = await pg.$eval('.ms-stage [data-part="left"]', (e) => e.classList.contains("down")); await pg.mouse.up(); await wait(40);
  check("the picture lights the pressed button and lets go", lit && !(await pg.$eval('.ms-stage [data-part="left"]', (e) => e.classList.contains("down"))));
  const steps = Date.now(); for (let i = 0; Date.now() - steps < 500; i++) await pg.mouse.move(cx + (i % 40), cy);
  const rate = Number(await pg.$eval("[data-rate]", (e) => e.textContent)); check("the report rate counts movement", rate > 50, `${rate} per second`);

  // ---- other brands
  await click('[data-action="home"]'); await pg.waitForSelector(".other");
  check("other brands are listed, your own two are not listed twice", (await pg.$$eval(".other b", (e) => e.map((x) => x.textContent))).join() === "Keychron Q1 HE,Razer DeathAdder V3 Pro");
  await click('[data-id="3434:0b10"]'); await pg.waitForFunction(() => /no open driver/.test(document.body.textContent), { timeout: 15000 });
  const edges = await pg.evaluate(() => ["NumLock", "Numpad7", "Numpad4", "Numpad1"].map((c) => Math.round(document.querySelector(`[data-code="${c}"]`).getBoundingClientRect().x)));
  check("the number pad's columns line up", new Set(edges).size === 1, edges.join(" "));
  await pg.keyboard.down("KeyG"); const g = await depth('[data-code="KeyG"]'); await pg.keyboard.up("KeyG");
  check("the key tester shows a press and remembers it", g === 1 && (await pg.$eval('[data-code="KeyG"]', (e) => e.classList.contains("seen") && !e.classList.contains("pressing"))));

  // ---- photos and the desk mat
  const cog = async () => { await click('[data-action="settings"]'); await pg.waitForSelector('[data-action="settings-back"]'); }, uncog = async () => { await click('[data-action="settings-back"]'); await wait(250); };
  await open("?only"); await pg.waitForSelector('[data-tile="keyboard"] img'); await pg.waitForSelector('[data-tile="mouse"] img');
  check("the mouse starts out black, even when the shop shows another color first", (await pg.evaluate(() => __photos.find((p) => /Lycan/.test(p.name)).color)) === "Black");
  await click('[data-action="open-mouse"]'); await pg.waitForSelector('.ms-stage select[data-edit="photoColor"]');
  const there = () => pg.$eval(".ms-stage img", (e) => e.src), was = await there();
  await pg.select('.ms-stage select[data-edit="photoColor"]', "Violet"); await pg.waitForFunction((b) => document.querySelector(".ms-stage img").src !== b, { timeout: 5000 }, was);
  check("the color can be changed on the mouse screen itself", (await val('.ms-stage select[data-edit="photoColor"]')) === "Violet"); await wait(300);
  await cog(); check("the cog also opens from a device's screen, with the same color shown", (await val('select[data-edit="photoColor"][data-id="mouse"]')) === "Violet");
  await uncog(); check("Back returns to where you were", (await pg.$(".ms-stage")) !== null);
  // ---- themes and the desk
  await cog();
  const css = (n) => pg.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n), n), start = [await css("--accent"), await css("--s3")];
  await click('[data-theme="ember"]'); const ember = [await css("--accent"), await css("--s3"), await css("--bg-top")];
  check("a theme changes the controls and the desk together", ember[0] !== start[0] && ember[1] !== start[1], ember.join(" "));
  check("the window's own ground color goes along, so opening it doesn't flash", (await pg.evaluate(() => __saved.at(-1).ground)) === ember[2]);
  await click('[data-desk="infected"]'); const mixed = [await css("--accent"), await css("--s3")];
  check("another desk leaves the theme alone", mixed[0] === ember[0] && mixed[1] !== ember[1], mixed.join(" "));
  await click('[data-theme="frost"]'); check("and stays when the theme changes", (await css("--s3")) === mixed[1] && (await css("--accent")) !== ember[0]);
  await set('[data-edit="deskColor"]', "#2f6fd0"); check("your own desk color", (await pg.$("[data-desk-own][data-on]")) !== null && (await css("--s3")) !== mixed[1]);
  const mine = await css("--s3"); await pg.reload(); await pg.waitForSelector('[data-tile="mouse"] img'); await wait(300);
  check("theme, desk and mouse color are remembered after a restart", (await css("--s3")) === mine && (await pg.evaluate(() => document.documentElement.dataset.theme)) === "frost" && (await pg.evaluate(() => __photos.find((p) => /Lycan/.test(p.name)).color)) === "Violet");
  await cog(); await click('[data-desk=""]'); check("Same as theme puts it back", (await css("--s3")) !== mine && (await pg.$('[data-desk=""][aria-pressed="true"]')) !== null);
  // ---- starting and closing
  const app = () => pg.evaluate(() => ({ ...__app }));
  check("starting hidden waits for starting with Windows", await pg.$eval('[data-edit="startHidden"]', (e) => e.disabled));
  for (const s of ["openAtLogin", "startHidden", "closeToTray"]) { await click(`label:has([data-edit="${s}"])`); await wait(120); }
  let a = await app(); check("the three switches turn on", a.openAtLogin && a.startHidden && a.closeToTray && (await val('[data-edit="closeToTray"]')) === true);
  for (const s of ["startHidden", "openAtLogin", "closeToTray"]) { await click(`label:has([data-edit="${s}"])`); await wait(120); }
  a = await app(); check("and off again", !a.openAtLogin && !a.startHidden && !a.closeToTray && (await val('[data-edit="openAtLogin"]')) === false);
  // ---- photos
  const fs2 = await import("node:fs"); fs2.writeFileSync("/tmp/own.png", await pg.screenshot({ clip: { x: 0, y: 0, width: 300, height: 200 } }));
  const [pick] = await Promise.all([pg.waitForFileChooser(), pg.click('[data-action="own-photo"][data-id="mouse"]')]); await pick.accept(["/tmp/own.png"]);
  await pg.waitForSelector('[data-action="own-photo-clear"][data-id="mouse"]'); check("your own photo replaces it", /Your own photo/.test(await pg.$eval("[data-look]", (e) => e.textContent)));
  await click('[data-action="own-photo-clear"][data-id="mouse"]'); await pg.waitForFunction(() => !document.querySelector('[data-action="own-photo-clear"]')); check("and can be removed again", true);
  await click('label.toggle:has([data-edit="photos"])'); await wait(150); await uncog();
  const calls = await pg.evaluate(() => __photos.length); await click('[data-action="rescan"]'); await wait(900);
  check("switched off: drawings come back and nothing is asked for", (await pg.$('.tile img')) === null && (await pg.$(".drawn-kb")) !== null && (await pg.evaluate(() => __photos.length)) === calls);
  await cog(); await click('label.toggle:has([data-edit="photos"])'); await uncog(); await pg.waitForSelector('[data-tile="keyboard"] img');
  check("switched on again: the photos return", true);
  await open("?nophotos"); const none = (await pg.$('.tile img')) === null; await cog(); check("no photo found: the hub draws the device and says so", none && /No photo found/.test(await pg.$eval("[data-look]", (e) => e.textContent)));

  // ---- closing right after a change
  await open("?only"); await click('[data-action="open-keyboard"]'); await pg.waitForSelector("[data-live-mm]"); await click('[data-action="select-all"]');
  await click('[data-action="actuation-preset"][data-mm="1.2"]'); await pg.evaluate(() => __finish());
  check("closing waits until the change is on the keyboard", (await pg.$$eval(".kb .key .badge-v", (e) => new Set(e.map((x) => x.textContent)).size === 1 && e[0].textContent)) === "1.20");

  // ---- a keyboard without a depth stream
  await open("?digital");
  await press('[data-action="open-keyboard"]'); await pg.waitForSelector("[data-live-mm]");
  await pg.keyboard.down("KeyS"); await wait(80);
  check("without a depth stream keys show as down, and the hub says why", (await depth(`.kb .key[data-live="${S}"]`)) === 1 && /isn't sending travel depth/.test(await pg.$eval("[data-live-source]", (e) => e.textContent)));
  await pg.keyboard.up("KeyS"); await wait(80); check("and up again", (await depth(`.kb .key[data-live="${S}"]`)) === 0);
} catch (e) { check("run finished", false, e.message); await pg.screenshot({ path: "/tmp/features-fail.png" }); }
check("no page errors", errors.length === 0, errors.join(" | "));
console.log(results.join("\n"));
await b.close();
process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);
