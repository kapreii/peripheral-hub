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
  // ---- starting: the cards have their size from the first frame, so nothing moves away from under the pointer
  { const starts = await b.newPage(); const moved = [];
    await starts.evaluateOnNewDocument(() => { window.__seen = []; let last = ""; const step = () => { const now = [...document.querySelectorAll("[data-tile], .other")].map((e) => { const r = e.getBoundingClientRect(); return `${(e.dataset.tile ?? e.dataset.id).slice(0, 9)}@${Math.round(r.left)},${Math.round(r.top)}+${Math.round(r.height)}`; }).join(" "); if (now && now !== last) { last = now; __seen.push(now); } requestAnimationFrame(step); }; requestAnimationFrame(step); });
    for (const [width, query] of [[1340, "?gear"], [2560, "?gear"], [1340, ""], [800, "?gear"]]) {
      await starts.setViewport({ width, height: 1000 });
      await starts.goto(URL_ + query); await wait(2200); let seen = await starts.evaluate(() => __seen); const count = (s) => s.split("@").length; seen = seen.filter((s) => count(s) === count(seen.at(-1))); // from when all cards are there
      if (seen.length !== 1) moved.push(`${width}${query}: ` + seen.map((s) => s.split(" ")).map((s, i, all) => i ? s.filter((x) => !all[i - 1].includes(x)).join(" ") : `${s.length} cards`).join(" > "));
    }
    check("nothing on the home screen moves while the devices are being read", moved.length === 0, moved.join(" || ")); await starts.close(); }
  await open();
  // ---- live travel
  // The home screen is a still picture. Everything that could move it is tried while the page counts what happens.
  await pg.waitForFunction(() => { const p = [...document.querySelectorAll("img[data-fit]")]; return p.length > 1 && p.every((i) => i.src !== i.dataset.fit); }, { timeout: 15000 }); await wait(300); // the pictures have their final size
  await pg.evaluate(() => { window.__n = { frames: 0, changes: 0, listeners: 0 }; const raf = requestAnimationFrame; window.requestAnimationFrame = (f) => { __n.frames++; return raf(f); };
    new MutationObserver((m) => { __n.changes += m.length; }).observe(document.getElementById("app"), { subtree: true, childList: true, attributes: true, characterData: true }); });
  await pg.mouse.move(700, 65); await wait(300);
  const still = await pg.screenshot({ encoding: "base64", clip: { x: 0, y: 90, width: 1340, height: 440 } });
  await pg.evaluate(() => __press({ 0x62: 2, 0x42: 4 })); await pg.keyboard.down("KeyW"); await pg.mouse.move(300, 300, { steps: 25 }); await pg.mouse.move(1100, 350, { steps: 25 }); await pg.mouse.wheel({ deltaY: 100 }); await pg.mouse.move(700, 65); await wait(300); await pg.evaluate(() => scrollTo(0, 0)); await wait(1000); // the list of other gear makes the page taller than the window; a card that came under the pointer goes down again
  const moved = await pg.evaluate(() => ({ ...__n, animations: document.getAnimations().length }));
  check("home stands still while keys are pressed and the mouse moves", moved.frames === 0 && moved.changes === 0 && moved.animations === 0, JSON.stringify(moved));
  check("home: not one pixel of the desk changes", (await pg.screenshot({ encoding: "base64", clip: { x: 0, y: 90, width: 1340, height: 440 } })) === still);
  // Pointing anywhere at a card lifts all of it, as one piece; the picture stays where it is on the card.
  const pose = (d) => pg.evaluate((d) => { const t = document.querySelector(`[data-tile="${d}"]`), p = t.querySelector(".device").firstElementChild, m = new DOMMatrix(getComputedStyle(t).transform); return [m.m42, m.a, Number(getComputedStyle(t, "::before").opacity), Math.round(p.getBoundingClientRect().y - t.getBoundingClientRect().y)]; }, d);
  for (const d of ["keyboard", "mouse"]) for (const part of [".device", ".name", ".facts"]) {
    await pg.mouse.move(700, 65); await wait(600); const low = await pose(d), at = await (await pg.$(`[data-tile="${d}"] ${part}`)).boundingBox();
    await pg.mouse.move(at.x + at.width / 2, at.y + at.height / 2); await wait(600); const high = await pose(d);
    check(`home: pointing at the ${d}'s ${part} lifts the whole card`, low[0] === 0 && low[2] === 0 && high[0] === -10 && high[1] === 1 && high[2] === 1 && high[3] === low[3], `${low} -> ${high}`);
    await pg.mouse.click(at.x + at.width / 2, at.y + at.height / 2); await wait(150); const opened = (await pg.$(".desk")) === null; await press('[data-action="home"]'); await pg.waitForSelector(".desk");
    check(`home: a click there opens the ${d}`, opened);
  }
  // The battery, live: changed in the mouse, shown within ten seconds, in place.
  { await pg.mouse.move(700, 65); await pg.evaluate(() => { window.__card = document.querySelector('[data-tile="mouse"]'); window.__mouse.battery = { percent: 41, charging: false }; }); await wait(11_000);
    const text = () => pg.$eval("[data-battery] .battery-text", (e) => e.textContent), down = await text(); await pg.evaluate(() => { window.__mouse.battery = { percent: 42, charging: true }; }); await wait(11_000);
    check("the battery follows the mouse down and up while the page stays as it is", down === "41%" && (await text()) === "42%, charging" && (await pg.evaluate(() => window.__card.isConnected && document.querySelector("[data-battery-aside]").textContent === "42%")), `${down}, ${await text()}`);
    await pg.evaluate(() => { window.__idle = 300; window.__mouse.battery = { percent: 40, charging: false }; }); await wait(11_000); const asked = await pg.evaluate(() => window.__mouse.sent.filter((p) => p[0] === 4).length); await wait(21_000);
    check("a mouse that rests is left alone", (await pg.evaluate(() => window.__mouse.sent.filter((p) => p[0] === 4).length)) === asked); await pg.evaluate(() => { window.__idle = 0; window.__mouse.battery = { percent: 87, charging: false }; }); await wait(10_500); }
  await pg.mouse.move(700, 65); await pg.keyboard.up("KeyW"); await pg.evaluate(() => __press({}));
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

  // ---- what the keyboard runs, next to what its profile holds
  const runs = () => pg.evaluate(() => { const b = __board.running(0x27), r = __board.running(0x32), bytes = [...b].join(); return { tachyon: bytes.includes(",40,1,48,2,56,1,72,1"), light2: r[2] === 8 ? (r[3] & 127) | (r[3] > 127 ? r[4] << 7 : 0) : 0, counter: __board.counters[__board.active] }; });
  const c0 = (await runs()).counter;
  await click('label.toggle:has([data-edit="tachyon"])'); await saved();
  { const r = await runs(); check("Tachyon is running, not just saved, with the light at 70 %", r.tachyon && r.light2 === 179 && r.counter > c0, JSON.stringify(r)); }
  await click('[data-tab="rgb"]');
  check("brightness is limited during Tachyon and effects wait", (await pg.$eval('input[type="range"][data-edit="rgbBrightness"]', (e) => e.max)) === "70" && (await pg.$eval('[data-edit="rgbEffect"]', (e) => e.disabled)));
  await click('[data-action="light-unlock-ask"]'); await click('[data-action="light-unlock"]'); await set('input[type="range"][data-edit="rgbBrightness"]', 90);
  { const ok = await saved(), r = await runs(); check("the limit can be lifted", ok === true && r.light2 === 230, `${ok} ${JSON.stringify(r)}`); }
  await click('[data-tab="actuation"]'); await click('label.toggle:has([data-edit="tachyon"])'); await saved();
  // Lights turned off with the keyboard's own keys are a choice: no complaint, and nothing brings them back but their slider.
  const dark = () => pg.evaluate(() => { __board.run(0x32, [0x0a, 0x02, 0x08, 0x00, 0x22, 0x00]); window.__n = __board.outputs.length; window.dispatchEvent(new Event("focus")); });
  const flashed = () => pg.evaluate(() => __board.outputs.slice(window.__n).filter((o) => o.command === 0x16).some((o) => o.body[2] === 8 && o.body[3] !== 0));
  await dark(); await wait(1500); check("lights that are off are not called a problem", !(await pg.$(".kb-main > .ask")));
  await click('label.toggle:has([data-edit="tachyon"])'); { const ok = await saved(), r = await runs(); check("turning Tachyon on leaves the lights off, without a flash", ok === true && r.tachyon && r.light2 === 0 && !(await flashed()), `${ok} ${JSON.stringify(r)}`); }
  await click('label.toggle:has([data-edit="tachyon"])'); { const ok = await saved(), r = await runs(); check("and so does turning it off", ok === true && !r.tachyon && r.light2 === 0 && !(await flashed()), `${ok} ${JSON.stringify(r)}`); }
  await click('[data-tab="rgb"]'); check("the RGB page says they are off, at 0 %", /lights are off, and stay off/.test(await pg.$eval(".panel", (e) => e.textContent)) && (await pg.$eval('input[type="range"][data-edit="rgbBrightness"]', (e) => e.value)) === "0");
  await set('input[type="range"][data-edit="rgbBrightness"]', 90); { const ok = await saved(), r = await runs(); check("their slider turns them on", ok === true && r.light2 === 230, `${ok} ${JSON.stringify(r)}`); }
  await pg.evaluate(() => { __board.run(0x32, [0x0a, 0x02, 0x08, 0x00, 0x22, 0x00]); }); // the keyboard's own keys, with the hub in front
  const follows = await pg.waitForFunction(() => /lights are off, and stay off/.test(document.querySelector(".panel").textContent) && document.querySelector('input[type="range"][data-edit="rgbBrightness"]').value === "0", { timeout: 4000 }).then(() => true, () => false);
  check("turned off on the keyboard itself, the page follows by itself", follows); await set('input[type="range"][data-edit="rgbBrightness"]', 90); await saved();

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
  // Saved in the hub: save, change something, load it again, then keep a second one next to it.
  const kept = () => pg.$$eval(".saved-list:not(.auto) li b", (b) => b.map((x) => x.textContent)), message = async (re) => { await pg.waitForFunction((r) => new RegExp(r).test(document.querySelector(".toast")?.textContent ?? ""), { timeout: 15000 }, re.source); };
  await click('[data-action="profile-save"]'); await message(/saved in the hub/); check("a profile is saved in the hub with one press", (await kept()).join() === "Aim lab", (await kept()).join());
  await click('[data-tab="actuation"]'); await set('input[type="range"][data-edit="actuation"]', 2.1); await saved(); await click('[data-tab="profiles"]');
  await click('[data-action="profile-save"]'); await click('[data-action="profile-save-new"]'); await wait(2500); check("keep both makes a second one", (await kept()).length === 2);
  { const older = await pg.$$eval('.saved-list:not(.auto) [data-action="saved-load-ask"]', (b) => b.at(-1).dataset.id); await click(`[data-action="saved-load-ask"][data-id="${older}"]`); await click('[data-action="saved-load"]'); const t = await saved(); await click('[data-tab="actuation"]'); check("loading it brings the old settings back", t === true && (await val('input[type="range"][data-edit="actuation"]')) === "4", `${t} ${await val('input[type="range"][data-edit="actuation"]')}`); await click('[data-tab="profiles"]');
    const net = await pg.$$eval(".saved-list.auto li", (l) => l.map((x) => x.textContent)); check("what a profile held is kept before it is replaced", net.some((t) => /before "Aim lab" was loaded/.test(t)), net.join(" | "));
    const id = await pg.$eval('.saved-list.auto [data-action="saved-load-ask"]', (e) => e.dataset.id); await click(`[data-action="saved-load-ask"][data-id="${id}"]`); await click('[data-action="saved-load"]'); await saved(); await click('[data-tab="actuation"]');
    check("and loading that copy undoes it", (await val('input[type="range"][data-edit="actuation"]')) !== "4", await val('input[type="range"][data-edit="actuation"]')); await click('[data-tab="profiles"]');
    await click(`[data-action="saved-load-ask"][data-id="${older}"]`); await click('[data-action="saved-load"]'); await saved();
    await click(`[data-action="saved-delete-ask"][data-id="${older}"]`); await click('[data-action="saved-delete"]'); await wait(300); check("and it can be deleted", (await kept()).length === 1); }
  // A file: catch it, change something, put it back.
  await pg.evaluate(() => { const o = URL.createObjectURL; URL.createObjectURL = (x) => { x.text().then((t) => { window.__file = t; }); return o(x); }; });
  await click('[data-action="profile-export"]'); await pg.waitForFunction(() => window.__file, { timeout: 15000 });
  await click('[data-tab="actuation"]'); await set('input[type="range"][data-edit="actuation"]', 1.3); await saved();
  await click('[data-tab="profiles"]');
  const [chooser] = await Promise.all([pg.waitForFileChooser(), pg.click('[data-action="profile-import"]')]);
  const fs = await import("node:fs"); fs.writeFileSync("/tmp/backup.json", await pg.evaluate(() => window.__file));
  await chooser.accept(["/tmp/backup.json"]); await pg.waitForSelector('[data-action="profile-import-yes"]');
  await click('[data-action="profile-import-yes"]'); const back = await saved(); await click('[data-tab="actuation"]');
  check("open a profile file", back === true && (await val('input[type="range"][data-edit="actuation"]')) === "4", `${back} ${await val('input[type="range"][data-edit="actuation"]')}`);

  // ---- mouse
  await click('[data-action="home"]'); await click('[data-action="open-mouse"]'); await pg.waitForSelector('[data-edit="clickDebounce"]');
  await click('[data-action="stage-add"]'); const add = await saved(); const n = (await pg.$$(".stage")).length;
  await click('[data-action="stage-remove"]'); check("add and remove a DPI stage", add === true && n === 4 && (await saved()) === true && (await pg.$$(".stage")).length === 3, `${add} ${n}`);
  await click('[data-action="dpi-split"][data-stage="0"]'); await set('input[type="number"][data-edit="dpiY"][data-stage="0"]', 1200);
  check("Y DPI on its own", (await saved()) === true && (await val('input[type="number"][data-edit="dpi"][data-stage="0"]')) === "800" && (await val('input[type="number"][data-edit="dpiY"][data-stage="0"]')) === "1200");
  await set('[data-edit="clickDebounce"]', 3); const db = await saved(), stored = await pg.evaluate(() => [__mouse.memory[169], __mouse.memory[229], __mouse.memory[227]]);
  check("click debounce level 4 is stored as G-Wolves' 10 and 20 ms", db === true && stored[0] === 10 && stored[1] === 20 && (await val('[data-edit="clickDebounce"]')) === "3", `${stored}`);
  await click('label:has([data-edit="diy"])'); await pg.waitForSelector('[data-edit="debouncePress"]'); await set('input[type="number"][data-edit="debounceRelease"]', 33); const exact = await saved();
  check("DIY: an exact release time", exact === true && (await pg.evaluate(() => __mouse.memory[229])) === 33 && (await pg.evaluate(() => __mouse.memory[169])) === 10);
  await click('label:has([data-edit="diy"])'); await pg.waitForSelector('[data-edit="clickDebounce"]'); await set('[data-edit="clickDebounce"]', 0); await saved();
  check("DIY off: back to level 1", (await pg.evaluate(() => [__mouse.memory[169], __mouse.memory[229]].join())) === "3,10");
  await click("details.more summary"); await set('input[type="number"][data-edit="wheelDebounce"]', 20);
  check("More settings stays open and saves the wheel", (await saved()) === true && (await pg.$eval("details.more", (d) => d.open)) && (await pg.evaluate(() => __mouse.memory[227])) === 20);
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
  const wiggle = async (ms) => { const from = Date.now(); for (let i = 0; Date.now() - from < ms; i++) await pg.mouse.move(cx + (i % 40), cy); };
  check("reports are not tracked until asked for", (await pg.$("[data-rate]")) === null);
  await click('[data-action="track"]'); await pg.waitForSelector("[data-rate]"); await wiggle(500);
  const rate = Number(await pg.$eval("[data-rate]", (e) => e.textContent)); check("tracking counts movement", rate > 50, `${rate} per second`);
  await click('[data-action="track"]'); await wait(100); check("and stops again", (await pg.$("[data-rate]")) === null && (await pg.$eval('[data-action="track"]', (e) => e.textContent)) === "Track reports");

  // ---- other brands
  await click('[data-action="home"]'); await pg.waitForSelector(".other");
  check("other brands are listed, your own two are not listed twice", (await pg.$$eval(".other:not(.gear) b", (e) => e.map((x) => x.textContent))).join() === "Keychron Q1 HE,Razer DeathAdder V3 Pro");
  await click('[data-id="3434:0b10"]'); await pg.waitForFunction(() => /no open driver/.test(document.body.textContent), { timeout: 15000 });
  const edges = await pg.evaluate(() => ["NumLock", "Numpad7", "Numpad4", "Numpad1"].map((c) => Math.round(document.querySelector(`[data-code="${c}"]`).getBoundingClientRect().x)));
  check("the number pad's columns line up", new Set(edges).size === 1, edges.join(" "));
  await pg.keyboard.down("KeyG"); const g = await depth('[data-code="KeyG"]'); await pg.keyboard.up("KeyG");
  check("the key tester shows a press and remembers it", g === 1 && (await pg.$eval('[data-code="KeyG"]', (e) => e.classList.contains("seen") && !e.classList.contains("pressing"))));

  // ---- photos and the desk mat
  const cog = async () => { await click('[data-action="settings"]'); await pg.waitForSelector(".settings"); }, uncog = async (to = "home") => { await click(`[data-action="${to}"]`); await wait(250); };
  await open("?only"); await pg.waitForSelector('[data-tile="keyboard"] img'); await pg.waitForSelector('[data-tile="mouse"] img');
  check("the mouse starts out black, even when the shop shows another color first", (await pg.evaluate(() => __photos.find((p) => /Lycan/.test(p.name)).color)) === "Black");
  await click('[data-action="open-mouse"]'); await pg.waitForSelector('.ms-stage select[data-edit="photoColor"]');
  const there = () => pg.$eval(".ms-stage img", (e) => e.src), was = await there();
  await pg.select('.ms-stage select[data-edit="photoColor"]', "Violet"); await pg.waitForFunction((b) => document.querySelector(".ms-stage img").src !== b, { timeout: 5000 }, was);
  check("the color can be changed on the mouse screen itself", (await val('.ms-stage select[data-edit="photoColor"]')) === "Violet"); await wait(300);
  await cog(); check("the settings also open from a device's screen, with the same color shown", (await val('select[data-edit="photoColor"][data-id="mouse"]')) === "Violet");
  { await pg.evaluate(() => { window.__break = true; const b = document.createElement("button"); Object.assign(b.dataset, { action: "own-photo-clear", id: "mouse" }); document.getElementById("app").append(b); b.click(); b.remove(); setTimeout(() => { window.__break = false; }, 50); window.hub.journal = async () => ["2026-12-23T10:00:00Z deck: gone"]; }); await wait(100); await click('[data-help] [data-action="copy-diag"]').catch(() => {}); await wait(200); const t = await pg.evaluate(() => document.querySelector("details.diag textarea")?.value ?? "");
    check("diagnostics can be copied in Settings, with what went wrong unseen and what the program noted", /^Peripheral Hub/.test(t) && /something nobody caught/.test(t) && /deck: gone/.test(t) && /Sound:/.test(t), `${/nobody caught/.test(t)} ${/deck: gone/.test(t)} ${/Sound:/.test(t)}`); errors.splice(0, errors.length, ...errors.filter((e) => !/nobody caught/.test(e))); }
  await uncog("open-mouse"); check("the bar leads straight back to the mouse", (await pg.$(".ms-stage")) !== null);
  // ---- the bar on the left
  const left = (sel) => pg.$eval(sel, (e) => Math.round(e.getBoundingClientRect().left)), shows = () => pg.$eval(".rail", (e) => getComputedStyle(e).visibility === "visible" && e.getBoundingClientRect().right > 50);
  { const burger = await left(".burger"), page = await left("h1"), wideBar = await pg.$eval(".rail", (e) => e.offsetWidth); await click(".burger"); await wait(500); const shut = [await shows(), await left("h1"), await left(".burger")];
    check("the menu button slides the bar away, gives the page its room, and stays put", !shut[0] && shut[1] < page - 150 && shut[2] === burger, shut.join(" "));
    await pg.reload(); await pg.waitForSelector('[data-tile="mouse"] img'); check("the bar stays away after a restart", !(await shows()));
    // Every frame is noted inside the page: measured from out here, a busy computer can miss the whole slide.
    const slide = (redraw) => pg.evaluate(async (redraw) => { const at = [], t0 = performance.now(); let drawn = false; document.querySelector(".burger").click();
      while (performance.now() - t0 < 700) { await new Promise(requestAnimationFrame); at.push(Math.round(document.querySelector(".rail").getBoundingClientRect().left)); if (redraw && !drawn && performance.now() - t0 > 60) { drawn = true; document.querySelector(redraw).click(); at.push(Math.round(document.querySelector(".rail").getBoundingClientRect().left)); } }
      return at.filter((x, i) => x !== at[i - 1]); }, redraw);
    // The slide ends slowly, so a big last step means that it was cut off.
    const whole = (p, from, to) => p[0] === from && p.at(-1) === to && p.length > 4 && Math.abs(p.at(-1) - p.at(-2)) < 30;
    const path = await slide(); check("and slides back in", whole(path, -wideBar, 0) && (await shows()), path.join(" "));
    await click('[data-tile="keyboard"]'); await pg.waitForSelector('[data-tab="rgb"]'); await wait(500);
    const away = await slide('[data-tab="rgb"]'), back = await slide('[data-tab="actuation"]');
    check("a page that redraws itself halfway doesn't cut the slide off", whole(away, 0, -wideBar) && whole(back, -wideBar, 0), `${away.join(" ")} | ${back.join(" ")}`);
    await pg.setViewport({ width: 800, height: 800 }); await wait(400); check("in a narrow window it starts closed", !(await shows()));
    await click(".burger"); await wait(450); const over = await shows() && (await left(".screen")) === 0; const free = await pg.evaluate(async () => { document.querySelector('.rail [data-action="open-mouse"]').click(); await new Promise(requestAnimationFrame); return !document.elementFromPoint(innerWidth - 40, 500)?.closest(".scrim, .rail"); });
    check("picking something there frees the page at once, while the bar still slides away", free); await wait(450); check("there it lies over the page, and closes once you pick something", over && !(await shows()) && (await pg.$(".ms-stage")) !== null);
    await click(".burger"); await wait(400); await pg.keyboard.press("Escape"); await wait(400); check("Escape closes it too", !(await shows())); await pg.setViewport({ width: 1340, height: 920 }); await wait(300); }
  // ---- themes and the desk
  await cog();
  const css = (n) => pg.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n), n), start = [await css("--accent"), await css("--s3")];
  await click('[data-theme="ember"]'); const ember = [await css("--accent"), await css("--s3"), await css("--bg-top")];
  check("a theme changes the controls and the desk together", ember[0] !== start[0] && ember[1] !== start[1], ember.join(" "));
  check("the program's own file gets every choice, with the ground color for the next start", await pg.evaluate((g) => { const c = __saved.at(-1); return c.ground === g && c.look.mat === "ember" && c.look.colors["G-Wolves Lycan 8K"] === "Violet"; }, ember[2]), JSON.stringify(await pg.evaluate(() => __saved.at(-1))));
  await click('[data-desk="infected"]'); const mixed = [await css("--accent"), await css("--s3")];
  check("another desk leaves the theme alone", mixed[0] === ember[0] && mixed[1] !== ember[1], mixed.join(" "));
  await click('[data-theme="frost"]'); check("and stays when the theme changes", (await css("--s3")) === mixed[1] && (await css("--accent")) !== ember[0]);
  await set('[data-edit="deskColor"]', "#2f6fd0"); check("your own desk color", (await pg.$("[data-desk-own][data-on]")) !== null && (await css("--s3")) !== mixed[1]);
  const mine = await css("--s3"); await pg.reload(); await pg.waitForSelector('[data-tile="mouse"] img'); await wait(300);
  check("theme, desk and mouse color are remembered after a restart", (await css("--s3")) === mine && (await pg.evaluate(() => document.documentElement.dataset.theme)) === "frost" && (await pg.evaluate(() => __photos.find((p) => /Lycan/.test(p.name)).color)) === "Violet");
  await cog(); await click('[data-desk=""]'); check("Same as theme puts it back", (await css("--s3")) !== mine && (await pg.$('[data-desk=""][aria-pressed="true"]')) !== null);
  // ---- a theme of your own, glow, text size
  await click('[data-theme="custom"]'); await set('[data-edit="customGround"]', "#402020"); await set('[data-edit="customAccent"]', "#33ddaa"); const mineToo = [await css("--accent"), await css("--panel")];
  await click('[data-action="glow"][data-glow="off"]'); check("no glow", await pg.evaluate(() => document.documentElement.hasAttribute("data-no-glow")));
  await set('[data-edit="glowColor"]', "#ff8800"); check("your own glow color", (await css("--glow-color")) === "#ff8800" && !(await pg.evaluate(() => document.documentElement.hasAttribute("data-no-glow"))));
  const px = () => pg.evaluate(() => parseFloat(getComputedStyle(document.body).fontSize)), normal = await px();
  await set('input[type="range"][data-edit="textSize"]', 150); const large = await px(); check("text size", Math.abs(large / normal - 1.5) < 0.01, `${normal} -> ${large}`); await wait(200);
  for (const s of ["bold", "calm"]) { await click(`label:has([data-edit="${s}"])`); await wait(80); }
  await pg.reload(); await pg.waitForSelector('[data-tile="mouse"] img');
  check("all of it is remembered after a restart", (await css("--accent")) === mineToo[0] && (await css("--panel")) === mineToo[1] && (await css("--glow-color")) === "#ff8800" && (await px()) === large && (await pg.evaluate(() => document.documentElement.hasAttribute("data-bold") && document.documentElement.hasAttribute("data-calm"))));
  await pg.hover('[data-tile="keyboard"] .open'); await wait(30); check("with movement off the card is up at once", (await pose("keyboard"))[0] < -4); await pg.mouse.move(700, 65);
  await click(".burger"); await wait(100); await cog(); await set('input[type="range"][data-edit="textSize"]', 100); await wait(200); for (const s of ["bold", "calm"]) { await click(`label:has([data-edit="${s}"])`); await wait(80); }
  // ---- starting and closing
  const app = () => pg.evaluate(() => ({ ...__app }));
  check("starting hidden waits for starting with Windows", await pg.$eval('[data-edit="startHidden"]', (e) => e.disabled));
  for (const s of ["openAtLogin", "startHidden", "closeToTray"]) { await click(`label:has([data-edit="${s}"])`); await wait(120); }
  let a = await app(); check("the three switches turn on", a.openAtLogin && a.startHidden && a.closeToTray && (await val('[data-edit="closeToTray"]')) === true);
  for (const s of ["startHidden", "openAtLogin", "closeToTray"]) { await click(`label:has([data-edit="${s}"])`); await wait(120); }
  a = await app(); check("and off again", !a.openAtLogin && !a.startHidden && !a.closeToTray && (await val('[data-edit="openAtLogin"]')) === false);
  // ---- updates
  await click('[data-action="update-check"]'); await pg.waitForFunction(() => /newest version/.test(document.querySelector("[data-updates]").textContent)); check("checking for updates: already the newest", true);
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

  // ---- a change made on mouse.xyz in the meantime
  await open("?only"); await pg.evaluate(() => { window.dispatchEvent(new Event("blur")); __mouse.memory.set([5, (0x55 - 5) & 255], 10); }); await wait(1700); await pg.evaluate(() => window.dispatchEvent(new Event("focus"))); await wait(900);
  await click('[data-action="open-mouse"]'); check("coming back to the hub shows what another program changed on the mouse", (await pg.$eval('[data-edit="lod"]', (e) => e.dataset.values.split(",")[e.value])) === "1.6");
  // ---- everything in one file, and the notice
  await open("?only"); await cog(); await click('[data-action="backup-save"]'); await pg.waitForFunction(() => /Everything is in "Peripheral Hub backup/.test(document.querySelector(".toast")?.textContent ?? "")); check("a backup is saved with one press", true);
  await click('[data-action="backup-open"]'); await pg.waitForSelector("[data-backup] .ask"); const q1 = await pg.$eval("[data-backup] .ask", (e) => e.textContent);
  check("before a backup is used the hub says what is in it", /20 December 2026/.test(q1) && /3 keyboard profiles, 1 Stream Deck and 2 own pictures/.test(q1) && !(await pg.evaluate(() => __calls.includes("backup-apply"))), q1);
  await click('[data-action="backup-no"]'); check("cancel changes nothing", (await pg.$("[data-backup] .ask")) === null && !(await pg.evaluate(() => __calls.includes("backup-apply"))));
  await click('[data-action="backup-open"]'); await click('[data-action="backup-yes"]'); await wait(200); check("yes brings it back", await pg.evaluate(() => __calls.includes("backup-apply")));
  await open("?only&badbackup"); await cog(); await click('[data-action="backup-open"]'); await wait(200); check("a wrong file is refused with a reason", /not a backup/.test(await pg.$eval(".toast, .problem, [role=alert]", (e) => e.textContent)) && (await pg.$("[data-backup] .ask")) === null);
  await open("?only&update"); await wait(300); check("without the switch nothing tells of a new version", !(await pg.$eval('[data-action="settings"]', (e) => /Update/.test(e.textContent))));
  await open("?only&update&tell"); await wait(300); check("with it the menu says so", await pg.$eval('[data-action="settings"]', (e) => /Update/.test(e.textContent))); await cog(); await pg.waitForSelector('[data-action="update-install"]'); check("and Settings shows what is in it at once", /Something new/.test(await pg.$eval("[data-updates]", (e) => e.textContent)));
  await open("?only&update"); await cog(); await click('[data-action="update-check"]'); await pg.waitForSelector('[data-action="update-install"]'); const told = await pg.$eval("[data-updates]", (e) => e.textContent);
  await click('[data-action="update-install"]'); await pg.waitForSelector("[data-updates] progress"); await pg.waitForSelector("[data-updates] .warn");
  check("an update is offered, shows its progress, and a damaged one is refused", /9\.9\.9/.test(told) && /Something new/.test(told) && /damaged/.test(await pg.$eval("[data-updates]", (e) => e.textContent)));
  // ---- a keyboard an older hub left with Tachyon's flag on and its mode off
  await open("?onlyflag"); await click('[data-action="open-keyboard"]'); await pg.waitForSelector('[data-edit="tachyon"]');
  check("Tachyon shows as off when the keyboard doesn't run it, and nothing is reported as wrong", (await val('[data-edit="tachyon"]')) === false && (await pg.$('[data-action="use-saved"]')) === null);
  await click('label.toggle:has([data-edit="tachyon"])');
  { const ok = await saved(), r = await runs(); check("switching it on makes the keyboard run it", ok === true && r.tachyon && (await pg.$('[data-action="use-saved"]')) === null, `${ok} ${JSON.stringify(r)}`); }
  // ---- only devices of other brands
  await pg.goto(URL_ + "?brands"); await pg.waitForSelector('[data-tile="mouse"] .open');
  check("other brands lie on the desk themselves", /Razer DeathAdder/.test(await pg.$eval('[data-tile="mouse"]', (e) => e.textContent)) && /Keychron Q1 HE/.test(await pg.$eval('[data-tile="keyboard"]', (e) => e.textContent)) && (await pg.$(".other:not(.gear)")) === null);
  await click('[data-tile="mouse"] .open'); await wait(1500); check("and open their own screen", /DeathAdder/.test(await pg.$eval("h1", (e) => e.textContent)) && (await pg.$('[data-action="track"]')) !== null);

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
