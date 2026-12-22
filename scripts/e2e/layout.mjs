// Opens every screen at every text size and in windows from small to large, and looks for text that is cut off, things
// that lie on top of each other, and anything sticking out of the window. node scripts/e2e/layout.mjs (all.mjs runs it)
import puppeteer from "puppeteer-core";
const URL_ = process.env.E2E_URL ?? "http://127.0.0.1:8765/scripts/e2e/e2e.html";
const SIZES = [80, 100, 130, 160, 200], WINDOWS = [[760, 600], [1000, 760], [1340, 920], [1920, 1040], [2560, 1400]];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] });
const found = new Map(); let looked = 0;

/** Runs in the page. */
function look() {
  const out = [], name = (e) => `${e.tagName.toLowerCase()}${e.className && typeof e.className === "string" ? "." + e.className.split(" ")[0] : ""}${e.dataset?.action ? `[${e.dataset.action}]` : e.dataset?.edit ? `[${e.dataset.edit}]` : ""} "${(e.textContent || e.value || "").trim().replace(/\s+/g, " ").slice(0, 28)}"`;
  const vw = document.documentElement.clientWidth, seen = (e) => { const s = getComputedStyle(e); return s.visibility !== "hidden" && e.checkVisibility() && e.getClientRects().length > 0 && !e.closest("svg, [aria-hidden=true]"); };
  /** The part of it that can be seen: lists that scroll hide the rest. */
  const box = (e) => { let { left, top, right, bottom } = e.getBoundingClientRect(); for (let p = e.parentElement; p && p.id !== "app"; p = p.parentElement) if (getComputedStyle(p).overflowY !== "visible") { const q = p.getBoundingClientRect(); left = Math.max(left, q.left); top = Math.max(top, q.top); right = Math.min(right, q.right); bottom = Math.min(bottom, q.bottom); } return { left, top, right, bottom }; };
  if (document.documentElement.scrollWidth > vw + 1) out.push(`the page is ${document.documentElement.scrollWidth - vw}px wider than the window`);
  const all = [...document.querySelectorAll("#app *")].filter(seen);
  for (const e of all) {
    const r = e.getBoundingClientRect(), s = getComputedStyle(e);
    if (r.width && (r.right > vw + 1 || r.left < -1) && !e.closest(".tester-kb") && !e.closest(".rail")) out.push(`sticks out: ${name(e)}`);
    // Text its box is too small for. Keys shorten long names on purpose and show the full one on hover.
    const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (own && s.overflow !== "visible" && s.overflowX !== "auto" && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2) && !e.matches(".bound, select, textarea, input")) out.push(`cut off: ${name(e)}`);
    if (e.matches(".key") && !e.closest(".tester-kb")) { const inner = [...e.querySelectorAll(".cap, .badge-v")]; for (const i of inner) { const q = i.getBoundingClientRect(); if (q.bottom > r.bottom + 1 || q.top < r.top - 1 || i.scrollWidth > i.clientWidth + 1) out.push(`doesn't fit its key: ${name(i)}`); } if (inner.length === 2 && inner[0].getBoundingClientRect().bottom > inner[1].getBoundingClientRect().top + 3) out.push(`lines overlap on a key: ${name(e)}`); }
  }
  // Controls and texts that aren't inside each other must not share space.
  const parts = all.filter((e) => e.matches("button, input:not([type=radio]):not(.switch), select, a, summary, h1, h2, h3, p, dt, dd, .label, .name, .unit, .readout, .switch, .toggle > span, .still, .drawn-kb, .mouse3d, .battery, output") && !e.closest(".kb") && !e.matches(".burger, .open") && !(e.closest(".rail") && getComputedStyle(e.closest(".rail")).position === "fixed"));
  const sticky = (e) => e.closest(".kb-main > .kb, .kb-tabs, .ms-stage, .toast");
  for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
    const x = parts[i], y = parts[j];
    if (x.contains(y) || y.contains(x) || sticky(x) !== sticky(y)) continue;
    const p = box(x), q = box(y), w = Math.min(p.right, q.right) - Math.max(p.left, q.left), h = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top);
    if (w > 2 && h > 3) out.push(`overlap: ${name(x)} and ${name(y)}`);
  }
  // The menu button stays where it is, so the title has to keep clear of it.
  const burger = box(document.querySelector(".burger")), h1 = box(document.querySelector("h1")); if (h1.left < burger.right && h1.top < burger.bottom && h1.right > burger.left) out.push("the title lies under the menu button");
  return [...new Set(out)];
}

const tabs = ["actuation", "rapid", "remap", "advanced", "rgb", "profiles", "gamepad"];
for (const [w, h] of WINDOWS) {
  const pg = await b.newPage(); await pg.setViewport({ width: w, height: h });
  for (const size of SIZES) {
    await pg.goto(URL_ + "?_"); await pg.evaluate((size) => localStorage.setItem("look", JSON.stringify({ textSize: size, mat: "custom" })), size);
    await pg.goto(URL_ + "?cable&gear&" + size); await wait(1900);
    const at = async (where) => { await wait(60); looked++; for (const problem of await pg.evaluate(look)) { const k = `${where}: ${problem}`; found.set(k, [...(found.get(k) ?? []), `${size}% ${w}x${h}`]); } };
    const go = (sel) => pg.evaluate((sel) => document.querySelector(sel).click(), sel);
    await at("home");
    await go('[data-action="settings"]'); await at("settings");
    await go('[data-action="open-mouse"]'); await at("mouse"); await go('label:has([data-edit="diy"])'); await pg.evaluate(() => document.querySelectorAll("details").forEach((d) => { d.open = true; })); await at("mouse, everything open");
    await go('[data-action="open-keyboard"]'); await wait(150);
    for (const t of tabs) { await go(`[data-tab="${t}"]`); if (t !== "remap" && t !== "profiles" && t !== "gamepad") await go('[data-action="select-all"]').catch(() => {}); await at(`keyboard, ${t}`); }
    await go('[data-action="open-other"]'); await wait(700); await at("another brand");
    for (const [i, name] of ["microphone", "headset", "PC sound"].entries()) { await pg.evaluate((i) => document.querySelectorAll('.nav[data-action="open-sound"]')[i].click(), i); await wait(450); await pg.evaluate(() => document.querySelectorAll("details").forEach((d) => { d.open = true; })); await at(name); if (!i) { await go('[data-preset="stream"]'); await wait(150); await at("microphone, every filter open"); } }
    await go('.nav[data-action="open-deck"]'); await wait(250); await at("deck, off"); await go('[data-edit="deck-on"]'); await wait(250); await go('[data-key="7"]'); await wait(80);
    for (const what of ["open", "sound", "obs"]) { await pg.evaluate((w) => { const e = document.querySelector('[data-edit="deck-do"]'); e.value = w; e.dispatchEvent(new Event("change", { bubbles: true })); }, what); await wait(250); await at(`deck, ${what}`); }
    await go('.nav[data-action="open-camera"]'); await wait(300); await at("camera, off"); await go('[data-action="cam-start"]'); await wait(1200); await at("camera, on");
    await pg.evaluate(() => { __gamepads.push(__padOf("Xbox 360 Controller (XInput STANDARD GAMEPAD)"), __padOf("DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)")); });
    for (const [i, name] of ["Xbox controller", "DualSense"].entries()) { await pg.evaluate((i) => document.querySelectorAll('.nav[data-action="open-pad"]')[i].click(), i); await wait(400); await at(name); }
    await go('[data-action="rail"]'); await wait(350); await at("menu toggled");
  }
  await pg.close();
}
await b.close();
for (const [what, where] of found) console.log(`FAIL ${what} (${where.length}x: ${where.slice(0, 4).join(", ")}${where.length > 4 ? ", …" : ""})`);
console.log(`${found.size ? "FAIL" : "PASS"} layout: ${looked} screens looked at, ${found.size} problems`);
process.exit(found.size ? 1 : 0);
