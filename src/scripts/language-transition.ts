/**
 * Language switch as a text rewrite, not a page refresh.
 *
 * On a plain click of the language toggle, the text blocks on screen get a view-transition name
 * on both sides of the page swap. Only blocks whose text really changes animate:
 *   - headings and short labels are revealed left to right (a soft mask sweeping across),
 *   - paragraphs, list text, buttons and navigation labels cross-fade,
 * each with a small top-to-bottom stagger, so the page reads as being rewritten in place.
 * Text that is identical in both languages (the name, technology logos, code) is left alone, and
 * the header, backgrounds and the animated circuit do not take part at all.
 *
 * - View Transition API + view-transition-class only; no dependencies, no per-character work.
 * - Skipped for reduced motion and in browsers without those features: the page then uses the
 *   ordinary page transition, or an instant swap.
 * - Switching again mid-transition cancels the running one first (the browser never runs two view
 *   transitions at once), so animations cannot overlap.
 * - Scroll position is restored by the existing navigation logic.
 *
 * The only coupling to the router is the `astro:before-swap` event, used to tag the incoming
 * document before it replaces the current one.
 */
const NAME = "lang-";
const MAX_NAMED = 90;
const STAGGER_MS = 16;
const STAGGER_CAP_MS = 96;
const CLEANUP_MS = 700; // longest animation is ~480 ms (incl. stagger); cleanup waits a little longer.

type Kind = "reveal" | "fade";
type Entry = { element: HTMLElement; kind: Kind };
type Tagged = { index: number; text: string };

let active = false;
let tagged: Tagged[] = [];
let timer: number | undefined;
let delayStyle: HTMLStyleElement | undefined;

const supported = () =>
  typeof document.startViewTransition === "function" &&
  typeof CSS !== "undefined" &&
  CSS.supports("view-transition-class", "a");

const REVEAL = "main :is(h1, h2, h3, h4), .header .case-title, .hero-status, .role";
const FADE = [
  ".primary-nav a",
  ".footer-inline a",
  ".button",
  ".hero-links a",
  ".text-link",
  "main :is(p, dt, dd, summary, figcaption, blockquote, li:not(:has(p, ul, ol, article, div)))",
].join(", ");

const normalise = (element: Element) => (element.textContent ?? "").replace(/\s+/g, " ").trim();

/** Rewritable text blocks in document order (the same order in both languages). */
function candidates(root: ParentNode): Entry[] {
  const all = Array.from(root.querySelectorAll<HTMLElement>(`${REVEAL}, ${FADE}`));
  const set = new Set(all);
  return all
    .filter((element) => {
      for (let parent = element.parentElement; parent; parent = parent.parentElement) if (set.has(parent)) return false;
      return true;
    })
    .map((element) => ({ element, kind: element.matches(REVEAL) ? "reveal" : "fade" }));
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
  delayStyle?.remove();
  delayStyle = undefined;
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
      tag(element, kind, index);
      tagged.push({ index, text: normalise(element) });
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
  const rules: string[] = [];
  let rank = 0;
  for (const { index, text } of tagged) {
    const next = entries[index];
    if (!next) continue;
    tag(next.element, next.kind, index);
    if (normalise(next.element) === text) {
      // Same text in both languages: shown as is, no animation.
      next.element.style.setProperty("view-transition-class", "lang-same");
      continue;
    }
    const delay = Math.min(rank++ * STAGGER_MS, STAGGER_CAP_MS);
    if (delay) rules.push(`::view-transition-new(${NAME}${index}){animation-delay:${delay}ms}`);
  }
  if (rules.length) {
    delayStyle = document.createElement("style");
    delayStyle.textContent = rules.join("");
    document.head.append(delayStyle);
  }
  incoming.documentElement.setAttribute("data-lang-switch", "");
  window.clearTimeout(timer);
  timer = window.setTimeout(finish, CLEANUP_MS);
});
