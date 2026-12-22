// The sound screens, driven like a person would, with Chrome's pretend microphone (it beeps once a second).
import puppeteer from "puppeteer-core";
const URL_ = process.env.E2E_URL ?? "http://127.0.0.1:8765/scripts/e2e/e2e.html";
const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"] });
const wait = (ms) => new Promise((r) => setTimeout(r, ms)); let failed = 0; const errors = [];
const check = (name, ok, detail = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail === "" ? "" : ` — ${detail}`}`); if (!ok) failed++; };
const pg = await b.newPage(); await pg.setViewport({ width: 1340, height: 1000 }); pg.on("pageerror", (e) => errors.push(e.message)); pg.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
// Counts the microphones that are open.
await pg.evaluateOnNewDocument(() => { const get = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); window.__open = 0; window.__asked = []; navigator.mediaDevices.getUserMedia = async (c) => { window.__asked.push(c); const s = await get(c); window.__open++; for (const t of s.getTracks()) { const stop = t.stop.bind(t); let on = true; t.stop = () => { if (on) { on = false; window.__open--; } stop(); }; } return s; }; });
const $ = (f, ...a) => pg.evaluate(f, ...a), press = (s) => $((s) => document.querySelector(s).click(), s), open = async (n) => { await $((n) => [...document.querySelectorAll('.nav[data-action="open-sound"]')].find((x) => x.textContent.includes(n)).click(), n); await wait(500); };
const set = (s, v) => $((s, v) => { const e = document.querySelector(s); if (!e) throw new Error("no " + s); if (e.type === "checkbox") e.checked = v; else e.value = String(v); e.dispatchEvent(new Event("change", { bubbles: true })); }, s, v);
const text = (s) => $((s) => document.querySelector(s)?.textContent.replace(/\s+/g, " ").trim() ?? null, s), last = () => $(() => JSON.stringify(window.__sound.at(-1))), toast = () => text(".toast");
await pg.goto(URL_ + "?cable"); await pg.waitForSelector(".other.gear"); await wait(800);

const cards = await $(() => [...document.querySelectorAll(".other.gear")].map((e) => e.textContent.replace(/\s+/g, " ").trim()));
check("home: the Yeti and the headset each have one card with what matters", cards[0] === "Blue Yeti Level 80%" || cards[0] === "Blue YetiLevel 80%", cards.join(" | "));
check("home: the headset's battery", /73%/.test(cards[1]) && /HyperX Cloud Alpha Wireless/.test(cards[1])); check("home: the virtual cable is not shown as a device", !cards.some((c) => /VB-Audio/.test(c)));
check("home: no microphone is open", (await $(() => window.__open)) === 0);

await open("Yeti"); check("the Yeti's screen", (await text("h1")) === "Blue Yeti");
const mic = '[data-end="in"]', out = '[data-end="out"]';
await set(`${mic} input[type=range][data-edit="snd-volume"]`, 55); await wait(200); check("recording level goes to Windows", /"volume":0.55/.test(await last()), await last()); check("and shows in decibels", /-5\.2 dB/.test(await text(`${mic} [data-db]`)), await text(`${mic} [data-db]`));
await set(`${mic} [data-edit="snd-muted"]`, true); await wait(200); check("mute", /"muted":true/.test(await last())); await set(`${mic} [data-edit="snd-muted"]`, false); await wait(200);
await set(`${mic} [data-edit="snd-format"]`, "48000/24"); await wait(200); check("quality", /"rate":48000,"bits":24/.test(await last()) && /may need a restart/.test(await toast()));
await set(`${mic} [data-edit="snd-enhancements"]`, false); await wait(200); check("Windows' effects", /"enhancements":false/.test(await last()));
await press(`${out} [data-action="snd-default"]`); await wait(200); check("default output", /"isDefault":true/.test(await last()) && (await $(() => window.__ends.filter((e) => e.flow === "out" && e.isDefault).map((e) => e.device).join())) === "Yeti Stereo Microphone");
await $(() => { window.__ends[0].volume = 0.3; }); await wait(2600); check("a change made in Windows shows up by itself", (await $((s) => document.querySelector(s).value, `${mic} input[type=number][data-edit="snd-volume"]`)) === "30");

await press(`${mic} [data-action="snd-listen"]`); let top = 0; for (let i = 0; i < 25; i++) { await wait(100); top = Math.max(top, Number(await $((s) => getComputedStyle(document.querySelector(s)).getPropertyValue("--level") || 0, `${mic} .meter`))); }
check("live level moves with the sound", top > 0.4, top); const asked = await $(() => window.__asked.at(-1).audio); check("the microphone is taken as it is, without the browser's own filters", asked.noiseSuppression === false && asked.echoCancellation === false && asked.autoGainControl === false);
await press(`${mic} [data-action="snd-listen"]`); await wait(300); check("Stop lets go of the microphone", (await $(() => window.__open)) === 0);
await press(`${mic} [data-action="snd-listen"]`); await wait(900); await press('[data-action="home"]'); await wait(400); check("leaving the screen lets go of it too", (await $(() => window.__open)) === 0);

await open("Yeti"); await press('[data-action="flt-preset"][data-preset="stream"]'); await wait(300);
check("a preset sets every filter", (await $(() => JSON.stringify(window.__filters().filters.eq.gains))) === "[1,-2,0,2.5,1.5]" && (await $(() => document.querySelector('[data-preset="stream"]').getAttribute("aria-pressed"))) === "true");
check("without a target the filters can't be switched on", await $(() => document.querySelector('[data-edit="flt-master"]').disabled));
await set('[data-edit="flt-out"]', await $(() => document.querySelector('[data-edit="flt-out"] option:last-child').value)); await wait(200); await set('[data-edit="flt-master"]', true); await wait(600);
const saved = await $(() => window.__filters()); check("filters on: microphone and target are remembered by name", saved.filters.on && saved.mic.device === "Yeti Stereo Microphone" && saved.out.part === "CABLE Input", JSON.stringify([saved.mic, saved.out])); check("and it says they run", /Running, also while the hub is in the tray/.test(await text("[data-filters]")));
await $(() => window.__meters({ input: -12, output: -6, open: true, reduction: 3 })); check("levels before and after the filters", (await $(() => ["filter-in", "filter-out"].map((m) => document.querySelector(`[data-meter="${m}"]`).style.getPropertyValue("--level")).join())) === "0.8,0.9");
await set('input[type=range][data-path="gate.threshold"]', -38); await wait(200); check("one filter's slider", (await $(() => window.__filters().filters.gate.threshold)) === -38); await set('input[type=range][data-path="eq.gains.3"]', 6); await wait(200); check("an equalizer band", (await $(() => window.__filters().filters.eq.gains[3])) === 6);
await set('[data-edit="flt-on"][data-filter="deesser"]', false); await wait(200); check("switching one off hides its sliders", (await $(() => window.__filters().filters.deesser.on)) === false && (await pg.$('[data-path="deesser.amount"]')) === null);
await $(() => window.__filterState({ state: "waiting", why: "The microphone was unplugged." })); await wait(200); check("a problem in the tray is told here", /The microphone was unplugged\./.test(await text("[data-filters] .warn")));

await press('[data-action="flt-test"]'); await wait(1500); check("test recording counts down", /Say something… [3-6]/.test(await text("[data-filters]"))); await pg.waitForSelector('[data-action="flt-stop"]', { timeout: 12000 }).catch(() => {});
check("then plays, with and without filters to switch between", (await pg.$('[data-action="flt-hear"][data-with="1"][aria-pressed="true"]')) !== null, await text("[data-filters] .warn") ?? ""); check("the microphone is closed while it plays", (await $(() => window.__open)) === 0);
await press('[data-action="flt-hear"][data-with=""]'); await wait(200); check("switch to without", (await pg.$('[data-action="flt-hear"][data-with=""][aria-pressed="true"]')) !== null); await set('input[type=range][data-path="gain"]', 6); await wait(900); check("a change while it plays keeps it playing", (await pg.$('[data-action="flt-stop"]')) !== null);
await press('[data-action="flt-stop"]'); await wait(200); check("Stop", (await pg.$('[data-action="flt-test"]')) !== null);
await press(`${out} [data-action="snd-tone"][data-side="left"]`); await wait(1300); check("test tone plays without a complaint", !/isn't there|problem/i.test(await toast() ?? ""));

await open("Cloud"); await wait(400); const head = () => $(() => ({ ...window.__headset.state }));
check("the headset's own settings", /73%/.test(await text("[data-headset]")) && /10 minutes/.test(await text("[data-headset] select")));
await set('[data-edit="hs-sidetone"]', true); await wait(500); check("sidetone on", (await head()).sidetone === 1 && /Saved to the headset/.test(await toast()));
await $(() => Object.assign(window.__headset, { echoes: false, slowMs: 2000 })); // like a real one: nothing confirmed, and working only after a while
await set('[data-edit="hs-sidetone"]', false); await wait(1300); const meanwhile = await toast(), shown = await $(() => document.querySelector('[data-edit="hs-sidetone"]').checked); await wait(2600);
check("a headset that confirms nothing and takes 2 seconds: says that it waits, then that it is saved", /Waiting for the headset/.test(meanwhile) && shown === false && (await head()).sidetone === 0 && /Saved to the headset/.test(await toast()), `${meanwhile} | ${shown} | ${await toast()}`);
await $(() => Object.assign(window.__headset, { echoes: true, slowMs: 0 }));
await set('[data-edit="hs-offAfterMin"]', "30"); await wait(400); check("turns itself off after 30 minutes", (await head()).offAfter === 30 && /Saved to the headset/.test(await toast())); await set('[data-edit="hs-voicePrompts"]', false); await wait(400); check("spoken messages off", (await head()).voice === 0);
await $(() => { window.__headset.state.muted = 1; window.__headset.say(35, 1); }); await wait(400); check("its mute button is followed", await $(() => document.querySelector('[data-edit="hs-muted"]').checked));
await $(() => { window.__mark = document.querySelector("[data-headset]"); window.__headset.state.battery = 72; window.__headset.say(37, 72); }); await wait(100); check("its battery is live, on the page and in the menu, without drawing the page again", /72%/.test(await text("[data-headset]")) && /72%/.test(await $(() => [...document.querySelectorAll(".nav")].find((n) => n.textContent.includes("Cloud")).textContent)) && await $(() => window.__mark.isConnected));
await $(() => { window.__headset.state.link = 1; window.__headset.say(36, 1); }); await wait(400); check("switched off: it says so", /switched off or out of reach/.test(await text("[data-headset]"))); await $(() => { window.__headset.state.link = 2; window.__headset.say(36, 2); }); await wait(500); check("and is back when it is on again", /72%/.test(await text("[data-headset]")));
await $(() => { window.__headset.stubborn = true; }); await set('[data-edit="hs-offAfterMin"]', "60"); await wait(9500); check("a setting it doesn't keep is not called saved", /kept its old setting/.test(await toast())); await $(() => { window.__headset.stubborn = false; });

await open("This PC"); check("the PC's own sockets, each under its name", /Realtek/.test(await text(".sound")) && /MAG 272Q X24/.test(await text(".sound")) && (await pg.$("[data-filters]")) === null);
await $(() => { window.__ends.splice(0, 2); }); await press('[data-action="home"]'); await wait(2600); check("unplugged: its card goes", !(await $(() => [...document.querySelectorAll(".other.gear")].some((e) => /Yeti/.test(e.textContent)))));
check("no errors on the page", errors.length === 0, errors.slice(0, 3).join(" | ")); await b.close(); process.exit(failed ? 1 : 0);
