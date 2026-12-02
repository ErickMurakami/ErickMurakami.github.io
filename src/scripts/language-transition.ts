/**
 * Language switch as an erase-and-rewrite, not a page refresh.
 *
 * On a plain click of the language toggle, every visible text block gets a view-transition name on
 * both sides of the page swap. The text on screen is erased from right to left (a soft-edged mask
 * over its snapshot), then the translation is written in from left to right. All blocks run at the
 * same time; nothing is staggered across the page. See styles/language-transition.css for timing.
 *
 * - The real DOM text is never edited, only masked snapshots are animated, so layout cannot move
 *   and screen readers always get the complete translated text.
 * - Text identical in both languages (name, technology logos, code) is not animated.
 * - Button labels are wrapped in a span so the button's own border and fill stay put.
 * - Skipped for reduced motion and in browsers without view-transition-class.
 * - Switching again mid-transition cancels the running one first, so animations never overlap.
 * - Only coupling to the router: `astro:before-swap` / `astro:after-swap`.
 */
const NAME = "lang-";
const MAX_NAMED = 90;
const CLEANUP_MS = 900; // longest sequence is ~540 ms; cleanup waits a little longer.

type Kind = "reveal" | "short" | "flow";
type Entry = { element: HTMLElement; kind: Kind };
type Tagged = { index: number; text: string; width: number };

let active = false;
let tagged: Tagged[] = [];
let timer: number | undefined;
let widthStyle: HTMLStyleElement | undefined;

const supported = () =>
  typeof document.startViewTransition === "function" &&
  typeof CSS !== "undefined" &&
  CSS.supports("view-transition-class", "a");

const REVEAL = "main :is(h1, h2, h3, h4), .header .case-title, .hero-status, .role";
const SHORT = ".primary-nav a, .footer-inline a, .button, .hero-links a, .text-link";
const FLOW = "main :is(p, dt, dd, summary, figcaption, blockquote, li:not(:has(p, ul, ol, article, div)))";

const normalise = (element: Element) => (element.textContent ?? "").replace(/\s+/g, " ").trim();

/** The element that carries the name: a button's label span (so its box is never erased), else itself. */
function target(element: HTMLElement): HTMLElement {
  if (!element.matches(".button")) return element;
  const existing = element.querySelector<HTMLElement>(":scope > [data-lang-label]");
  if (existing) return existing;
  const span = document.createElement("span");
  span.setAttribute("data-lang-label", "");
  const nodes = Array.from(element.childNodes).filter((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
  if (!nodes.length) return element;
  nodes[0].before(span);
  nodes.forEach((n) => span.append(n));
  return span;
}

/** Rewritable text blocks in document order (the same order in both languages). */
function candidates(root: Document | ParentNode): Entry[] {
  const all = Array.from(root.querySelectorAll<HTMLElement>(`${REVEAL}, ${SHORT}, ${FLOW}`));
  const set = new Set(all);
  return all
    .filter((element) => {
      for (let parent = element.parentElement; parent; parent = parent.parentElement) if (set.has(parent)) return false;
      return true;
    })
    .map((element) => ({
      element,
      kind: element.matches(REVEAL) ? "reveal" : element.matches(SHORT) ? "short" : "flow",
    }));
}

/** Distance from the element's left edge to the right end of its text, in px. */
function textWidth(element: HTMLElement) {
  const range = document.createRange();
  range.selectNodeContents(element);
  const text = range.getBoundingClientRect();
  const box = element.getBoundingClientRect();
  return Math.ceil(Math.max(text.right - box.left, 0));
}

function tag(element: HTMLElement, kind: Kind, index: number) {
  element.style.setProperty("view-transition-name", `${NAME}${index}`);
  element.style.setProperty("view-transition-class", `lang-${kind}`);
}

function untag(root: ParentNode) {
  root.querySelectorAll<HTMLElement>("[style*='view-transition-name']").forEach((element) => {
    if (!element.style.getPropertyValue("view-transition-name").startsWith(NAME)) return;
    element.style.removeProperty("view-transition-name");
    element.style.removeProperty("view-transition-class");
    if (!element.getAttribute("style")) element.removeAttribute("style");
  });
}

function finish() {
  window.clearTimeout(timer);
  untag(document);
  widthStyle?.remove();
  widthStyle = undefined;
  document.documentElement.removeAttribute("data-lang-switch");
  tagged = [];
  active = false;
}

function visible(element: HTMLElement) {
  const box = element.getBoundingClientRect();
  return box.bottom > -40 && box.top < innerHeight + 40 && box.width > 0 && box.height > 0;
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
    tagged = [];
    candidates(document).forEach(({ element, kind }, index) => {
      if (tagged.length >= MAX_NAMED || !visible(element)) return;
      const named = target(element);
      tag(named, kind, index);
      tagged.push({ index, text: normalise(named), width: textWidth(named) });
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
  for (const { index, text } of tagged) {
    const next = entries[index];
    if (!next) continue;
    // Same wrapper in the incoming document (it has no script-made span yet).
    let element = next.element;
    if (element.matches(".button")) {
      const span = incoming.createElement("span");
      span.setAttribute("data-lang-label", "");
      const nodes = Array.from(element.childNodes).filter((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
      if (nodes.length) {
        nodes[0].before(span);
        nodes.forEach((n) => span.append(n));
        element = span;
      }
    }
    tag(element, next.kind, index);
    // Same text in both languages: shown as is, no animation.
    if (normalise(element) === text) element.style.setProperty("view-transition-class", "lang-same");
  }
  incoming.documentElement.setAttribute("data-lang-switch", "");
  window.clearTimeout(timer);
  timer = window.setTimeout(finish, CLEANUP_MS);
});

document.addEventListener("astro:after-swap", () => {
  if (!active) return;
  // The mask edge travels along the real text width: the wider of old and new, per element.
  const rules: string[] = [];
  const byName = new Map(tagged.map((t) => [`${NAME}${t.index}`, t]));
  document.querySelectorAll<HTMLElement>("[style*='view-transition-name']").forEach((element) => {
    const name = element.style.getPropertyValue("view-transition-name");
    const old = byName.get(name);
    if (!old) return;
    const width = Math.max(old.width, textWidth(element));
    rules.push(`::view-transition-old(${name}),::view-transition-new(${name}){--lang-w:${width}px}`);
  });
  widthStyle?.remove();
  widthStyle = document.createElement("style");
  widthStyle.setAttribute("data-astro-transition-persist", "lang-w");
  widthStyle.textContent = rules.join("");
  document.head.append(widthStyle);
});
