// Things that broke, or could break, in real use: quick changes in a row, slow boards, redraws that lose
// what you typed, a sleeping mouse, another keyboard model. One fresh page per scenario.
import puppeteer from "puppeteer-core";
const URL_ = process.env.E2E_URL ?? "http://127.0.0.1:8765/scripts/e2e/e2e.html";
const only = process.argv[2];
const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const results = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const key = (m) => `.kb .key[data-matrix="${m}"]`;
async function scenario(name, query, run, open = "keyboard") {
  if (only && !name.includes(only)) return;
  const own = await b.createBrowserContext(), pg = await own.newPage(); // nothing remembered from the last one
const rawClick = pg.click.bind(pg);
// The page may redraw between finding an element and clicking it; find it again, as a person's eye would.
pg.click = async (sel, o) => { for (let i = 0; ; i++) { try { return await rawClick(sel, o); } catch (e) { if (i > 5 || !/detached|not clickable/.test(e.message)) throw e; } } };
  await pg.setViewport({ width: 1500, height: 1000 });
  const errors = [];
  pg.on("pageerror", (e) => errors.push(e.message));
  const h = {
    pg, errors,
    tab: (id) => pg.click(`[data-action="kb-tab"][data-tab="${id}"]`),
    // Found and changed in one go: the page may redraw between two calls, and the old element then reaches nobody.
    set: (sel, value) => pg.evaluate((sel, v) => {
      const el = document.querySelector(sel);
      if (!el) throw new Error(`no ${sel}`);
      if (el.type === "checkbox") el.checked = v; else el.value = String(v);
      el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true }));
    }, sel, value),
    val: (sel) => pg.$eval(sel, (e) => (e.type === "checkbox" ? e.checked : e.value)).catch(() => null),
    toast: () => pg.$eval(".toast", (t) => t.textContent).catch(() => null),
    async done(ms = 9000) { // the last message is final (not "Saving…") and stays that way
      const end = Date.now() + ms; let t = null;
      while (Date.now() < end) { t = await h.toast(); if (t && !/…$/.test(t)) return t; await sleep(40); }
      return t;
    },
  };
  try {
    await pg.goto(URL_ + query);
    if (open) { await pg.waitForSelector(`[data-action="open-${open}"]`, { timeout: 20000 }); await pg.click(`[data-action="open-${open}"]`); }
    if (open === "keyboard" && !query.includes("pid")) await pg.waitForSelector(".kb .key", { timeout: 10000 });
    if (open === "mouse") await pg.waitForSelector('[data-edit="sleep"]', { timeout: 10000 });
    const r = await run(h);
    results.push(`${r.pass && !errors.length ? "PASS" : "FAIL"} ${name} — ${r.detail}${errors.length ? " | page errors: " + errors.join("; ") : ""}`);
  } catch (e) { results.push(`FAIL ${name} — threw: ${e.message}`); }
  await own.close();
}

await scenario("overlap: two changes in quick succession both land", "", async ({ pg, set, val }) => {
  await set('input[type="range"][data-edit="actuation"]', 1.8);
  await sleep(15);
  await set('input[data-edit="tachyon"]', true);
  await sleep(6000);
  const r = [await val('input[type="range"][data-edit="actuation"]'), await val('input[data-edit="tachyon"]')];
  return { pass: r[0] === "1.8" && r[1] === true, detail: JSON.stringify(r) };
});
await scenario("form: advanced-key form keeps its choices when you select keys", "", async ({ pg, tab, val }) => {
  await tab("advanced");
  await pg.click('[data-action="akc-kind"][data-kind="modTap"]');
  await pg.select('[data-akc-field="holdKey"]', "10");
  await pg.click(key(0x61));
  const v = await val('[data-akc-field="holdKey"]');
  return { pass: v === "10", detail: `hold key ${v}` };
});
await scenario("form: a refused advanced key keeps the form and selection", "", async ({ pg, tab, done }) => {
  await tab("advanced");
  await pg.click(key(0x61));
  await pg.click('[data-action="akc-kind"][data-kind="toggleKey"]');
  await pg.evaluate(() => { window.__board.ignoreWrites = true; });
  await pg.click('[data-action="akc-save"]');
  const t = await done(); await sleep(200);
  const form = !!(await pg.$(".akc-form")), sel = (await pg.$$('.kb .key[aria-pressed="true"]')).length;
  return { pass: form && sel === 1, detail: `${t} | form ${form} | selected ${sel}` };
});
await scenario("remap: saves on a board that shows writes late", "", async ({ pg, tab, done }) => {
  await tab("remap");
  await pg.click('.palette [data-code="56"]'); await pg.click(key(0x20));
  const t = await done();
  return { pass: /Saved/.test(t), detail: t };
});
await scenario("remap: switching profile on the keyboard does not mix profiles", "", async ({ pg, tab, done }) => {
  await tab("remap");
  await pg.evaluate(() => { window.__board.active = 0; }); // the user switched with Fn on the keyboard
  await pg.click('.palette [data-code="56"]'); await pg.click(key(0x20));
  const t = await done(); await sleep(500);
  const q = await pg.evaluate(() => { const l = window.__layers[1][0]; /* row 2: skip rows 0,1 (25 bytes each) */ return l[2 * 25 + 4 + 1]; });
  return { pass: q === 17, detail: `${t} | Q on profile 2 is now code ${q} (17 = Q, 55 = profile 1's F1)` };
});
await scenario("profiles: a keyboard with one profile gets a second, edits it, and gives it back", "?one", async ({ pg, tab, set, val, done }) => {
  const steps = [], ask = (f) => pg.evaluate(f), slots = () => pg.$$eval('[data-action="profile"]', (b) => b.map((x) => x.textContent + (x.getAttribute("aria-pressed") === "true" ? "*" : "")).join());
  await tab("profiles");
  steps.push([/1 of 4/.test(await pg.$eval(".panel", (e) => e.textContent)), "counts one"]);
  await pg.click('[data-action="profile-new"]');
  await pg.keyboard.type("Ranked"); // the suggested name is selected, ready to be typed over
  await pg.click('[data-action="profile-create"][data-start="copy"]'); let t = await done(); await sleep(400);
  steps.push([/Saved/.test(t) && (await slots()) === "Main,Ranked*", `made and switched to: ${t} | ${await slots()}`]);
  const q = await ask(() => window.__layers[1]?.[0]?.[2 * 25 + 4 + 1]);
  steps.push([q === 55, `keys came along (${q})`]);
  await tab("actuation"); await set('input[type="range"][data-edit="actuation"]', 1.3); await done(); await sleep(300);
  const depth = () => ask(() => [0, 1].map((p) => String([...window.__board.get(0x27, p)].slice(2, 6))));
  { const [a, b] = await depth(); steps.push([a !== b, "editing it leaves the first alone"]); }
  await ask(() => { window.__board.query(0x17, 0); window.__board.query(0x26, 0); }); // the profile keys on the keyboard
  await sleep(3500);
  steps.push([(await val('input[type="range"][data-edit="actuation"]')) === "4", `follows the keyboard's own switch (${await val('input[type="range"][data-edit="actuation"]')} mm)`]);
  await tab("profiles"); await pg.click('[data-action="profile"][data-slot="1"]'); t = await done(); await sleep(300);
  steps.push([(await slots()) === "Main,Ranked*", `switches back: ${await slots()}`]);
  await pg.click('[data-action="profile-delete-ask"]'); await pg.click('[data-action="profile-delete"]'); t = await done(); await sleep(400);
  steps.push([/Saved/.test(t) && (await slots()) === "Main*" && (await ask(() => window.__board.count)) === 1, `deleted: ${t} | ${await slots()}`]);
  return { pass: steps.every(([ok]) => ok), detail: steps.filter(([ok]) => !ok).map(([, d]) => d).join("; ") || `${steps.length} steps` };
});
await scenario("profiles: a new one that can't be filled leaves nothing behind and keeps the typed name", "?one", async ({ pg, tab, done }) => {
  await tab("profiles");
  await pg.evaluate(() => { window.__board.refuse = (read, p) => p === 1 && read === 0x27; });
  await pg.click('[data-action="profile-new"]'); await pg.keyboard.type("Ranked"); await pg.click('[data-action="profile-create"][data-start="copy"]');
  const t = await done(); await sleep(300);
  const [count, name] = [await pg.evaluate(() => window.__board.count), await pg.$eval("[data-new-profile]", (e) => e.value).catch(() => null)];
  return { pass: !/^Saved/.test(t) && count === 1 && name === "Ranked", detail: `${t} | ${count} profile(s), name "${name}"` };
});
await scenario("profiles: older firmware shows its four slots and no buttons it can't serve", "?fw=old", async ({ pg, tab }) => {
  await tab("profiles");
  const n = (await pg.$$('[data-action="profile"]')).length, b = (await pg.$$('[data-action="profile-new"], [data-action="profile-delete-ask"]')).length;
  return { pass: n === 4 && b === 0, detail: `${n} slots, ${b} buttons` };
});
await scenario("rapid: the sensitivity slider works when the key's Rapid Trigger was off", "", async ({ pg, tab, set, val, done }) => {
  await tab("rapid"); await pg.click(key(0x61));
  await set('input[type="range"][data-edit="keyRtSensitivity"]', 0.7);
  const t = await done();
  const v = await val('input[type="range"][data-edit="keyRtSensitivity"]');
  return { pass: v === "0.7", detail: `${t} | slider ${v}` };
});
await scenario("rapid: an out-of-range sensitivity is refused, not written", "", async ({ pg, tab, set, done }) => {
  await tab("rapid"); await pg.click(key(0x61));
  await set('input[data-edit="keyRtEnabled"]', true); await done(); await sleep(300);
  const before = await pg.evaluate(() => window.__board.outputs.length);
  await set('input[type="number"][data-edit="keyRtSensitivity"]', 99);
  const t = await done(); await sleep(300);
  const after = await pg.evaluate(() => window.__board.outputs.length);
  return { pass: after === before && /between/.test(t), detail: `${t} | writes ${after - before}` };
});
await scenario("drag: a fast sweep doesn't skip keys", "", async ({ pg }) => {
  const c = async (m) => { const r = await (await pg.$(key(m))).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  const [ax, ay] = await c(0x41), [bx, by] = await c(0x4a);
  await pg.mouse.move(ax, ay); await pg.mouse.down(); await pg.mouse.move(bx, by); await pg.mouse.up();
  const sel = await pg.$$eval('.kb .key[aria-pressed="true"] .cap', (e) => e.map((x) => x.textContent).join(""));
  return { pass: sel === "QWERTYUIOP", detail: sel };
});
await scenario("redraw: the key list keeps its scroll position", "", async ({ pg, tab }) => {
  await tab("remap");
  await pg.$eval(".palette", (p) => { p.scrollTop = 600; });
  const before = await pg.$eval(".palette", (p) => p.scrollTop);
  await pg.$eval('.palette [data-code="193"]', (c) => c.click());
  const after = await pg.$eval(".palette", (p) => p.scrollTop);
  return { pass: before > 0 && after === before, detail: `${before} -> ${after}` };
});
await scenario("redraw: keyboard focus stays on the control you changed", "", async ({ pg, done }) => {
  await pg.focus('input[data-edit="tachyon"]'); await pg.keyboard.press("Space");
  await done(); await sleep(200);
  const f = await pg.evaluate(() => document.activeElement?.dataset?.edit ?? document.activeElement?.tagName);
  return { pass: f === "tachyon", detail: `focus on ${f}` };
});
await scenario("redraw: Diagnostics stays open after a save", "", async ({ pg, set, done }) => {
  await pg.click("details.diag summary");
  await set('input[data-edit="tachyon"]', true); await done(); await sleep(200);
  const open = await pg.$eval("details.diag", (d) => d.open);
  return { pass: open, detail: `open ${open}` };
});
await scenario("toast: a success message goes away by itself", "", async ({ set, done, toast }) => {
  await set('input[data-edit="tachyon"]', true); const t = await done(); await sleep(6000);
  const left = await toast();
  return { pass: /Saved/.test(t) && left === null, detail: `after 6 s: ${left}` };
});
await scenario("privacy: diagnostics hide the serial number", "", async ({ pg }) => {
  await pg.click("details.diag summary"); await sleep(100);
  const text = await pg.$eval("details.diag textarea", (e) => e.value);
  const serialHex = Buffer.from("A03B2417W0042H1337").toString("hex");
  return { pass: text.length > 200 && !text.includes(serialHex), detail: `serial in log: ${text.includes(serialHex)}` };
});
await scenario("other board: an 80HE is not shown or edited with the 60HE picture", "?pid=1400", async ({ pg }) => {
  await sleep(1500);
  const kb = !!(await pg.$(".kb .key"));
  return { pass: !kb, detail: `60HE keyboard picture shown: ${kb}` };
});
await scenario("start: says it is reading, not 'Not detected', while it reads", "?mouse=asleep", async ({ pg }) => {
  await sleep(1200);
  const t = await pg.$eval('[data-tile="mouse"]', (e) => e.textContent), k = await pg.$eval('[data-tile="keyboard"]', (e) => e.textContent);
  return { pass: !/Not detected/.test(t + k), detail: `keyboard: "${k}" mouse: "${t}"` };
}, null);
await scenario("asleep mouse: says so, then picks the mouse up when it wakes", "?mouse=asleep", async ({ pg }) => {
  await sleep(9000);
  const body = await pg.$eval("#app", (e) => e.innerText);
  await pg.evaluate(() => { window.__mouse.silent = false; });
  await pg.mouse.move(200, 200); await pg.mouse.move(300, 300); await sleep(3500); await pg.mouse.move(400, 300); await sleep(2000);
  const woke = !!(await pg.$('[data-tile="mouse"] .battery'));
  return { pass: /asleep/i.test(body) && woke, detail: `mentions asleep: ${/asleep/i.test(body)} | picked up after waking: ${woke}` };
}, null);

await scenario("slider: dragging one with the mouse while another change finishes keeps the drag", "", async ({ pg, set, val }) => {
  await pg.click(key(0x61));
  await pg.$eval('input[type="range"][data-edit="actuation"]', (e) => e.scrollIntoView({ block: "center" }));
  const r = await (await pg.$('input[type="range"][data-edit="actuation"]')).boundingBox();
  const y = r.y + r.height / 2;
  await set('input[data-edit="tachyon"]', true); // takes a moment to save
  await pg.mouse.move(r.x + r.width - 12, y); await pg.mouse.down();
  for (let i = 1; i <= 12; i++) { await pg.mouse.move(r.x + r.width - 12 - (i * r.width) / 24, y); await sleep(120); }
  await pg.mouse.up(); await sleep(2500);
  const v = Number(await val('input[type="range"][data-edit="actuation"]')), t = await val('input[data-edit="tachyon"]');
  const stored = await pg.evaluate(() => [...window.__board.store.get("39:1")]);
  return { pass: v > 1.7 && v < 2.4 && t === true, detail: `slider ${v}, Tachyon ${t}, board ${stored.slice(0, 8)}` };
});
await scenario("typing: a number box keeps what you are typing when the page refreshes", "", async ({ pg, set, val }) => {
  const box = 'input[type="number"][data-edit="actuation"]';
  await pg.focus(box); await pg.keyboard.down("Control"); await pg.keyboard.press("a"); await pg.keyboard.up("Control");
  await set('input[data-edit="tachyon"]', true); await sleep(2500); // the page redraws while the box is selected…
  await pg.keyboard.type("1.2");
  await set('input[data-edit="tachyon"]', false); await sleep(2500); // …and again while it is half typed
  const typed = await val(box); await pg.keyboard.press("Enter"); await sleep(2500);
  return { pass: typed === "1.2" && (await val(box)) === "1.2", detail: `while typing ${typed}, after Enter ${await val(box)}` };
});
await scenario("typing: a refused number shows why and goes back", "", async ({ pg, toast, val }) => {
  const box = 'input[type="number"][data-edit="actuation"]';
  await pg.focus(box); await pg.keyboard.down("Control"); await pg.keyboard.press("a"); await pg.keyboard.up("Control"); await pg.keyboard.type("9"); await pg.click(".panel h2"); await sleep(300);
  const t = await toast();
  return { pass: /between 0.1 and 4.0/.test(t ?? "") && (await val(box)) === "4", detail: `${t} | box ${await val(box)}` };
});
await scenario("unplug: pulling the cable mid-save, then plugging back in, recovers", "", async ({ pg, set }) => {
  await set('input[data-edit="tachyon"]', true); await sleep(20);
  await pg.evaluate(() => window.__plug(false)); await sleep(6000);
  const gone = await pg.$eval("#app", (e) => !/Wooting/.test(e.innerText));
  await pg.evaluate(() => window.__plug(true)); await sleep(2500);
  const back = !!(await pg.$(".kb .key")) || !!(await pg.$('[data-action="open-keyboard"]'));
  return { pass: gone && back, detail: `gone ${gone}, back ${back}` };
});
await scenario("click: a redraw between press and release does not swallow the click", "", async ({ pg, set }) => {
  const t = await (await pg.$('[data-tab="rgb"]')).boundingBox();
  await set('input[data-edit="tachyon"]', true);
  await pg.mouse.move(t.x + 20, t.y + 10); await pg.mouse.down(); await sleep(2500); await pg.mouse.up(); await sleep(200);
  const open = await pg.$eval('[data-tab="rgb"]', (e) => e.getAttribute("aria-selected"));
  const saved = await pg.evaluate(() => [...window.__board.store.get("39:1")].length);
  return { pass: open === "true", detail: `RGB tab opened: ${open}, base bytes ${saved}` };
});
await scenario("layout: the keyboard stays in view while you scroll the key list", "", async ({ pg, tab }) => {
  await pg.setViewport({ width: 1220, height: 880 });
  await tab("remap");
  await pg.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await sleep(150);
  const k = await (await pg.$(key(0x20))).boundingBox();
  return { pass: k.y >= 0 && k.y < 400, detail: `Esc key at y=${Math.round(k.y)}` };
});
await scenario("drag and drop: a key from the list onto the board", "", async ({ pg, tab, done }) => {
  await tab("remap");
  const chip = await pg.$('.palette [data-code="50"]');
  await chip.evaluate((e) => e.scrollIntoView({ block: "center" }));
  const c = await chip.boundingBox(), k = await (await pg.$(key(0x20))).boundingBox();
  await pg.mouse.move(c.x + 10, c.y + 10); await pg.mouse.down();
  for (let i = 1; i <= 10; i++) await pg.mouse.move(c.x + 10 + ((k.x + 20 - c.x - 10) * i) / 10, c.y + 10 + ((k.y + 20 - c.y - 10) * i) / 10);
  for (let i = 0; i < 6; i++) { await pg.mouse.move(k.x + 20 + i, k.y + 20); await sleep(50); }
  await pg.mouse.up();
  const t = await done(); await sleep(200);
  const bound = await pg.$eval(`${key(0x20)} .bound`, (e) => e.textContent).catch(() => null);
  return { pass: /Saved/.test(t ?? "") && bound === "` ~", detail: `${t} | Esc is now ${bound}` };
});
await scenario("restore: one click asks, Cancel writes nothing, Yes restores", "", async ({ pg, tab, done }) => {
  await tab("remap");
  await pg.click('.palette [data-code="56"]'); await pg.click(key(0x20)); await done(); await sleep(300);
  await pg.click('[data-action="remap-restore-ask"]'); await pg.click('[data-action="remap-restore-cancel"]');
  const kept = await pg.$eval(`${key(0x20)} .bound`, (e) => e.textContent).catch(() => null);
  await pg.click('[data-action="remap-restore-ask"]'); await pg.click('[data-action="remap-restore"]'); await sleep(2500);
  const after = await pg.$(`${key(0x20)} .bound`);
  return { pass: kept === "F2" && !after, detail: `after cancel ${kept}, after yes ${after ? "still remapped" : "default"}` };
});
// Many players switch Windows' animation effects off. The hub's cards and sidebar have to glide all the same, unless its own switch says no.
const glide = (pg, sel, ms = 700) => pg.evaluate((sel, ms) => new Promise((done) => { const seen = [], end = performance.now() + ms; const look = () => { seen.push(new DOMMatrix(getComputedStyle(document.querySelector(sel)).transform)); performance.now() < end ? requestAnimationFrame(look) : done(seen.map((m) => [Math.round(m.m41 * 10) / 10, Math.round(m.m42 * 10) / 10])); }; look(); }), sel, ms);
for (const calm of [false, true]) await scenario(`movement: with Windows' animations off, cards and sidebar ${calm ? "still obey the hub's own switch" : "glide"}`, "", async ({ pg }) => {
  await pg.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
  if (calm) await pg.evaluate(() => document.documentElement.toggleAttribute("data-calm", true));
  await pg.mouse.move(700, 40); await sleep(600); const box = await (await pg.$('[data-tile="mouse"]')).boundingBox();
  const up = glide(pg, '[data-tile="mouse"]'); await pg.mouse.move(box.x + 60, box.y + 200); const ys = [...new Set((await up).map((p) => p[1]))];
  if (calm) { return { pass: ys.length <= 2 && ys.includes(-10), detail: `card at ${ys.join(", ")}` }; }
  const out = glide(pg, ".rail"); await pg.evaluate(() => document.querySelector(".rail ~ .burger, .burger").click()); const xs = [...new Set((await out).map((p) => p[0]))];
  const page = glide(pg, ".screen"); await pg.evaluate(() => [...document.querySelectorAll(".burger")].at(-1).click()); const back = [...new Set((await page).map((p) => p[0]))];
  const between = (a, lo, hi) => a.filter((v) => v > lo && v < hi).length;
  return { pass: between(ys, -10, 0) >= 5 && between(xs, -260, 0) >= 5 && between(back, -260, 0) >= 5, detail: `card ${ys.slice(0, 7)}… | bar out ${xs.slice(0, 6)}… | page back ${back.slice(0, 6)}…` };
}, null);
await scenario("back: always there on every page, with the sidebar out or away, in wide and narrow windows", "?gear", async ({ pg }) => {
  const seen = () => pg.evaluate(() => { const b = document.querySelector(".back"); return !!b && b.checkVisibility({ visibilityProperty: true }) && b.getBoundingClientRect().width >= 24; });
  const burger = async () => { await pg.evaluate(() => [...document.querySelectorAll(".burger")].find((b) => b.checkVisibility({ visibilityProperty: true })).click()); await sleep(450); };
  const go = (a) => pg.evaluate((a) => document.querySelector(`[data-action="${a}"]`).click(), a), got = [];
  got.push(await seen()); // home, bar out
  await go("open-mouse"); await sleep(400); got.push(await seen()); // bar out: there
  await burger(); got.push(await seen()); // bar away: there
  const clear = await pg.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(), b = r(".back"), m = [...document.querySelectorAll(".burger")].find((x) => x.checkVisibility({ visibilityProperty: true })).getBoundingClientRect(), h = r("h1"); return m.right <= b.left && b.right <= h.left; });
  await burger(); got.push(await seen()); await burger(); got.push(await seen());
  const still = await pg.evaluate(async () => { const at = () => { const b = document.querySelector(".back").getBoundingClientRect(), h = document.querySelector("h1").getBoundingClientRect(); return Math.round(h.left - b.left); }, seen = new Set([at()]), t0 = performance.now(); [...document.querySelectorAll(".burger")].find((b) => b.checkVisibility({ visibilityProperty: true })).click(); while (performance.now() - t0 < 500) { await new Promise(requestAnimationFrame); seen.add(at()); } return [...seen]; });
  await burger(); // the title never jumps sideways to make room for it
  await pg.click(".back"); await sleep(400); const home = (await pg.$(".desk")) !== null; got.push(await seen()); // it leads home, where there is none
  await go("open-keyboard"); await sleep(500); got.push(await seen()); await burger(); // and the bar is out again for the narrow window
  await pg.setViewport({ width: 800, height: 900 }); await sleep(400); got.push(await seen()); await burger(); got.push(await seen());
  const want = [false, true, true, true, true, false, true, true, true];
  await pg.setViewport({ width: 1340, height: 900 }); await sleep(300); const missing = [];
  for (const a of ["home", "open-sound", "home", "open-deck", "home", "open-camera", "home", "open-pad", "home", "settings"]) { await go(a); await sleep(500); if (a !== "home" && !(await seen())) missing.push(a); }
  const out = await pg.evaluate(() => document.querySelector(".rail").checkVisibility({ visibilityProperty: true })); // opened in the narrow window: picking pages in a wide one must not close it
  return { pass: home && clear && still.length === 1 && !missing.length && out && JSON.stringify(got) === JSON.stringify(want), detail: `${got.map(Number).join("")} (want ${want.map(Number).join("")}), leads home ${home}, clear of its neighbours ${clear}, distance to the title ${still}, menu stays out ${out}, missing on: ${missing.join(", ") || "none"}` };
}, null);
// A wireless mouse on a cable is a second USB device; its receiver stays plugged in.
const facts = async (pg) => (await pg.waitForSelector('[data-view="home"]')) && pg.evaluate(() => document.querySelector('[data-view="home"]').textContent.replace(/\s+/g, " "));
for (const [kind, name, wait] of [["data", "a mouse that moves to its cable keeps working, and says it charges", 2500], ["power", "a cable that only charges leaves the mouse on its receiver", 5000], ["slow", "a cable that needs a moment is asked again", 9000]]) await scenario(`cable: ${name}`, "?receiver", async ({ pg, set, val, done }) => {
  const press = (a) => pg.evaluate((a) => document.querySelector(`[data-action="${a}"]`).click(), a), sees = async () => (await facts(pg));
  await press("home"); await sleep(300); await pg.evaluate((k) => window.__cable(k), kind); await sleep(wait);
  const on = await sees(); await press("open-mouse"); await sleep(300); await set('input[data-edit="spdtLeft"]', true); const said = await done(4000);
  const by = await pg.evaluate(() => window.__cabled.sent.some((p) => p[0] === 7) ? "cable" : "receiver"), kept = await pg.evaluate(() => window.__mouse.memory[8]);
  await press("home"); await pg.evaluate(() => window.__cable(null)); await sleep(2500); const off = await sees();
  return { pass: /charging/i.test(on) && /1600/.test(on) && !/did not answer/.test(on) && /Saved/.test(said) && kept === 1 && by === (kind === "power" ? "receiver" : "cable") && /1600/.test(off) && !/charging|did not answer/i.test(off), detail: `${on.slice(on.indexOf("G-Wolves"), on.indexOf("G-Wolves") + 110)} | ${said} through the ${by} | unplugged: ${off.slice(off.indexOf("G-Wolves"), off.indexOf("G-Wolves") + 80)}` };
}, "mouse");
await scenario("cable: starting with the mouse already on its cable", "?receiver", async ({ pg }) => {
  await pg.evaluate(() => { const press = (a) => document.querySelector(`[data-action="${a}"]`).click(); press("home"); }); await pg.evaluate(() => window.__cable("data")); await sleep(1200);
  await pg.evaluate(() => { document.querySelector('[data-action="rescan"]').click(); }); await sleep(1500); const t = await facts(pg);
  return { pass: /1600/.test(t) && /charging/i.test(t), detail: t.slice(t.indexOf("G-Wolves"), t.indexOf("G-Wolves") + 110) };
}, "mouse");
await scenario("mouse: flipping both SPDT switches quickly sets both", "", async ({ set, val }) => {
  await set('input[data-edit="spdtLeft"]', true); await set('input[data-edit="spdtRight"]', true); await sleep(2500);
  const r = [await val('input[data-edit="spdtLeft"]'), await val('input[data-edit="spdtRight"]')];
  return { pass: r[0] && r[1], detail: JSON.stringify(r) };
}, "mouse");
await scenario("mouse: dragging the DPI slider saves the DPI it shows", "", async ({ pg, val }) => {
  const sel = 'input[type="range"][data-edit="dpi"][data-stage="0"]', box = 'input[type="number"][data-edit="dpi"][data-stage="0"]';
  await pg.waitForSelector(".ms-stage img"); await sleep(200); // its arrival redraws the page once
  await pg.$eval(sel, (e) => e.scrollIntoView({ block: "center" }));
  const r = await (await pg.$(sel)).boundingBox(), y = r.y + r.height / 2;
  await pg.mouse.move(r.x + 12 + (r.width - 24) * 0.41, y); await pg.mouse.down();
  await pg.mouse.move(r.x + r.width * 0.7, y, { steps: 8 }); const shown = await val(box); await pg.mouse.up(); await sleep(2000);
  const m = await pg.evaluate(() => { const a = window.__mouse.memory; return a[6912] + a[6913] * 256 + ((a[6916] & 12) >> 2) * 65536 + 1; });
  return { pass: Number(shown) === m && m > 3200, detail: `shown while dragging ${shown}, stored in the mouse ${m}, box now ${await val(box)}` };
}, "mouse");
await scenario("mouse: the last Left Click can't be removed, even by quick changes", "", async ({ pg, set }) => {
  await pg.evaluate(() => { [[1, 1], [1, 2], [1, 4], [1, 8], [1, 16]].forEach(([t, p], i) => window.__mouse.memory.set([t, p, 0, (0x55 - t - p) & 255], 96 + i * 4)); });
  const press = (a) => pg.evaluate((a) => document.querySelector(`[data-action="${a}"]`).click(), a);
  await sleep(1500); await press("home"); await press("rescan"); await sleep(1500); await press("open-mouse");
  await set('select[data-button="right"]', "left"); // now two Left Clicks
  await set('select[data-button="left"]', "right"); await set('select[data-button="right"]', "right"); // would leave none
  await sleep(3000);
  const codes = await pg.evaluate(() => [0, 1].map((i) => window.__mouse.memory[96 + i * 4 + 1]));
  return { pass: codes.includes(1), detail: `left button code ${codes[0]}, right button code ${codes[1]} (1 = Left Click)` };
}, "mouse");
await scenario("focus: Tab after typing goes on to the next field on every screen", "?gear&cable", async ({ pg }) => {
  const went = [], go = (s) => pg.evaluate((s) => document.querySelector(s).click(), s);
  const tab = async (sel, text, want) => { await pg.evaluate((s) => document.querySelector(s).scrollIntoView({ block: "center" }), sel); await pg.click(sel, { count: 3 }); await pg.keyboard.type(text); await pg.keyboard.press("Tab"); await sleep(700); const at = await pg.evaluate(() => { const e = document.activeElement; return e === document.body ? "lost" : e.dataset.edit ?? e.dataset.action ?? e.tagName; }); if (want ? at !== want : at === "lost") went.push(`${sel}: ${at}`); };
  await go('[data-action="settings"]'); await sleep(200); await tab('input[type=number][data-edit="textSize"]', "110"); await tab('input[type=number][data-edit="textSize"]', "100");
  await go('.nav[data-action="open-sound"]'); await sleep(500); await tab('[data-end="in"] input[type=number][data-edit="snd-volume"]', "44", "snd-listen"); await go('[data-preset="stream"]'); await sleep(300); await tab('input[type=number][data-path="gate.threshold"]', "-40", "flt-set");
  await go('.nav[data-action="open-deck"]'); await sleep(200); await go('[data-key="1"]'); await pg.$eval('[data-edit="deck-do"]', (e) => { e.value = "mic"; e.dispatchEvent(new Event("change", { bubbles: true })); }); await sleep(400); await tab('[data-edit="deck-title"]', "Talk", "deck-color");
  return { pass: went.length === 0, detail: went.join(", ") || "never lost" };
}, "mouse");

console.log(results.join("\n"));
await b.close();
process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);
