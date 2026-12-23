import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { createProfileLibrary, PROFILES_MAX } from "../electron/profile-library.ts";

const file = () => join(mkdtempSync(join(tmpdir(), "hub-lib-")), "keyboard-profiles.json");
const profile = (name: string, base = "0a00") => ({ kind: "peripheral-hub/wooting-60he-profile", version: 1, name, blocks: { base, actuation: "", rapid: "", akc: [], rgb: "", colors: [], layers: [] } });

describe("keyboard profiles saved in the hub", () => {
  test("are there again after a restart, newest first", () => {
    const f = file(); let t = 1000; const lib = () => createProfileLibrary(f, () => (t += 1000));
    lib().save(profile("Main")); lib().save(profile("Ranked"));
    expect(lib().list().map((p) => [p.name, p.savedAt])).toEqual([["Ranked", 3000], ["Main", 2000]]);
    expect(lib().get(lib().list()[1].id)).toEqual(profile("Main"));
  });
  test("saving over one replaces it and nothing else", () => {
    const lib = createProfileLibrary(file()); lib.save(profile("Main")); lib.save(profile("Ranked"));
    const main = lib.list().find((p) => p.name === "Main")!;
    lib.save(profile("Main", "0a01ff"), main.id);
    expect(lib.list().map((p) => p.name).sort()).toEqual(["Main", "Ranked"]);
    expect((lib.get(main.id) as ReturnType<typeof profile>).blocks.base).toBe("0a01ff");
  });
  test("deleting takes only that one", () => {
    const lib = createProfileLibrary(file()); lib.save(profile("Main")); lib.save(profile("Ranked"));
    lib.remove(lib.list().find((p) => p.name === "Main")!.id);
    expect(lib.list().map((p) => p.name)).toEqual(["Ranked"]);
    lib.remove("nope"); expect(lib.list()).toHaveLength(1);
  });
  test("a damaged file falls back to the one before, and strange content is left out", () => {
    const f = file(), lib = createProfileLibrary(f); lib.save(profile("Main")); lib.save(profile("Ranked"));
    writeFileSync(f, "{ half"); expect(createProfileLibrary(f).list().map((p) => p.name)).toEqual(["Main"]);
    writeFileSync(f, JSON.stringify([{ id: "a", name: 5 }, { id: "b", name: "ok", savedAt: 1, profile: profile("ok") }, null])); expect(createProfileLibrary(f).list().map((p) => p.name)).toEqual(["ok"]);
  });
  test("refuses what isn't a small profile, and stops at a sensible number", () => {
    const f = file(), lib = createProfileLibrary(f);
    for (const bad of [null, 3, "x", { name: "x" }, { ...profile("x"), blocks: "x".repeat(300_000) }, { ...profile(""), name: "" }]) expect(() => lib.save(bad)).toThrow();
    for (let i = 0; i < PROFILES_MAX; i++) lib.save(profile(`P${i}`));
    expect(() => lib.save(profile("one more"))).toThrow(/delete/i);
    expect(JSON.parse(readFileSync(f, "utf8"))).toHaveLength(PROFILES_MAX);
  });
});

test("safety copies the hub makes by itself: the last five are kept, and they never push out one of yours", () => {
  let now = 0; const l = createProfileLibrary(join(mkdtempSync(join(tmpdir(), "hub-auto-")), "p.json"), () => ++now), p = (name: string) => ({ name, blocks: {} });
  l.save(p("mine")); for (let i = 1; i <= 7; i++) l.keep(p(`main ${i}`), `before loading ${i}`);
  expect(l.list().map((x) => [x.name, x.auto ?? null])).toEqual([["main 7", "before loading 7"], ["main 6", "before loading 6"], ["main 5", "before loading 5"], ["main 4", "before loading 4"], ["main 3", "before loading 3"], ["mine", null]]);
});
