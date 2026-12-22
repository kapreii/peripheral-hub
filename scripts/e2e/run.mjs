// Drives the built app (dist-e2e) against the fake keyboard and prints what happened at each step.
import puppeteer from "puppeteer-core";
import { resolve } from "node:path";

const page_url = "http://127.0.0.1:8765/scripts/e2e/e2e.html";
const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const pg = await b.newPage();
const rawClick = pg.click.bind(pg);
// The page may redraw between finding an element and clicking it; find it again, as a person's eye would.
pg.click = async (sel, o) => { for (let i = 0; ; i++) { try { return await rawClick(sel, o); } catch (e) { if (i > 5 || !/detached|not clickable/.test(e.message)) throw e; } } };
await pg.setViewport({ width: 1500, height: 1000 });
const errors = [];
pg.on("pageerror", (e) => errors.push(e.message));
pg.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
await pg.goto(page_url);
const results = [];
const check = (name, pass, detail = "") => { results.push(`${pass ? "PASS" : "FAIL"} ${name}${detail ? " — " + detail : ""}`); };
const toast = () => pg.$eval(".toast", (t) => t.textContent).catch(() => null);
async function waitToast(re, ms = 8000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { const t = await toast(); if (t && re.test(t)) return t; await new Promise((r) => setTimeout(r, 50)); }
  return await toast();
}
const key = (m) => `.kb .key[data-matrix="${m}"]`;
async function setControl(sel, value) {
  await pg.$eval(sel, (el, v) => {
    if (el.type === "checkbox") el.checked = v; else el.value = String(v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }, value);
}
const tab = async (id) => { await pg.click(`[data-action="kb-tab"][data-tab="${id}"]`); };

try {
await pg.waitForSelector('[data-action="open-keyboard"]', { timeout: 15000 });
await pg.click('[data-action="open-keyboard"]');
await pg.waitForSelector(".kb .key", { timeout: 15000 });
check("keyboard section opens", true);

// 1. drag across Q W E R T
const Q = 0x41, T = 0x45;
const box = async (m) => { const r = await (await pg.$(key(m))).boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
const a = await box(Q), z = await box(T);
await pg.mouse.move(a.x, a.y); await pg.mouse.down();
for (let i = 1; i <= 10; i++) await pg.mouse.move(a.x + ((z.x - a.x) * i) / 10, a.y);
await pg.mouse.up();
const selected = await pg.$$eval('.kb .key[aria-pressed="true"]', (els) => els.map((e) => e.querySelector(".cap").textContent));
check("drag across Q..T selects 5 keys", selected.join(",") === "Q,W,E,R,T", selected.join(","));

// 2. per-key actuation slider (profile 2 of 4 is active on the fake board)
await setControl('input[type="range"][data-edit="keyActuation"]', 1.5);
let t = await waitToast(/Saved|could not|did not/i);
const badge = await pg.$eval(`${key(Q)} .badge-v`, (e) => e.textContent).catch(() => null);
const slider = await pg.$eval('input[type="range"][data-edit="keyActuation"]', (e) => e.value).catch(() => null);
check("per-key actuation saves and the slider keeps 1.5", /Saved/.test(t) && badge === "1.50" && slider === "1.5", `${t} | badge ${badge} | slider ${slider}`);
const outs = await pg.evaluate(() => window.__board.outputs.map((o) => [o.command, o.profile]));
check("actuation write went to the active profile (2nd)", JSON.stringify(outs.at(-1)) === JSON.stringify([0x15, 1]), JSON.stringify(outs.at(-1)));

// 3. default actuation slider
await setControl('input[type="range"][data-edit="actuation"]', 2.2);
t = await waitToast(/Saved|could not|did not/i);
const def = await pg.$eval('input[type="range"][data-edit="actuation"]', (e) => e.value);
check("default actuation saves and stays at 2.2", /Saved/.test(t) && def === "2.2", `${t} | ${def}`);

// 4. Tachyon on, then off
for (const want of [true, false]) {
  await setControl('input[data-edit="tachyon"]', want);
  t = await waitToast(/Saved|could not|did not/i);
  const on = await pg.$eval('input[data-edit="tachyon"]', (e) => e.checked);
  check(`Tachyon ${want ? "on" : "off"} saves and the switch stays`, /Saved/.test(t) && on === want, `${t} | ${on}`);
}

// 5. Rapid Trigger default toggle and per-key
await tab("rapid");
for (const want of [true, false]) {
  await setControl('input[data-edit="rtEnabled"]', want);
  t = await waitToast(/Saved|could not|did not/i);
  const on = await pg.$eval('input[data-edit="rtEnabled"]', (e) => e.checked);
  check(`Rapid Trigger default ${want ? "on" : "off"} stays`, /Saved/.test(t) && on === want, `${t} | ${on}`);
}
await setControl('input[data-edit="keyRtEnabled"]', true);
t = await waitToast(/Saved|could not|did not/i);
const rtOn = await pg.$eval('input[data-edit="keyRtEnabled"]', (e) => e.checked);
check("per-key Rapid Trigger on for the selected keys stays", /Saved/.test(t) && rtOn, `${t} | ${rtOn}`);
await setControl('input[type="range"][data-edit="keyRtSensitivity"]', 0.5);
t = await waitToast(/Saved|could not|did not/i);
const sens = await pg.$eval('input[type="range"][data-edit="keyRtSensitivity"]', (e) => e.value);
check("per-key Rapid Trigger sensitivity stays at 0.5", /Saved/.test(t) && sens === "0.5", `${t} | ${sens}`);

// 6. RGB brightness, effect, colour
await tab("rgb");
await setControl('input[type="range"][data-edit="rgbBrightness"]', 40);
t = await waitToast(/Saved|could not|did not/i);
const bri = await pg.$eval('input[type="range"][data-edit="rgbBrightness"]', (e) => e.value);
check("RGB brightness saves and stays at 40", /Saved/.test(t) && bri === "40", `${t} | ${bri}`);
await setControl('select[data-edit="rgbEffect"]', "wave");
t = await waitToast(/Saved|could not|did not/i);
const eff = await pg.$eval('select[data-edit="rgbEffect"]', (e) => e.value);
check("RGB effect saves and stays on Wave", /Saved/.test(t) && eff === "wave", `${t} | ${eff}`);
{ const glow = () => pg.$eval('.kb .key[data-matrix="97"]', (e) => getComputedStyle(e).getPropertyValue("--glow")); await pg.bringToFront(); const g1 = await glow(); await new Promise((r) => setTimeout(r, 700)); const g2 = await glow();
check("the wave preview moves", g1 !== g2, `${g1} -> ${g2}`); }
await setControl('input[data-edit="keyColor"]', "#ff0000");
t = await waitToast(/Saved|could not|did not/i);
check("RGB colour saves", /Saved/.test(t), t);

// 7. Advanced keys: SOCD on A + D, starting from an empty profile
await tab("advanced");
const empty = await pg.$eval(".panel", (p) => p.textContent);
check("an empty advanced-key profile is not an error", !/could not be read/i.test(empty));
await pg.click('[data-action="clear-selection"]').catch(() => {});
for (const m of [0x61, 0x63]) await pg.click(key(m));
await pg.click('[data-action="akc-kind"][data-kind="socd"]');
await pg.click('[data-action="akc-save"]');
t = await waitToast(/Saved|could not|did not/i);
const listed = await pg.$$eval(".akc-list li", (els) => els.map((e) => e.textContent));
check("Snappy Tappy on A + D saves and is listed", /Saved/.test(t) && listed.some((x) => /A \+ D/.test(x)), `${t} | ${listed.join(" / ")}`);
await pg.click('.akc-list [data-action="akc-remove"]');
t = await waitToast(/Saved|could not|did not/i);
const after = await pg.$$eval(".akc-list li", (els) => els.length);
check("removing it leaves no advanced keys", /Saved/.test(t) && after === 0, `${t} | ${after}`);

// 8. Remap: pick F1, click Esc, then right-click Esc to restore
await tab("remap");
await pg.click('.palette [data-action="pick-code"][data-code="55"]');
await pg.click(key(0x20));
t = await waitToast(/Saved|could not|did not|not/i);
const esc1 = await pg.$eval(`${key(0x20)} .bound`, (e) => e.textContent).catch(() => null);
check("Esc remapped to F1", /Saved/.test(t) && esc1 === "F1", `${t} | ${esc1}`);
await pg.click(key(0x20), { button: "right" });
t = await waitToast(/Saved|could not|did not/i);
const esc2 = await pg.$eval(`${key(0x20)} .bound`, (e) => e.textContent).catch(() => null);
check("right-click puts Esc back", /Saved/.test(t) && esc2 === null, `${t} | ${esc2}`);

// 9. diagnostics
await pg.click("details.diag summary");
await pg.click('[data-action="copy-diag"]');
const diag = await pg.$eval("details.diag textarea", (e) => e.value);
check("diagnostics lists firmware, profile and HID traffic", /firmware 2\.14\.2/.test(diag) && /output#/.test(diag) && /input#/.test(diag), diag.split("\n").slice(0, 3).join(" / "));

// 10. mouse: sliders and switches keep the new value
await pg.click('[data-action="home"]');
await pg.waitForSelector('[data-action="open-mouse"]');
await pg.click('[data-action="open-mouse"]');
await pg.waitForSelector('[data-edit="sleep"]', { timeout: 10000 });
for (const [sel, val, label] of [['input[type="range"][data-edit="sleep"]', 120, "sleep 120 s"], ['input[type="range"][data-edit="angle"]', -5, "angle -5"]]) {
  await setControl(sel, val);
  t = await waitToast(/Saved|could not|did not|refus/i);
  const v = await pg.$eval(sel, (e) => e.value);
  check(`mouse ${label} saves and stays`, /Saved/.test(t) && v === String(val), `${t} | ${v}`);
}
for (const want of [true, false]) {
  await setControl('input[data-edit="longRange"]', want);
  t = await waitToast(/Saved|could not|did not|refus/i);
  const on = await pg.$eval('input[data-edit="longRange"]', (e) => e.checked);
  check(`mouse long distance ${want ? "on" : "off"} stays`, /Saved/.test(t) && on === want, `${t} | ${on}`);
}
} catch (e) { check("run finished", false, e.message); }
await pg.screenshot({ path: process.argv[2] ?? "/tmp/e2e-last.png" });
check("no page errors", errors.length === 0, errors.join(" | "));
console.log(results.join("\n"));
await b.close();
process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);
