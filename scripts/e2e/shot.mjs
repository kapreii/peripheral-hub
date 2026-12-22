// The README's pictures, with simulated devices as the hub draws them (no makers' photos): build with
// `vite build -c scripts/e2e/vite.e2e.config.ts`, serve dist-e2e on port 8765, then node scripts/e2e/shot.mjs docs/images
import puppeteer from "puppeteer-core";
const out = process.argv[2] ?? "docs/images";
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const pg = await b.newPage(); await pg.setViewport({ width: 1340, height: 860 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const press = (sel) => pg.$eval(sel, (e) => e.click());
const shot = (name) => pg.screenshot({ path: `${out}/${name}.png` });
await pg.goto("http://127.0.0.1:8765/scripts/e2e/e2e.html?nophotos"); await wait(2200); await shot("home");
await press('[data-action="settings"]'); await wait(300); await shot("settings"); await press('[data-action="settings-back"]');
await press('[data-action="open-mouse"]'); await wait(700); await shot("mouse");
await press('[data-action="home"]'); await press('[data-action="open-keyboard"]'); await wait(1200);
for (const m of [0x61, 0x62, 0x63, 0x42]) await press(`.kb .key[data-matrix="${m}"]`);
for (const mm of [0, .3, .7, 1.2, 1.8, 2.6, 3.4, 4, 4, 3.2, 2.4, 1.4, .6, .2, .9, 1.7, 2.3]) { await pg.evaluate((mm) => __press({ 0x62: mm, 0x41: mm / 3 }), mm); await wait(90); }
await shot("keyboard");
await b.close();
