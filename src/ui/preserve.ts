// The page is redrawn from scratch after every change. These helpers carry over what the user was in the
// middle of: focus, scroll position, open sections, half-typed numbers, form choices, and values being saved.
import { syncPair } from "./sync.ts";

type Field = HTMLInputElement | HTMLSelectElement;
const isCheck = (el: Field): el is HTMLInputElement => el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio");
const isText = (el: HTMLElement | null): el is HTMLInputElement | HTMLTextAreaElement => el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && /^(number|text|password)$/.test(el.type));
const SCROLLERS = ".palette";

/** Identifies a control across redraws by its type and data attributes. */
function signature(el: HTMLElement): string {
  const { typing: _typing, ...data } = el.dataset;
  const radio = el instanceof HTMLInputElement && el.type === "radio" ? el.value : "";
  return [el.tagName, (el as HTMLInputElement).type ?? "", radio, ...Object.entries(data).sort().flat()].join("|");
}
const find = (root: HTMLElement, sig: string) =>
  [...root.querySelectorAll<HTMLElement>("button, input, select, summary, a, textarea")].find((e) => signature(e) === sig);

export interface Snapshot {
  focus: string | null;
  typed: string | null;
  /** Where the cursor was in it; number boxes don't tell. */
  cursor: [number, number] | null;
  /** The focused box had its whole text selected, ready to be typed over. */
  selected: boolean;
  scroll: number[];
  openDetails: boolean[];
  form: { kind: string; fields: Map<string, { value: string; checked: boolean }> } | null;
}

export function capture(root: HTMLElement): Snapshot {
  const active = document.activeElement as HTMLElement | null;
  const focused = active && active !== root && root.contains(active) ? active : null;
  const form = root.querySelector<HTMLElement>("[data-akc-form]"), text = isText(focused) && focused.dataset.typing ? focused : null;
  return {
    focus: focused ? signature(focused) : null,
    typed: text && text.value,
    cursor: text && text.type !== "number" && text.selectionStart !== null ? [text.selectionStart, text.selectionEnd ?? text.selectionStart] : null,
    selected: focused instanceof HTMLInputElement && /^(number|text)$/.test(focused.type) && focused.value !== "" && document.getSelection()?.toString() === focused.value,
    scroll: [...root.querySelectorAll(SCROLLERS)].map((e) => e.scrollTop),
    openDetails: [...root.querySelectorAll("details")].map((d) => d.open),
    form: form && {
      kind: form.dataset.akcForm!,
      fields: new Map([...form.querySelectorAll<Field>("[data-akc-field]")].map((f) =>
        [f.dataset.akcField!, { value: f.value, checked: isCheck(f) && f.checked }])),
    },
  };
}

export function restore(root: HTMLElement, s: Snapshot): void {
  root.querySelectorAll("details").forEach((d, i) => { if (s.openDetails[i]) d.open = true; });
  const form = root.querySelector<HTMLElement>("[data-akc-form]");
  if (form && s.form?.kind === form.dataset.akcForm) {
    form.querySelectorAll<Field>("[data-akc-field]").forEach((f) => {
      const old = s.form!.fields.get(f.dataset.akcField!);
      if (!old) return;
      if (isCheck(f)) f.checked = old.checked; else f.value = old.value;
    });
  }
  const target = s.focus ? find(root, s.focus) : null;
  if (target) {
    if (s.typed !== null) { (target as HTMLInputElement).value = s.typed; target.dataset.typing = "1"; }
    target.focus({ preventScroll: true });
    if (s.selected) (target as HTMLInputElement).select(); else if (s.cursor) (target as HTMLInputElement).setSelectionRange(...s.cursor);
  }
  root.querySelectorAll(SCROLLERS).forEach((e, i) => { e.scrollTop = s.scroll[i] ?? 0; });
}

/** Values the user has set that the device has not confirmed yet. They stay on screen until it does. */
export class PendingEdits {
  private edits = new Map<string, { value: string; checked: boolean; selection: string; perKey: boolean }>();

  /** `selection` is the current key selection: a per-key value only belongs to the keys it was set for. */
  set(el: Field, selection: string): void {
    this.edits.set(signature(el), { value: el.value, checked: isCheck(el) && el.checked, selection, perKey: !!el.dataset.edit?.startsWith("key") });
  }
  clear(): void { this.edits.clear(); }

  apply(root: HTMLElement, selection: string): void {
    for (const [sig, e] of this.edits) {
      if (e.perKey && e.selection !== selection) continue;
      const el = find(root, sig) as Field | undefined;
      if (!el) continue;
      if (isCheck(el)) { el.checked = e.checked; continue; }
      el.value = e.value;
      if (el instanceof HTMLInputElement) syncPair(root, el);
    }
  }
}
