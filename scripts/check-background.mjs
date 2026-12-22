// Part of npm run e2e. Checks the page gradient covers the whole document, however tall: renders a page,
// scrolls to the very bottom like a user would, and looks for a hard edge or the flat fallback colour.
import puppeteer from "puppeteer-core";
import { PNG } from "pngjs";

const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const pg = await b.newPage();
await pg.setViewport({ width: 1500, height: 950 });
await pg.goto("http://127.0.0.1:8765/scripts/e2e/e2e.html");
// The mouse screen is the longest one.
await pg.waitForSelector('[data-tile="mouse"] [data-battery]');
await pg.evaluate(() => document.querySelector('[data-action="open-mouse"]').click());
await pg.waitForSelector(".ms-main");
await new Promise((r) => setTimeout(r, 900));
const docH = await pg.evaluate(() => document.documentElement.scrollHeight);
const rows = [];
for (let y = 0; y < docH; y += 950) {
  await pg.evaluate((y) => window.scrollTo(0, y), y);
  const png = PNG.sync.read(await pg.screenshot());
  const scrolled = await pg.evaluate(() => window.scrollY);
  for (let r = 0; r < png.height; r++) {
    const i = (r * png.width + 10) * 4; // x = 10: left margin, outside every panel
    rows[scrolled + r] = [png.data[i], png.data[i + 1], png.data[i + 2]];
  }
}
let maxStep = 0, at = 0;
for (let y = 1; y < docH; y++) {
  const d = Math.max(...rows[y].map((v, k) => Math.abs(v - rows[y - 1][k])));
  if (d > maxStep) { maxStep = d; at = y; }
}
const bottom = rows[docH - 1];
const flat = bottom[0] === 24 && bottom[1] === 19 && bottom[2] === 31;
console.log(JSON.stringify({ docH, maxStep, at, bottom, flatFallbackAtBottom: flat }));
await b.close();
process.exit(maxStep <= 3 && !flat ? 0 : 1);
