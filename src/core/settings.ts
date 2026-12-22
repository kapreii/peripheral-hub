// Limits the hub checks before anything is sent to the keyboard. Each returns what is wrong, or null.
// Wooting's published range for the 60HE is 0.1-4.0 mm.
const inRange = (mm: number) => Number.isFinite(mm) && mm >= 0.1 - 1e-9 && mm <= 4 + 1e-9;

export function actuationProblem(mm: number): string | null {
  if (!inRange(mm)) return "Actuation must be between 0.1 and 4.0 mm.";
  return Math.abs(mm * 10 - Math.round(mm * 10)) < 1e-6 ? null : "Actuation moves in 0.1 mm steps.";
}

export function sensitivityProblem(mm: number): string | null {
  return inRange(mm) ? null : "Rapid Trigger sensitivity must be between 0.1 and 4.0 mm.";
}

export function profileProblem(slot: number, count: number | null): string | null {
  return Number.isInteger(slot) && slot >= 0 && slot < (count ?? 0) ? null : `Profile slot must be 0-${Math.max((count ?? 0) - 1, 0)}.`;
}
