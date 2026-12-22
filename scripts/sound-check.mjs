// Tries the hub's sound part on a real Windows with a virtual sound cable. Run by GitHub; it puts everything back.
import { changeSound, listSound, runningFormat, soundFormats } from "../electron/sound/windows-sound.ts";
let failed = 0;
const check = (name, ok, detail = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail === "" ? "" : ` (${detail})`}`); if (!ok) failed++; };
const t0 = performance.now(), all = listSound(); console.log("NOTE listing took", (performance.now() - t0).toFixed(0), "ms");
for (const d of all) console.log("NOTE", JSON.stringify(d));
const mic = all.find((d) => d.flow === "in" && /cable/i.test(d.device)), out = all.find((d) => d.flow === "out" && /cable/i.test(d.device));
check("finds a microphone and a speaker with their names", !!mic && !!out, `${mic?.part} / ${mic?.device} | ${out?.part} / ${out?.device}`);
if (!mic || !out) process.exit(1);
const now = (id) => listSound().find((d) => d.id === id);
const near = (a, b) => Math.abs(a - b) < 0.011;
for (const d of [mic, out]) {
  for (const v of [0.35, 1, 0]) { changeSound(d.id, { volume: v }); check(`${d.flow}: volume ${v}`, near(now(d.id).volume, v), now(d.id).volume); }
  changeSound(d.id, { volume: 0.8 }); changeSound(d.id, { muted: true }); check(`${d.flow}: mute`, now(d.id).muted === true); changeSound(d.id, { muted: false }); check(`${d.flow}: unmute`, now(d.id).muted === false);
  if (d.channels.length > 1) { changeSound(d.id, { channel: 0, volume: 0.4 }); check(`${d.flow}: one channel`, near(now(d.id).channels[0], 0.4), now(d.id).channels.join(", ")); }
  changeSound(d.id, { volume: d.volume });
  const can = soundFormats(d.id, d.format?.channels ?? 2); check(`${d.flow}: the device says what quality it can do`, can.length > 0, can.map((f) => `${f.bits}/${f.rate}`).join(" "));
  const other = can.find((f) => f.rate !== d.format?.rate || f.bits !== d.format?.bits);
  if (other) { changeSound(d.id, { format: other }); const got = now(d.id).format; check(`${d.flow}: another quality`, got?.rate === other.rate && got?.bits === other.bits && runningFormat(d.id)?.rate === other.rate, `${JSON.stringify(d.format)} -> ${JSON.stringify(got)}, runs at ${runningFormat(d.id)?.rate}`); if (d.format) { changeSound(d.id, { format: d.format }); check(`${d.flow}: and back`, now(d.id).format?.rate === d.format.rate); } }
  const before = d.enhancements; try { changeSound(d.id, { enhancements: false }); check(`${d.flow}: Windows' effects off`, now(d.id).enhancements === false); changeSound(d.id, { enhancements: true }); check(`${d.flow}: and on`, now(d.id).enhancements === true, `was ${before}`); } catch (e) { check(`${d.flow}: Windows' effects`, false, e.message); }
  changeSound(d.id, { isDefault: true }); changeSound(d.id, { isDefaultForCalls: true }); check(`${d.flow}: default device`, now(d.id).isDefault && now(d.id).isDefaultForCalls);
}
let said = ""; try { changeSound("{0.0.1.00000000}.{00000000-0000-0000-0000-000000000000}", { volume: 1 }); } catch (e) { said = e.message; } check("an unplugged device gives a message, not a crash", said !== "", said);
said = ""; try { changeSound(mic.id, { volume: NaN }); } catch (e) { said = e.message; } check("nonsense is refused", said !== "", said);
const m0 = process.memoryUsage().rss; for (let i = 0; i < 300; i++) listSound(); check("asking 300 times leaks nothing", process.memoryUsage().rss - m0 < 12e6, `${((process.memoryUsage().rss - m0) / 1e6).toFixed(1)} MB more`);
process.exit(failed ? 1 : 0);
