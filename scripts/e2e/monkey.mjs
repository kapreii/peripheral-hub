// Presses, picks and types at random on every screen, with the devices pulled out and put back in between, and reports
// everything that goes wrong: errors nobody caught, "undefined" on the page, a mouse without a left click.
// node scripts/e2e/monkey.mjs [first seed] [seeds] [steps]
import puppeteer from "puppeteer-core";
const [first = 1, seeds = 4, steps = 600] = process.argv.slice(2).map(Number), URL_ = process.env.E2E_URL ?? "http://127.0.0.1:8765/scripts/e2e/e2e.html";
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"] });
let bad = 0; const problems = new Map();
for (let seed = first; seed < first + seeds; seed++) {
  const cx = await b.createBrowserContext(), pg = await cx.newPage(), log = []; await pg.setViewport({ width: 1340, height: 1000 });
  const wrong = (what) => { const k = what.split("\n")[0].slice(0, 200); if (!problems.has(k)) problems.set(k, { seed, what, before: log.slice(-6) }); bad++; };
  pg.on("pageerror", (e) => wrong(`error: ${e.stack ?? e.message}`)); pg.on("dialog", (d) => void d.dismiss());
  await pg.evaluateOnNewDocument(() => { window.open = () => null; HTMLInputElement.prototype.click = ((click) => function () { if (this.type !== "file") click.call(this); })(HTMLInputElement.prototype.click); });
  if (process.env.PROVE) await pg.evaluateOnNewDocument(() => setTimeout(() => { void Promise.reject(new Error("planted")); }, 1500)); // does it notice?
  await pg.goto(`${URL_}?gear&cable&brands2`); await pg.waitForSelector('[data-tile="keyboard"] .fact'); await new Promise((r) => setTimeout(r, 700));
  for (let i = 0; i < steps; i++) {
    const did = await pg.evaluate(async (seed, i) => {
      let x = (seed * 7919 + i * 104729) >>> 0; const rnd = (n) => { x = (Math.imul(x ^ (x >>> 15), 2246822519) + 3266489917) >>> 0; return n ? x % n : 0; }, fire = (e, t) => e.dispatchEvent(new Event(t, { bubbles: true }));
      const roll = rnd(100);
      if (roll < 3) { window.dispatchEvent(new Event("blur")); window.dispatchEvent(new Event("focus")); return "window left and back"; }
      if (roll >= 5 && roll < 9) { // the devices misbehave
        const w = window, what = rnd(12);
        if (what === 0) { w.__plug(false); setTimeout(() => w.__plug(true), 60 + rnd(900)); return "keyboard unplugged for a moment"; }
        if (what === 1) { const k = [null, "data", "power", "slow"][rnd(4)]; w.__cable(k); return `mouse cable: ${k}`; }
        if (what === 2) { w.__mouse.silent = true; setTimeout(() => { w.__mouse.silent = false; }, rnd(1500)); return "mouse asleep"; }
        if (what === 3) { w.__board.silentQueries = 1 + rnd(12); return "keyboard misses questions"; }
        if (what === 4) { w.__headset.state.link = 3 - w.__headset.state.link; w.__headset.say(36, w.__headset.state.link); return "headset on or off"; }
        if (what === 5) { Object.assign(w.__headset, { echoes: rnd(2) === 1, slowMs: rnd(3) * 700, twins: rnd(2) === 1 }); return "headset changes its manners"; }
        if (what === 6) { try { w.__deck.fail(); } catch { /* not switched on */ } return "deck stops answering"; }
        if (what === 7) { try { w.__deck.press(rnd(15)); } catch { /* not switched on */ } return "deck key pressed"; }
        if (what === 8) { w.__gamepads.length ? w.__gamepads.length = 0 : w.__gamepads.push(w.__padOf("Xbox 360 Controller (XInput STANDARD GAMEPAD)"), w.__padOf("DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)")); return "controllers there or gone"; }
        if (what === 9) { w.__press({ 1: rnd(255), 65: rnd(255) }); setTimeout(() => w.__press({}), 90); return "keys pressed"; }
        if (what === 10) { w.__filterState([null, { state: "starting" }, { state: "running" }, { state: "waiting", why: "The microphone was unplugged." }][rnd(4)]); return "filters change state"; }
        document.dispatchEvent(new Event("visibilitychange")); return "minimized or back";
      }
      if (roll < 5) { const k = ["KeyA", "Space", "Escape", "Enter", "ControlLeft"][rnd(5)]; for (const t of ["keydown", "keyup"]) document.body.dispatchEvent(new KeyboardEvent(t, { code: k, key: k, bubbles: true, cancelable: true })); return `key ${k}`; }
      const all = [...document.querySelectorAll("button, input, select, textarea, summary")].filter((e) => !e.disabled && e.type !== "file" && e.dataset.action !== "update-install" && e.getClientRects().length);
      if (!all.length) return "nothing to press"; const nav = all.filter((e) => e.matches(".nav, .back")), e = roll < 12 && nav.length ? nav[rnd(nav.length)] : all[rnd(all.length)], name = `${e.tagName.toLowerCase()} ${JSON.stringify({ ...e.dataset })}`.slice(0, 150);
      if (e.matches("button, summary")) { e.click(); return `press ${name}`; }
      if (e.type === "checkbox" || e.type === "radio") { e.click(); return `tick ${name}`; }
      e.focus(); if (e.tagName === "SELECT") e.selectedIndex = rnd(e.options.length); else if (e.type === "range") e.value = String(Number(e.min) + rnd(1000) / 1000 * (Number(e.max) - Number(e.min))); else if (e.type === "color") e.value = `#${rnd(0xffffff).toString(16).padStart(6, "0")}`; else e.value = ["", "0", "-5", "1", "3.7", "99999", "abc", "<b>x</b>", "Ünï 🎮", "ctrl+alt+k", "https://a.b/c"][rnd(11)];
      fire(e, "input"); fire(e, "change"); e.blur(); return `set ${name} = ${e.value}`;
    }, seed, i).catch((e) => { wrong(`the page is gone: ${e.message}`); return null; });
    if (did === null) break; log.push(did); await new Promise((r) => setTimeout(r, i % 9 === 0 ? 120 : 8));
    if (i % 5 === 0) { const odd = await pg.evaluate(() => { const t = document.querySelector("#app").innerText, m = /.{0,40}\b(undefined|NaN|\[object Object\]|null)\b.{0,40}/.exec(t); if (m) return `on the page: ${m[0]}`; if (t.trim().length < 20) return "the page is empty"; const s = window.__mouse?.memory; if (s) { const left = [0, 1, 2, 3, 4].some((i) => s[96 + i * 4] === 1 && s[97 + i * 4] === 1); if (!left) return "NO LEFT CLICK LEFT ON THE MOUSE"; } return null; }).catch(() => null); if (odd) wrong(odd); }
  }
  console.log(`seed ${seed}: ${log.length} steps, ${bad} problems so far`); await cx.close();
}
for (const [, p] of problems) console.log(`\nseed ${p.seed}: ${p.what.slice(0, 900)}\n  before it:\n   ${p.before.join("\n   ")}`);
console.log(bad ? `FAIL ${problems.size} kinds of problems` : "PASS nothing went wrong"); await b.close(); process.exit(bad ? 1 : 0);
