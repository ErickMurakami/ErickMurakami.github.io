// Header modes, each enabled by an attribute on <html> (set in Layout.astro).
// Without an attribute its behaviour is off and the header is left untouched.
//   data-hx-transparent  header is transparent over the homepage hero until scrolled
//   data-hx-track        nav indicator follows the homepage chapter being read
//   data-hx-brand        EM. carries the lava flow; the name appears once the hero name has left
let cleanup = () => {};
const lifecycle = new AbortController();
const on = (mode: string) => document.documentElement.hasAttribute(`data-hx-${mode}`);
// classList.remove/toggle rewrite the attribute even when nothing changes, which
// observers see as mutations; only touch it when the state really differs.
const setClass = (el: Element, name: string, force: boolean) => {
  if (el.classList.contains(name) !== force) el.classList.toggle(name, force);
};

function initializeHeaderModes() {
  cleanup();
  const header = document.querySelector<HTMLElement>(".header");
  const nav = header?.querySelector<HTMLElement>(".primary-nav");
  if (!header || !nav) return;
  const controller = new AbortController();
  const { signal } = controller;
  const home = document.querySelector<HTMLElement>(".portfolio-home");
  const hero = home?.querySelector<HTMLElement>(".hero");

  // Live tracking: one indicator that slides between nav links.
  let indicator = nav.querySelector<HTMLElement>(".nav-indicator");
  if (!indicator) {
    indicator = document.createElement("span");
    indicator.className = "nav-indicator";
    indicator.setAttribute("aria-hidden", "true");
    nav.append(indicator);
  }
  const links = [...nav.querySelectorAll<HTMLAnchorElement>("a")];
  const chapters = home
    ? ["projects", "blog", "about", "contact"]
        .map((id) => ({
          section: document.getElementById(id),
          link: links.find((link) => link.hash === `#${id}` || (id === "about" && /\/about\/$/.test(link.pathname))),
        }))
        .filter((c): c is { section: HTMLElement; link: HTMLAnchorElement } => Boolean(c.section && c.link))
    : [];
  const moveIndicator = (link?: HTMLAnchorElement | null) => {
    if (!link) { setClass(indicator!, "is-on", false); return; }
    const navBox = nav.getBoundingClientRect(), box = link.getBoundingClientRect();
    const inset = parseFloat(getComputedStyle(link).paddingLeft) || 0;
    indicator!.style.setProperty("--ind-x", `${box.left - navBox.left + inset}px`);
    indicator!.style.setProperty("--ind-w", `${box.width - inset * 2}px`);
    setClass(indicator!, "is-on", true);
  };

  let frame = 0;
  const progress = header.querySelector<HTMLElement>(".scroll-progress");
  const update = () => {
    frame = 0;
    const y = scrollY;
    // Reading progress: share of the page already scrolled past.
    const scrollable = document.documentElement.scrollHeight - innerHeight;
    progress?.style.setProperty("transform", `scaleX(${scrollable > 0 ? Math.min(1, Math.max(0, y / scrollable)).toFixed(4) : 0})`);
    const headerBottom = header.getBoundingClientRect().bottom;

    // Transparent over hero: solid once the page has moved. Each mode only
    // touches the header while it is switched on.
    // Only the homepage hero sits under a transparent header.
    if (on("transparent") && hero) setClass(header, "is-scrolled", y > 8);
    else setClass(header, "is-scrolled", false);

    // Brand: show the name beside EM. only once the hero name has opened and left.
    if (on("brand") && hero) {
      const exit = (headerBottom - hero.getBoundingClientRect().top) / (hero.offsetHeight * 0.55);
      setClass(header, "name-away", exit > 0.8);
    } else setClass(header, "name-away", false);

    // Tracking: the chapter whose top has passed a line below the header.
    if (on("track")) {
      if (chapters.length) {
        // Same hand-over point as the compact chapter bar: the section reaching the header.
        const line = headerBottom + 24;
        let active: (typeof chapters)[number] | undefined;
        for (const chapter of chapters) if (chapter.section.getBoundingClientRect().top <= line) active = chapter;
        if (innerHeight + y >= document.documentElement.scrollHeight - 2) active = chapters.at(-1);
        for (const { link } of chapters) {
          const current = link === active?.link;
          setClass(link, "is-tracked", current);
          if (link.hash) {
            if (current) link.setAttribute("aria-current", "location");
            else if (link.getAttribute("aria-current") === "location") link.removeAttribute("aria-current");
          }
        }
        moveIndicator(active?.link);
      } else moveIndicator(links.find((link) => link.hasAttribute("aria-current")));
    } else {
      setClass(indicator!, "is-on", false);
      for (const link of links) setClass(link, "is-tracked", false);
    }
  };
  const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
  window.addEventListener("scroll", schedule, { passive: true, signal });
  window.addEventListener("resize", schedule, { passive: true, signal });
  document.addEventListener("fx:change", schedule, { signal });
  update();
  cleanup = () => {
    controller.abort();
    cancelAnimationFrame(frame);
  };
}

document.addEventListener("astro:before-swap", () => cleanup(), { signal: lifecycle.signal });
document.addEventListener("astro:page-load", initializeHeaderModes, { signal: lifecycle.signal });
initializeHeaderModes();
if (import.meta.hot) import.meta.hot.dispose(() => { cleanup(); lifecycle.abort(); });
