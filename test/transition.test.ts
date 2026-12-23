import { expect, test } from "vitest";
import { fadeFor } from "../src/ui/transition.ts";
import { render } from "../src/ui/view.ts";

test("moving to another screen fades it in", () => {
  expect(fadeFor("home", "mouse")).toBe(true);
  expect(fadeFor("home", "settings")).toBe(true);
});
test("the home screen is simply there: nothing on it moves, not even its arrival", () => {
  for (const from of ["mouse", "keyboard", "other", "settings"]) expect(fadeFor(from, "home")).toBe(false);
});
test("redrawing the same screen after a save does not replay the fade", () => {
  expect(fadeFor("mouse", "mouse")).toBe(false);
});
test("each screen is wrapped so the fade has one element to animate", () => {
  const html = render({ webhid: true, view: "home", keyboard: null, mouse: null, fade: true });
  expect(html.match(/<main class="screen[^>]*>/g)).toEqual(['<main class="screen fade" data-view="home">']);
  expect(render({ webhid: true, view: "home", keyboard: null, mouse: null }).match(/<main class="screen[^>]*>/g)).toEqual(['<main class="screen" data-view="home">']);
});
