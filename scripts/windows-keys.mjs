// Run by GitHub on a real Windows: do key presses for a Stream Deck's keys arrive? F13 and up exist on no keyboard there.
import { createRequire } from "node:module";
import { hotkeyEvents, mediaEvents, sendKeys, textEvents } from "../electron/deck/keys.ts";
import { hotkey } from "../src/gear/deck.ts";
const down = createRequire(import.meta.url)("koffi").load("user32.dll").func("GetAsyncKeyState", "short", ["int"]), wait = (ms) => new Promise((r) => setTimeout(r, ms)), held = (vk) => (down(vk) & 0x8000) !== 0; let failed = 0;
const check = (name, ok, detail = "") => { console.log(ok ? "PASS" : "FAIL", name, detail); if (!ok) failed++; };
const all = hotkeyEvents(hotkey("Ctrl+Shift+F13").codes), took = sendKeys(all.slice(0, 3)); await wait(60); const on = [0x11, 0x10, 0x7c].map(held); sendKeys(all.slice(3)); await wait(60); const off = [0x11, 0x10, 0x7c].map(held);
check("Windows takes a hotkey", took); check("while it is pressed, Windows sees all three keys held", on.every(Boolean), on.join()); check("and none afterwards", !off.some(Boolean), off.join());
check("a text and a media key are taken", sendKeys(textEvents("é😀")) && sendKeys(mediaEvents("stop"))); process.exit(failed ? 1 : 0);
