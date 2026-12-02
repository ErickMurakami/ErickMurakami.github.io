/**
 * Language switch as a text rewrite, not a page refresh.
 *
 * On a plain click of the language toggle, the text blocks currently on screen (navigation
 * labels, headings, paragraphs) get a view-transition name on both sides of the page swap. CSS
 * (styles/language-transition.css) then gives each kind its own motion while the header, backgrounds
 * and the animated circuit stay exactly where they are. Scroll position is restored by the
 * existing navigation logic.
 *
 * - View Transition API + `view-transition-class` only; no dependencies, no per-character work.
 * - Skipped entirely for reduced motion and in browsers without those features: the page then
 *   uses the ordinary page transition, or an instant swap.
 * - Switching again mid-transition cancels the running one first (and the browser never runs two
 *   view transitions at once), so animations cannot overlap.
 *
 * The only coupling to the router is the `astro:before-swap` event, used to tag the incoming
 * document before it replaces the current one.
 */
const NAMES_PREFIX = "lang-";
const MAX_MS = 520; // longest animation is 360 ms; cleanup waits a little longer.

type Kind = "heading" | "text" | "nav";
type Entry = { element: HTMLElement; kind: Kind };

let active = false;
let pending: number[] = [];
let timer: number | undefined;

const supported = () =>
  typeof document.startViewTransition === "function" &&
  typeof CSS !== "undefined" &&
  CSS.supports("view-transition-class", "a");

function candidates(root: ParentNode): Entry[] {
  const seen = new Set<HTMLElement>();
  const entries: Entry[] = [];
  const add = (selector: string, kind: Kind) =>
    root.querySelectorAll<HTMLElement>(selector).forEach((element) => {
      if (seen.has(element)) return;
      seen.add(element);
      entries.push({ element, kind });
    });
  add(".primary-nav a, .footer-inline a", "nav");
  add("main :is(h1, h2, h3, h4), .header .case-title", "heading");
  add("main :is(p, dt, dd, summary, li:not(:has(p, ul, ol, article, div)))", "text");
  return entries;
}

function tag({ element, kind }: Entry, index: number) {
  element.style.setProperty("view-transition-name", `${NAMES_PREFIX}${index}`);
  element.style.setProperty("view-transition-class", `lang-${kind}`);
}

function untag(root: ParentNode) {
  root.querySelectorAll<HTMLElement>("[style*='view-transition-name']").forEach((element) => {
    if (!element.style.getPropertyValue("view-transition-name").startsWith(NAMES_PREFIX)) return;
    element.style.removeProperty("view-transition-name");
    element.style.removeProperty("view-transition-class");
    if (!element.getAttribute("style")) element.removeAttribute("style");
  });
}

function finish() {
  window.clearTimeout(timer);
  untag(document);
  document.documentElement.removeAttribute("data-lang-switch");
  pending = [];
  active = false;
}

function visible(element: HTMLElement) {
  const box = element.getBoundingClientRect();
  return box.bottom > -80 && box.top < innerHeight + 80 && box.width > 0 && box.height > 0;
}

document.addEventListener(
  "click",
  (event) => {
    const link = (event.target as Element | null)?.closest<HTMLAnchorElement>(".language-toggle");
    if (!link) return;
    if (active) {
      // Rapid switching: end the running transition cleanly before starting the next one.
      (document as Document & { activeViewTransition?: { skipTransition(): void } }).activeViewTransition?.skipTransition();
      finish();
    }
    if (
      event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey ||
      matchMedia("(prefers-reduced-motion: reduce)").matches || !supported()
    ) return;
    active = true;
    pending = [];
    candidates(document).forEach((entry, index) => {
      if (!visible(entry.element)) return;
      tag(entry, index);
      pending.push(index);
    });
    document.documentElement.setAttribute("data-lang-switch", "");
    // Safety net: never leave the page tagged if navigation is cancelled or fails.
    timer = window.setTimeout(finish, 3000);
  },
  { capture: true },
);

document.addEventListener("astro:before-swap", (event) => {
  if (!active) return;
  const incoming = event.newDocument;
  const entries = candidates(incoming);
  pending.forEach((index) => entries[index] && tag(entries[index], index));
  incoming.documentElement.setAttribute("data-lang-switch", "");
  window.clearTimeout(timer);
  timer = window.setTimeout(finish, MAX_MS);
});
