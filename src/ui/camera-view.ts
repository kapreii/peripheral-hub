// The screen of a webcam: its picture, and the settings this camera has.
import type { CameraGroup } from "../gear/cameras.ts";
import type { CameraView } from "../gear/camera-screen.ts";
import { esc, select, slider, toggle } from "./parts.ts";

const TITLES: [CameraGroup, string][] = [["Frame", "Framing"], ["Picture", "Picture"], ["Light", "Light"], ["Color", "Color"], ["Focus", "Focus"]];
const round = (n: number) => Math.round(n * 100) / 100;

export function cameraScreen(v: CameraView): string {
  const open = v.state === "open", sizes = v.sizes.map(([w, h]) => [`${w}x${h}`, `${w} × ${h}`] as const), size = `${v.width}x${v.height}`;
  const shown = `<section class="wide camera"><div class="viewfinder" data-camera-slot${open ? "" : " data-closed"}>${open ? "" : `<p>${v.state === "opening" ? "Opening the camera…" : "The camera is off."}</p>`}</div>
${v.error ? `<p class="warn" role="alert">${esc(v.error)}</p>` : ""}
<div class="chips">${open ? `<button data-action="cam-stop">Switch the camera off</button>` : `<button class="primary" data-action="cam-start"${v.state === "opening" ? " disabled" : ""}>Show the picture</button>`}${open && v.changed ? `<button data-action="cam-undo">Undo all changes</button>` : ""}${open ? `<button data-action="cam-keep">Keep these settings</button>` : ""}${open && v.kept ? `<button data-action="cam-mine">Use the kept settings</button><button data-action="cam-forget">Forget them</button>` : ""}</div>
${open ? `<p class="hint">It delivers ${v.width} × ${v.height} at ${v.rate} pictures a second. Settings go to the camera itself, so other programs see them too. Many cameras forget them when they lose power; keep them here and bring them back with one press.</p>` : `<p class="hint">The hub uses the camera only while its picture is shown here. Nothing is recorded or sent.</p>`}</section>`;
  if (!open) return `<div class="ms-layout">${shown}</div>`;
  const video = `<section><h2>Video</h2>${sizes.length ? select("cam-size", "Picture size", sizes.some(([s]) => s === size) ? sizes : [[size, `${v.width} × ${v.height}`], ...sizes], size) : ""}${v.rates.length ? select("cam-rate", "Pictures a second", (v.rates.includes(v.rate) ? v.rates : [v.rate, ...v.rates]).map((r) => [String(r), String(r)] as const), String(v.rate)) : ""}${toggle("cam-mirror", "Mirror the picture here", v.mirror)}
<p class="hint">Size and speed are for this picture. Every program picks its own.</p></section>`;
  const groups = TITLES.map(([group, title]) => {
    const modes = v.modes.filter((m) => m.group === group), controls = v.controls.filter((c) => c.group === group); if (!modes.length && !controls.length) return "";
    return `<section data-group="${group}"><h2>${title}</h2>${modes.map((m) => toggle("cam-mode", m.label, m.on, `data-id="${m.id}"`)).join("")}${controls.map((c) => slider("cam-set", c.label, { min: round(c.min), max: round(c.max), step: round(c.step) || 0.01, value: c.value, unit: c.unit, extra: `data-id="${c.id}"${c.locked ? " disabled" : ""}` })).join("")}</section>`;
  }).join("");
  return `<div class="ms-layout">${shown}${groups || `<section><h2>Picture</h2><p>This camera has no settings that Windows can reach.</p></section>`}${video}</div>`;
}
