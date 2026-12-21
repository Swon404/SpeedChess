export const CAPTURE_EXPLOSION_MS = 620;

export function slideDurationMs(speed: "normal" | "slow" | "very-slow", isMobile: boolean): number {
  if (isMobile) {
    if (speed === "very-slow") return 850;
    if (speed === "slow") return 550;
    return 350;
  }
  if (speed === "very-slow") return 650;
  if (speed === "slow") return 400;
  return 250;
}
