import { describe, expect, test } from "vitest";
import { actionFrom, addPage, deckFrom, EMPTY_DECK, HOTKEY_HELP, hotkey, keyAt, movedPage, removePage, sayAction, setKey, type Deck } from "../src/gear/deck.ts";

describe("what a deck's key may do", () => {
  test("every action comes back as it was, with nothing else in it", () => {
    for (const a of [{ do: "none" }, { do: "open", target: "C:\\Games\\game.exe" }, { do: "open", target: "https://example.com/a?b=c" }, { do: "keys", keys: "Ctrl+Shift+M" }, { do: "media", key: "next" }, { do: "mic" }, { do: "filters" }, { do: "sound", file: "C:\\horn.mp3", volume: 80 }, { do: "text", text: "gg wp" }, { do: "page", to: "next" }, { do: "page", to: 2 }, { do: "brightness", by: 10 }, { do: "obs", what: "scene", name: "Game" }, { do: "obs", what: "record", name: "" }])
      expect(actionFrom({ ...a, evil: 1 })).toEqual(a);
  });
  test("anything unknown or damaged is no action", () => {
    for (const a of [null, 3, "open", {}, { do: "format" }, { do: "open" }, { do: "open", target: "" }, { do: "keys", keys: "Ctrl+" }, { do: "media", key: "explode" }, { do: "page", to: -1 }, { do: "page", to: 1.5 }, { do: "obs", what: "scene", name: "" }, { do: "text", text: 5 }]) expect(actionFrom(a), JSON.stringify(a)).toEqual({ do: "none" });
  });
  test("a website is http or https; other addresses that start something are refused", () => {
    for (const t of ["javascript:alert(1)", "file:///C:/x", "ms-settings:privacy", "data:text/html,x", "\\\\server\\share\\x.exe"]) expect(actionFrom({ do: "open", target: t }), t).toEqual({ do: "none" });
    expect(actionFrom({ do: "open", target: "steam://rungameid/730" })).toEqual({ do: "open", target: "steam://rungameid/730" }); expect(actionFrom({ do: "open", target: "D:/Tools/app.exe" })).toEqual({ do: "open", target: "D:/Tools/app.exe" });
  });
  test("volumes and brightness steps stay in range", () => { expect(actionFrom({ do: "sound", file: "C:\\a.wav", volume: 900 })).toEqual({ do: "sound", file: "C:\\a.wav", volume: 100 }); expect(actionFrom({ do: "brightness", by: -500 })).toEqual({ do: "brightness", by: -100 }); });
});

describe("hotkeys", () => {
  test("are written the way people write them, in one order", () => {
    expect(hotkey("shift + ctrl + m")).toEqual({ text: "Ctrl+Shift+M", codes: [0x11, 0x10, 0x4d] }); expect(hotkey("alt+f4")).toEqual({ text: "Alt+F4", codes: [0x12, 0x73] }); expect(hotkey("Win+PageUp")!.codes).toEqual([0x5b, 0x21]);
    expect(hotkey("F13")!.codes).toEqual([0x7c]); expect(hotkey("ctrl+plus")!.text).toBe("Ctrl+Plus"); expect(hotkey("Num5")!.codes).toEqual([0x65]); expect(hotkey("7")!.codes).toEqual([0x37]); expect(HOTKEY_HELP).toMatch(/Ctrl\+Shift\+M/);
  });
  test("half ones and unknown ones are none", () => { for (const t of ["", "+", "Ctrl", "Ctrl+Shift", "Ctrl+Banana", "A+B", "Ctrl+Ctrl"]) expect(hotkey(t), t).toBeNull(); });
});

describe("a deck's settings", () => {
  const key = { title: "Mute", color: "#aa2222", icon: "mic", picture: null, art: null, lit: null, action: { do: "mic" } as const };
  test("damaged or strange ones fall back piece by piece", () => {
    expect(deckFrom(null)).toEqual(EMPTY_DECK); expect(deckFrom({ on: true, brightness: 400, pages: "x" })).toEqual({ ...EMPTY_DECK, on: true, brightness: 100 });
    const d = deckFrom({ on: true, brightness: 50, pages: [{ name: "Main", keys: { 0: key, 3: { title: 5 }, "-1": key, 900: key, x: key } }, 7] }); expect(d.pages).toEqual([{ name: "Main", keys: { 0: key } }]);
    expect(deckFrom({ pages: [{ name: "a".repeat(99), keys: { 0: { ...key, color: "red", picture: "http://x/y.png", title: "t".repeat(99) } } }] }).pages[0]).toEqual({ name: "a".repeat(30), keys: { 0: { ...key, color: "#2a2d33", picture: null, title: "t".repeat(40) } } });
    expect(deckFrom({ pages: [{ name: "p", keys: { 0: { ...key, picture: "data:image/png;base64,AAAA" } } }] }).pages[0].keys[0].picture).toBe("data:image/png;base64,AAAA"); expect(deckFrom({ pages: [{ name: "p", keys: { 0: { ...key, picture: `data:image/png;base64,${"A".repeat(300_000)}` } } }] }).pages[0].keys[0].picture).toBeNull();
  });
  test("a deck always has a page, and at most 20", () => { expect(deckFrom({ pages: [] }).pages).toHaveLength(1); expect(deckFrom({ pages: Array.from({ length: 50 }, () => ({ name: "p", keys: {} })) }).pages).toHaveLength(20); });
  test("setting and clearing a key leaves the others and the old settings alone", () => { const a = setKey(EMPTY_DECK, 0, 2, key), b = setKey(a, 0, 5, { ...key, title: "B" }), c = setKey(b, 0, 2, null); expect(keyAt(b, 0, 2)).toEqual(key); expect(Object.keys(c.pages[0].keys)).toEqual(["5"]); expect(EMPTY_DECK.pages[0].keys).toEqual({}); });
  test("pages: added, removed, and keys that lead to a removed one lead nowhere", () => {
    let d: Deck = addPage(addPage(EMPTY_DECK, "Two"), "Three"); d = setKey(d, 0, 0, { ...key, action: { do: "page", to: 2 } }); d = setKey(d, 0, 1, { ...key, action: { do: "page", to: 1 } });
    const less = removePage(d, 1); expect(less.pages.map((p) => p.name)).toEqual(["Page 1", "Three"]); expect(less.pages[0].keys[0].action).toEqual({ do: "page", to: 1 }); expect(less.pages[0].keys[1].action).toEqual({ do: "none" }); expect(removePage(EMPTY_DECK, 0)).toEqual(EMPTY_DECK);
  });
  test("next and previous go around", () => { expect([movedPage(0, "previous", 3), movedPage(2, "next", 3), movedPage(0, 1, 3), movedPage(0, 9, 3)]).toEqual([2, 0, 1, 0]); });
  test("each action can be said in words", () => { expect(sayAction({ do: "open", target: "C:\\Games\\Cool Game.exe" }, [])).toBe("Opens Cool Game.exe"); expect(sayAction({ do: "page", to: 1 }, ["Main", "Stream"])).toBe("Goes to page “Stream”"); expect(sayAction({ do: "none" }, [])).toBe("Does nothing yet"); expect(sayAction({ do: "obs", what: "scene", name: "BRB" }, [])).toBe("OBS: scene “BRB”"); });
});
