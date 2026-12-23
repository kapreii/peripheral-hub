// @vitest-environment jsdom
import { beforeEach, describe, expect, test } from "vitest";
import { capture, PendingEdits, restore } from "../src/ui/preserve.ts";

let root: HTMLElement;
const page = `<input type="checkbox" data-edit="tachyon"><input type="range" data-edit="act" data-pair="p" min="0" max="10" value="4"><input type="number" data-edit="act" data-pair="p" value="4">
<div class="palette"><button data-action="pick-code" data-code="1">A</button></div>
<details class="diag"><summary>d</summary></details>
<div data-akc-form="modTap"><select data-akc-field="holdKey"><option value="1">1</option><option value="10">10</option></select><input type="checkbox" data-akc-field="both"></div>`;
const q = <T extends HTMLElement>(s: string) => root.querySelector(s) as T;
const redraw = (html = page) => { const s = capture(root); root.innerHTML = html; restore(root, s); };
beforeEach(() => { document.body.innerHTML = `<div id="r"></div>`; root = document.getElementById("r")!; root.innerHTML = page; });

describe("capture / restore across a redraw", () => {
  test("focus returns to the same control, not its slider partner", () => {
    q('input[type="number"]').focus(); redraw();
    expect(document.activeElement).toBe(q('input[type="number"]'));
  });
  test("scroll position and open details are kept", () => {
    q(".palette").scrollTop = 60; q<HTMLDetailsElement>("details").open = true; redraw();
    expect(q(".palette").scrollTop).toBe(60);
    expect(q<HTMLDetailsElement>("details").open).toBe(true);
  });
  test("advanced-key form choices are kept while the same form is shown", () => {
    q<HTMLSelectElement>("select").value = "10"; q<HTMLInputElement>('[data-akc-field="both"]').checked = true; redraw();
    expect(q<HTMLSelectElement>("select").value).toBe("10");
    expect(q<HTMLInputElement>('[data-akc-field="both"]').checked).toBe(true);
  });
  test("a different form does not inherit them", () => {
    q<HTMLSelectElement>("select").value = "10"; redraw(page.replace("modTap", "toggleKey"));
    expect(q<HTMLSelectElement>("select").value).toBe("1");
  });
  test("a number box whose text was selected stays selected, so typing replaces it", () => {
    const n = q<HTMLInputElement>('input[type="number"]');
    n.focus();
    const spy = document.getSelection; let picked = "";
    document.getSelection = () => ({ toString: () => "4" }) as Selection;
    const select = HTMLInputElement.prototype.select;
    HTMLInputElement.prototype.select = function () { picked = this.type; };
    redraw();
    document.getSelection = spy; HTMLInputElement.prototype.select = select;
    expect(picked).toBe("number");
  });
  test("a half-typed number survives, a finished one shows the device's value", () => {
    const n = q<HTMLInputElement>('input[type="number"]');
    n.focus(); n.value = "2."; n.value = "25"; n.dataset.typing = "1"; redraw();
    expect(q<HTMLInputElement>('input[type="number"]').value).toBe("25");
    delete q('input[type="number"]').dataset.typing; redraw();
    expect(q<HTMLInputElement>('input[type="number"]').value).toBe("4");
  });
});

describe("PendingEdits: a value still being saved stays on screen through redraws", () => {
  test("slider, number box and fill all show it until cleared", () => {
    const p = new PendingEdits(), r = q<HTMLInputElement>('input[type="range"]');
    r.value = "7"; p.set(r, ""); redraw(); p.apply(root, "");
    expect(q<HTMLInputElement>('input[type="range"]').value).toBe("7");
    expect(q<HTMLInputElement>('input[type="number"]').value).toBe("7");
    expect(q('input[type="range"]').style.getPropertyValue("--pct")).toBe("70%");
    p.clear(); redraw(); p.apply(root, "");
    expect(q<HTMLInputElement>('input[type="range"]').value).toBe("4");
  });
  test("a per-key value is not shown for a different key selection", () => {
    root.innerHTML = page.replaceAll('"act"', '"keyActuation"');
    const p = new PendingEdits(), r = q<HTMLInputElement>('input[type="range"]');
    r.value = "7"; p.set(r, "97"); root.innerHTML = page.replaceAll('"act"', '"keyActuation"'); p.apply(root, "99");
    expect(q<HTMLInputElement>('input[type="range"]').value).toBe("4");
  });
});

describe("text that is being typed while the page draws itself again", () => {
  const form = `<input type="password" data-edit="deck-obs-password"><textarea data-edit="deck-text"></textarea><input type="text" data-edit="deck-title" value="old">`;
  test.each(['input[type="password"]', "textarea", 'input[type="text"]'])("%s keeps it, and the cursor its place", (sel) => {
    root.innerHTML = form; const e = q<HTMLInputElement>(sel); e.focus(); e.value = "half a word"; e.dataset.typing = "1"; e.setSelectionRange(4, 6); redraw(form);
    const now = q<HTMLInputElement>(sel); expect(now).not.toBe(e); expect(document.activeElement).toBe(now); expect([now.value, now.selectionStart, now.selectionEnd]).toEqual(["half a word", 4, 6]);
  });
});
