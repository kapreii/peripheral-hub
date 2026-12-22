import { describe, expect, test } from "vitest";
import { actuationProblem, profileProblem, sensitivityProblem } from "../src/core/settings.ts";

describe("keyboard value checks", () => {
  test("actuation: 0.1 to 4.0 mm in 0.1 steps", () => {
    expect([0.1, 0.3, 1.5, 4].map(actuationProblem)).toEqual([null, null, null, null]);
    expect(actuationProblem(4.1)).toMatch(/0\.1.*4\.0/);
    expect(actuationProblem(1.25)).toMatch(/0\.1 mm steps/);
    expect(actuationProblem(NaN)).toMatch(/between/);
  });
  test("Rapid Trigger sensitivity: 0.1 to 4.0 mm", () => {
    expect([0.1, 0.15, 4].map(sensitivityProblem)).toEqual([null, null, null]);
    expect([0, 0.05, 99, NaN].map((v) => sensitivityProblem(v) !== null)).toEqual([true, true, true, true]);
  });
  test("a profile slot must exist on the board", () => {
    expect(profileProblem(3, 4)).toBeNull();
    expect([4, -1, 1.5].map((s) => profileProblem(s, 4) !== null)).toEqual([true, true, true]);
    expect(profileProblem(0, null)).not.toBeNull();
  });
});
