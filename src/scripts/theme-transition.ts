/**
 * Radial theme reveal. The new theme grows out of the toggle button (dark to light, "switching
 * a light on") or the old light theme closes back into it (light to dark, "switching it off").
 *
 * Uses the View Transition API. It does nothing fancy where that is unavailable or when the
 * visitor prefers reduced motion: the theme simply changes at once, as it always did.
 * Self-contained: no framework events, no dependencies.
 */
const DURATION_MS = 460;
const EASING = "cubic-bezier(0.4, 0, 0.2, 1)";

type ViewTransitionDocument = Document & {
  startViewTransition?: (update: () => void) => { ready: Promise<void>; finished: Promise<void> };
};

export function withThemeTransition(origin: Element | null, change: () => void) {
  const root = document.documentElement;
  const doc = document as ViewTransitionDocument;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!origin || reduced || typeof doc.startViewTransition !== "function") {
    change();
    return;
  }
  const box = origin.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const lightOn = root.classList.contains("dark"); // dark to light
  root.classList.add("theme-switching");
  root.dataset.themeDirection = lightOn ? "on" : "off";
  const transition = doc.startViewTransition(change);
  transition.ready
    .then(() => {
      const circle = [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`];
      root.animate(
        { clipPath: lightOn ? circle : [...circle].reverse() },
        {
          duration: DURATION_MS,
          easing: EASING,
          fill: "both",
          pseudoElement: lightOn ? "::view-transition-new(root)" : "::view-transition-old(root)",
        },
      );
    })
    .catch(() => {});
  transition.finished
    .catch(() => {})
    .finally(() => {
      root.classList.remove("theme-switching");
      delete root.dataset.themeDirection;
    });
}
