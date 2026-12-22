// What a screen costs: node scripts/e2e/perf.mjs <address of e2e.html> [screen]
// CPU time of the whole browser (there is no graphics card here, so drawing is counted too), frames drawn, memory.
import puppeteer from "puppeteer-core";
import { readdirSync, readFileSync } from "node:fs";
const [url, screen = "home", tab = ""] = process.argv.slice(2), SECONDS = 8;
const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const main = b.process().pid;
const stat = (pid) => { try { const s = readFileSync(`/proc/${pid}/stat`, "utf8"); const f = s.slice(s.lastIndexOf(")") + 2).split(" "); return { ppid: +f[1], cpu: +f[11] + +f[12] }; } catch { return null; } };
const tree = () => { const all = new Map(readdirSync("/proc").filter((p) => /^\d+$/.test(p)).map((p) => [+p, stat(p)]).filter(([, s]) => s)); const mine = new Set([main]); for (let grew = true; grew;) { grew = false; for (const [p, s] of all) if (!mine.has(p) && mine.has(s.ppid)) { mine.add(p); grew = true; } } return [...mine].reduce((n, p) => n + (all.get(p)?.cpu ?? 0), 0) * 10; };
const pg = await b.newPage(); await pg.setViewport({ width: 1340, height: 900 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await pg.goto(url); await wait(3500);
if (screen !== "home") { await pg.$eval(`[data-action="open-${screen}"]`, (e) => e.click()); await wait(1500); }
if (tab) { await pg.$eval(`[data-tab="${tab}"]`, (e) => e.click()); await wait(600); }
const cdp = await pg.createCDPSession(); await cdp.send("Performance.enable");
const metrics = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
let frames = 0; await cdp.send("LayerTree.enable"); let layers = 0; cdp.on("LayerTree.layerTreeDidChange", (e) => { if (e.layers) layers = e.layers.filter((l) => l.drawsContent).length; }); cdp.on("LayerTree.layerPainted", () => frames++);
const out = {};
async function measure(name, act) {
  const c0 = tree(), m0 = await metrics(), p0 = frames, end = Date.now() + SECONDS * 1000;
  let i = 0; while (Date.now() < end) { await act(i++); }
  const m1 = await metrics();
  out[name] = { "cpu %": +((tree() - c0) / (SECONDS * 10)).toFixed(1), "page ms/s": +(((m1.TaskDuration - m0.TaskDuration) * 1000) / SECONDS).toFixed(1), "style recalcs/s": +((m1.RecalcStyleCount - m0.RecalcStyleCount) / SECONDS).toFixed(1), "layers painted/s": +((frames - p0) / SECONDS).toFixed(1) };
}
await measure("idle", () => wait(250));
await measure("moving the mouse", async (i) => { await pg.mouse.move(670 + 500 * Math.cos(i / 40), 420 + 320 * Math.sin(i / 31)); await wait(4); });
await measure("typing", async (i) => { await pg.evaluate((mm) => __press(mm ? { 0x42: mm, 0x61: mm / 2 } : {}), [0, .5, 1.2, 2, 3, 4, 3, 2, 1, .4][i % 10]); await wait(16); });
const m = await metrics();
console.table(out); console.log({ "drawn layers": layers, "page elements": m.Nodes, "script memory MB": +(m.JSHeapUsedSize / 1e6).toFixed(1) });
await b.close();
