/**
 * Timeline of the hero walkthrough (src/components/home/ProductLoop.tsx). Pure data and functions so the schedule
 * can be tested under Node. Times are milliseconds from the start of a cycle; each entry sets the step counter `t`.
 */
export const TIMELINE: readonly (readonly [atMs: number, step: number])[] = [
  [0, 0],
  [800, 1],
  [1800, 2],
  [2300, 3],
  [2800, 4],
  [3300, 5],
  [3800, 6],
  [4300, 7],
  [5600, 8],
  [6400, 9],
  [7000, 10],
  [7600, 11],
  [9400, 12],
  [11000, 13],
  [13800, 14],
];

/** When the loop begins again (step 14 fades everything out first). */
export const RESTART_MS = 15200;
/** The state shown without motion: the change has been applied. */
export const FINAL_STEP = 13;

export type Status = "Ready" | "Building context" | "Explaining" | "Reviewing diff" | "Applied";

export function statusFor(t: number): Status {
  if (t >= 13) return "Applied";
  if (t === 12) return "Reviewing diff";
  if (t >= 8 && t <= 10) return "Explaining";
  if (t >= 2 && t <= 7) return "Building context";
  return "Ready";
}

/** The status shows a pulsing ring only while a request is being prepared or answered. */
export function isBusy(t: number): boolean {
  return t >= 2 && t <= 10;
}

export const PHASES = ["Select", "Preview", "Explain", "Review"] as const;

/** Which of the four progress items is current. */
export function phaseFor(t: number): number {
  if (t >= 12) return 3;
  if (t >= 9) return 2;
  if (t >= 3) return 1;
  return 0;
}
