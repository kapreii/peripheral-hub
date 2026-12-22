/** Fade only when the user moves to a different screen, never on a redraw. The home screen doesn't move at all. */
export function fadeFor(previousView: string | null, nextView: string): boolean {
  return previousView !== nextView && nextView !== "home";
}
