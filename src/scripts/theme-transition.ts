/**
 * Radial theme reveal. The new theme grows out of the toggle button as a soft-edged circle (dark
 * to light, "switching a light on") or the old light theme closes back into it (light to dark,
 * "switching it off"). See styles/transitions.css for the masks.
 *
 * Uses the View Transition API. Where that is unavailable, or when the visitor prefers reduced
 * motion, the theme simply changes at once. Self-contained: no framework events, no dependencies.
 * A second click while a reveal runs finishes the running one first, so reveals never overlap.
 */
const DURATION_MS = 540;
const EASE_ON = "cubic-bezier(0.22, 1, 0.36, 1)";
const EASE_OFF = "cubic-bezier(0.65, 0, 0.35, 1)";

type Transition = { ready: Promise<void>; finished: Promise<void>; skipTransition(): void };
type ViewTransitionDocument = Document & { startViewTransition?: (update: () => void) => Transition };

let running: Transition | undefined;

export function withThemeTransition(origin: Element | null, change: () => void) {
  const root = document.documentElement;
  const doc = document as ViewTransitionDocument;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!origin || reduced || typeof doc.startViewTransition !== "function") {
    change();
    return;
  }
  running?.skipTransition();
  const box = origin.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  const reach = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const feather = Math.min(160, Math.max(72, reach * 0.12));
  const lightOn = root.classList.contains("dark"); // dark to light
  root.classList.add("theme-switching");
  root.dataset.themeDirection = lightOn ? "on" : "off";
  root.style.setProperty("--reveal-x", `${x}px`);
  root.style.setProperty("--reveal-y", `${y}px`);
  root.style.setProperty("--reveal-feather", `${feather}px`);
  const transition = doc.startViewTransition(change);
  running = transition;
  transition.ready
    .then(() => {
      const full = `${reach + feather}px`;
      root.animate(
        { "--reveal-r": lightOn ? ["0px", full] : [full, "0px"] },
        {
          duration: DURATION_MS,
          easing: lightOn ? EASE_ON : EASE_OFF,
          fill: "both",
          pseudoElement: lightOn ? "::view-transition-new(root)" : "::view-transition-old(root)",
        },
      );
    })
    .catch(() => {});
  transition.finished
    .catch(() => {})
    .finally(() => {
      if (running !== transition) return;
      running = undefined;
      root.classList.remove("theme-switching");
      delete root.dataset.themeDirection;
      for (const name of ["--reveal-x", "--reveal-y", "--reveal-feather"]) root.style.removeProperty(name);
    });
}
