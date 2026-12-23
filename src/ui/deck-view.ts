// The screen of a Stream Deck: its keys as they lie on it, and what the chosen one does.
import { EMPTY_DECK, HOTKEY_HELP, keyAt, MEDIA, OBS, sayAction, type DeckAction } from "../gear/deck.ts";
import type { DeckScreenView } from "../gear/deck-screen.ts";
import { SIGNS } from "../gear/deck-picture.ts";
import { esc, select, slider, toggle } from "./parts.ts";

const DOES: [DeckAction["do"], string][] = [["none", "Nothing"], ["open", "Open a program, file or website"], ["keys", "Press a hotkey"], ["text", "Type a text"], ["media", "Music and volume"], ["mic", "Mute the microphone"], ["filters", "Voice filters on or off"], ["sound", "Play a sound (soundboard)"], ["obs", "Control OBS"], ["page", "Go to a page"], ["brightness", "Change the deck's brightness"]];
const field = (edit: string, label: string, value: string, hint = "", extra = "") => `<label class="deck-field"><span>${label}</span><input type="text" data-edit="${edit}" value="${esc(value)}" ${extra} spellcheck="false" autocomplete="off"></label>${hint ? `<p class="hint">${hint}</p>` : ""}`;
const sign = (name: string) => `<svg class="ico" viewBox="0 0 28 28" aria-hidden="true"><path d="${SIGNS[name]}"/></svg>`;

function details(v: DeckScreenView): string {
  const a = v.draft, pages = v.deck.deck.pages;
  switch (a.do) {
    case "open": return `<div class="chips"><button data-action="deck-choose">Choose a program or file…</button></div>${field("deck-target", "Or its address", a.target ?? "", "A website such as https://example.com, or an address like steam://rungameid/730.")}`;
    case "keys": return field("deck-keys", "Hotkey", a.keys ?? "", `${HOTKEY_HELP} It goes to the program in front.`);
    case "text": return `<label class="deck-field"><span>Text</span><textarea data-edit="deck-text" rows="3">${esc(a.text ?? "")}</textarea></label>`;
    case "media": return select("deck-media", "Which", MEDIA, a.key ?? "play");
    case "mic": return `<p class="hint">Mutes the microphone Windows uses for everything. The key has a red frame while it is muted.</p>`;
    case "filters": return `<p class="hint">Uses the microphone and the cable you chose on your microphone's screen. The key has a red frame while the filters are on.</p>`;
    case "sound": return `<div class="chips"><button data-action="deck-choose">Choose a sound…</button></div>${a.file ? `<p>${esc(a.file.split(/[\\/]/).at(-1))}</p>${slider("deck-volume", "Volume", { min: 0, max: 100, step: 5, value: a.volume ?? 80, unit: "%", numberStep: 1 })}` : ""}<p class="hint">You hear it, and so do others when a cable for the voice filters is chosen. Pressing the key again stops it.</p>`;
    case "page": return select("deck-to", "Which page", [["next", "The next one"], ["previous", "The one before"], ...pages.map((p, i) => [String(i), p.name] as const)], String(a.to ?? "next"));
    case "brightness": return select("deck-by", "Which way", [["10", "A little brighter"], ["-10", "A little darker"], ["100", "As bright as it gets"], ["-100", "Dark"]], String(a.by ?? 10));
    case "obs": return obs(v);
    default: return "";
  }
}
function obs(v: DeckScreenView): string {
  const a = v.draft, o = v.obs; if (a.do !== "obs") return ""; const named = a.what === "scene" || a.what === "mute", list = a.what === "scene" ? v.lists?.scenes : v.lists?.inputs, now = a.name ?? "";
  const pick = !named ? "" : list?.length ? select("deck-obs-name", a.what === "scene" ? "Scene" : "Source", [["", "Choose…"], ...(now && !list.includes(now) ? [[now, now] as const] : []), ...list.map((n) => [n, n] as const)], now) : field("deck-obs-name", a.what === "scene" ? "Scene" : "Source", now, "Its name exactly as in OBS. Connected, the hub shows a list.");
  const link = o.connected ? `<p class="hint">Connected to OBS.</p>` : `${o.error ? `<p class="warn">${esc(o.error)}</p>` : `<p class="hint">In OBS, open Tools, WebSocket Server Settings, and switch the server on. Show Connect Info has the password.</p>`}<label class="deck-field"><span>Password</span><input type="password" data-edit="deck-obs-password" placeholder="${o.hasPassword ? "Saved" : ""}" autocomplete="off"></label>${field("deck-obs-port", "Port", String(o.port), "4455, unless you changed it in OBS.", `inputmode="numeric"`)}<div class="chips"><button data-action="deck-obs-connect">Connect</button></div>`;
  return `${select("deck-obs", "What", OBS, a.what ?? "record")}${pick}${link}`;
}
function editor(v: DeckScreenView): string {
  if (v.key === null) return `<section class="wide"><p>Press a key above to choose what it does.</p></section>`;
  const d = v.deck, k = keyAt(d.deck, d.page, v.key), shape = d.keys.find((x) => x.index === v.key), pictures = !!shape?.size;
  return `<section data-group="Key"><h2>Key ${v.key + 1}</h2>${select("deck-do", "It does", DOES, v.draft.do)}${details(v)}
${k ? `<div class="chips"><button data-action="deck-try">Try it</button><button data-action="deck-clear">Empty this key</button></div>` : ""}</section>
${k ? `<section data-group="Look"><h2>How it looks</h2>${field("deck-title", "Title", k.title)}${pictures || shape?.light ? `<label class="pick"><span>Color</span> <input type="color" data-edit="deck-color" value="${esc(k.color)}"></label>` : ""}
${pictures ? `<span class="label">Sign</span><div class="signs"><button data-action="deck-sign" data-sign="" aria-pressed="${!k.icon && !k.picture}">None</button>${Object.keys(SIGNS).map((n) => `<button data-action="deck-sign" data-sign="${n}" aria-pressed="${k.icon === n && !k.picture}" aria-label="${n}" title="${n}">${sign(n)}</button>`).join("")}</div>
<label class="deck-field"><span>Your own picture</span><input type="file" accept="image/*" data-edit="deck-picture"></label>${k.picture ? `<div class="chips"><button data-action="deck-picture-clear">Take the picture off</button></div>` : ""}` : ""}</section>` : ""}`;
}

export function deckScreen(v: DeckScreenView): string {
  const d = v.deck, deck = d.deck ?? EMPTY_DECK, pct = (n: number, of: number) => `${(n / of) * 100}%`, page = deck.pages[d.page];
  const keys = d.keys.map((s) => {
    const k = keyAt(deck, d.page, s.index), name = k ? `${k.title || `Key ${s.index + 1}`}: ${sayAction(k.action, deck.pages.map((p) => p.name))}` : `Key ${s.index + 1}, empty`;
    return `<button class="dk" data-action="deck-key" data-key="${s.index}" aria-pressed="${v.key === s.index}" aria-label="${esc(name)}" title="${esc(name)}" style="left:${pct(s.at.x, d.face.width)};top:${pct(s.at.y, d.face.height)};width:${pct(s.at.width, d.face.width)};height:${pct(s.at.height, d.face.height)}">${k?.art && s.size ? `<img src="${esc(k.art)}" alt="">` : k ? `<span>${esc(k.title)}</span>` : ""}</button>`;
  }).join("");
  const state = d.state === "busy" ? `<p class="warn" role="alert">${esc(d.error)}</p>` : deck.on ? "" : `<p class="hint">A deck listens to one program at a time. Quit Elgato's Stream Deck program first (its sign next to the clock), then switch this on. Your pages in Elgato's program stay as they are.</p>`;
  return `<div class="ms-layout deck"><section class="wide">${toggle("deck-on", "Use this deck with the hub", deck.on)}${state}
<div class="deck-pages" role="group" aria-label="Pages">${deck.pages.map((p, i) => `<button class="chip" data-action="deck-page" data-page="${i}" aria-pressed="${i === d.page}">${esc(p.name)}</button>`).join("")}<button class="chip" data-action="deck-page-add">New page</button></div>
<div class="deck-face" style="--ar:${d.face.width / d.face.height}"${deck.on ? "" : " data-off"}>${keys}</div></section>
${editor(v)}
<section data-group="Page"><h2>This page</h2>${field("deck-page-name", "Name", page?.name ?? "", "", `maxlength="30"`)}${deck.pages.length < 2 ? "" : v.confirmDelete ? `<div class="ask"><b>Delete the page “${esc(page?.name)}” with all its keys?</b><div class="chips"><button class="primary" data-action="deck-page-delete-yes">Delete it</button><button data-action="deck-page-delete-no">Keep it</button></div></div>` : `<div class="chips"><button data-action="deck-page-delete">Delete this page</button></div>`}</section>
<section data-group="Deck"><h2>Deck</h2>${d.keys.some((k) => k.size) ? slider("deck-brightness", "Brightness", { min: 0, max: 100, step: 5, value: deck.brightness, unit: "%", numberStep: 1 }) : ""}${d.dials ? `<p class="hint">Its dials turn the volume of Windows, and mute it when pressed.</p>` : ""}<p class="hint">The deck works while the hub is open. To keep it working with the window closed, switch on “Keep running in the tray” in Settings.</p></section></div>`;
}
