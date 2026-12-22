import { dpiToPosition, positionToDpi } from "./scale.ts";

/** How far along its track a slider is, for the filled-track style. */
export function fillPercent(el: HTMLInputElement): string {
  const min = Number(el.min || 0);
  const max = Number(el.max || 100);
  const pct = max > min ? ((Number(el.value) - min) / (max - min)) * 100 : 0;
  return `${Math.round(Math.min(100, Math.max(0, pct)) * 10) / 10}%`;
}

/**
 * Keeps a slider and its partner in step while the user drags or types.
 * Only updates the page; saving happens on the "change" event.
 */
export function syncPair(root: ParentNode, el: HTMLInputElement): void {
  const id = el.dataset.pair;
  if (!id) return;
  const values = el.dataset.values?.split(",");
  if (values) {
    const label = root.querySelector(`[data-label="${id}"]`);
    if (label) label.textContent = `${values[Number(el.value)] ?? ""}${el.dataset.unit ?? ""}`;
  } else {
    root.querySelectorAll<HTMLInputElement>(`input[data-pair="${id}"]`).forEach((other) => {
      if (other === el) return;
      if (other.dataset.scale === "dpi") other.value = String(Math.round(dpiToPosition(Number(el.value))));
      else other.value = el.dataset.scale === "dpi" ? String(positionToDpi(Number(el.value))) : el.value;
    });
  }
  root.querySelectorAll<HTMLInputElement>(`input[type="range"][data-pair="${id}"]`).forEach((r) => {
    r.style.setProperty("--pct", fillPercent(r));
  });
}
