import { synchronizeShowcase } from "./expertise";
import { withThemeTransition } from "./theme-transition";

let cleanup = () => {};
let readingPosition: ReadingPosition | undefined;
let activeHomeSection: string | undefined;
let homeScrollTarget: string | undefined;
const lifecycle = new AbortController();
const lifecycleOptions = { signal: lifecycle.signal };
function applyTheme(dark: boolean, root = document.documentElement) {
  root.classList.toggle("dark", dark);
  root.dataset.theme = dark ? "dark" : "light";
  root.style.colorScheme = dark ? "dark" : "light";
}
function initializeHeader() {
  cleanup();
  const controller = new AbortController();
  const { signal } = controller;
  if (!document.querySelector(".portfolio-home")) {
    activeHomeSection = undefined;
    homeScrollTarget = undefined;
  }
  else if (location.hash) activeHomeSection = location.hash.slice(1);
  let resizeObserver: ResizeObserver | undefined;
  let projectFrame = 0;
  const header = document.querySelector<HTMLElement>(".header");
  const caseBar = document.querySelector("[data-case-bar]");
  // Case studies and articles compact the header; listings compact their own bar.
  const compactTarget = caseBar ? header : document.querySelector<HTMLElement>("[data-listing-bar]");
  let fitBar: (() => void) | undefined;
  if (!caseBar) document.documentElement.style.removeProperty("--anchor-offset");
  if (compactTarget && header) {
    // The bar is sticky but in flow, so shrinking it would pull the page up under the reader. Both
    // heights are measured here; the CSS then trades the lost height for an equal bottom margin.
    const bar = compactTarget.querySelector<HTMLElement>(".case-bar")!;
    let measuredWidth = 0;
    const heights = (compact: boolean) => {
      compactTarget.classList.toggle("is-compact", compact);
      return [bar.getBoundingClientRect().height, compactTarget.getBoundingClientRect().height];
    };
    fitBar = () => {
      if (compactTarget.offsetWidth === measuredWidth) return;
      const compact = compactTarget.classList.contains("is-compact");
      compactTarget.dataset.bar = "measuring";
      const [full, fullTarget] = heights(false);
      const [small, smallTarget] = heights(true);
      compactTarget.classList.toggle("is-compact", compact);
      compactTarget.style.setProperty("--bar-full", `${full}px`);
      compactTarget.style.setProperty("--bar-compact", `${small}px`);
      compactTarget.style.setProperty("--bar-lost", `${fullTarget - smallTarget}px`);
      // Anchors land below the compact bar, which is what covers the text once the page has moved.
      if (caseBar) document.documentElement.style.setProperty("--anchor-offset", `${smallTarget + 16}px`);
      compactTarget.dataset.bar = "settling";
      measuredWidth = compactTarget.offsetWidth; // Reading it applies the sizes before transitions resume.
      compactTarget.dataset.bar = "fitted";
    };
    // A late font can change how the title wraps.
    document.fonts?.ready.then(() => {
      if (signal.aborted) return;
      measuredWidth = 0;
      fitBar?.();
    });
    const updateReadingHeader = () =>
      compactTarget.classList.toggle("is-compact", window.scrollY > 64);
    if (readingPosition)
      compactTarget.classList.toggle("is-compact", readingPosition.y > 64);
    else updateReadingHeader();
    fitBar();
    window.addEventListener("scroll", updateReadingHeader, {
      passive: true,
      signal,
    });
  }
  if (header && "ResizeObserver" in window) {
    resizeObserver = new ResizeObserver(() => {
      const height = header.getBoundingClientRect().height;
      document.documentElement.style.setProperty("--header-height", `${height}px`);
      document.documentElement.style.setProperty("--header-offset", `${height + 16}px`);
      fitBar?.();
    });
    resizeObserver.observe(header);
  }
  const updateSectionNavigation = () => {
    const languageToggle =
      document.querySelector<HTMLAnchorElement>(".language-toggle");
    if (
      languageToggle &&
      (location.pathname === "/" || location.pathname === "/pt/") &&
      location.hash &&
      document.getElementById(location.hash.slice(1))
    ) {
      languageToggle.hash = location.hash;
    } else if (languageToggle && document.querySelector(".portfolio-home")) {
      languageToggle.hash = "";
    }

    document
      .querySelectorAll<HTMLAnchorElement>(".primary-nav a")
      .forEach((link) => {
        if (link.pathname === location.pathname && link.hash) {
          if (link.hash === (activeHomeSection ? `#${activeHomeSection}` : location.hash))
            link.setAttribute("aria-current", "location");
          else link.removeAttribute("aria-current");
        }
      });
  };
  document.addEventListener(
    "click",
    (event) => {
      const link = (event.target as Element | null)?.closest<HTMLAnchorElement>(
        "a[href]",
      );
      if (
        !link ||
        link.classList.contains("language-toggle") ||
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        link.origin !== location.origin ||
        link.pathname !== location.pathname ||
        !link.hash ||
        !document.querySelector(".portfolio-home") ||
        !link.closest(".primary-nav, .hero, .footer")
      )
        return;
      const target = document.getElementById(decodeURIComponent(link.hash.slice(1)));
      if (!target) return;
      event.preventDefault();
      activeHomeSection = target.id;
      // Keep native anchor URLs as a no-JavaScript fallback, with clean URLs on normal clicks.
      if (location.hash) history.replaceState(history.state, "", location.pathname + location.search);
      cancelAnimationFrame(projectFrame);
      projectFrame = requestAnimationFrame(() => {
        homeScrollTarget = matchMedia("(prefers-reduced-motion: reduce)").matches ? undefined : target.id;
        revealSection(target,
          matchMedia("(prefers-reduced-motion: reduce)").matches
            ? "instant"
            : "smooth",
        );
        updateSectionNavigation();
      });
    },
    { signal, capture: true },
  );
  updateSectionNavigation();
  window.addEventListener("scrollend", () => { homeScrollTarget = undefined; }, { signal });
  window.addEventListener("hashchange", () => {
    activeHomeSection = location.hash.slice(1) || undefined;
    updateSectionNavigation();
  }, { signal });
  const button = document.querySelector<HTMLButtonElement>(".theme");
  applyTheme(document.documentElement.classList.contains("dark"));
  function updateTheme() {
    const light = !document.documentElement.classList.contains("dark");
    button?.setAttribute("aria-pressed", String(light));
    button?.setAttribute(
      "aria-label",
      document.documentElement.lang === "pt-BR"
        ? light
          ? "Ativar tema escuro"
          : "Ativar tema claro"
        : light
          ? "Switch to dark theme"
          : "Switch to light theme",
    );
  }
  updateTheme();
  button?.addEventListener(
    "click",
    () => withThemeTransition(button ?? null, () => {
      applyTheme(!document.documentElement.classList.contains("dark"));
      try {
        localStorage.setItem(
          "theme",
          document.documentElement.classList.contains("dark")
            ? "dark"
            : "light",
        );
      } catch {}
      updateTheme();
    }),
    { signal },
  );
  cleanup = () => {
    controller.abort();
    resizeObserver?.disconnect();
    cancelAnimationFrame(projectFrame);
  };
}
document.addEventListener("astro:before-swap", () => cleanup(), lifecycleOptions);
document.addEventListener("astro:after-swap", initializeHeader, lifecycleOptions);
document.addEventListener("astro:page-load", initializeHeader, lifecycleOptions);
initializeHeader();

// Restore only an explicitly requested equivalent-language navigation. Astro
// continues to own ordinary navigation and browser-history scroll restoration.
interface ReadingPosition {
  x: number;
  y: number;
  anchor?: string;
  offset?: number;
  showcaseProgress?: number;
  homeDestination?: string;
}
function releasedDocumentY(target: HTMLElement) {
  const showcase = target.closest<HTMLElement>(".is-scroll-showcase");
  const sticky = showcase?.querySelector<HTMLElement>(".showcase-sticky");
  if (!showcase || !sticky || !sticky.contains(target)) {
    // Read layout coordinates so scroll-driven visual scaling cannot move a target.
    if (target.closest('.portfolio-home')) {
      let top = 0;
      for (let node: HTMLElement | null = target; node; node = node.offsetParent as HTMLElement | null) top += node.offsetTop;
      return top;
    }
    return target.getBoundingClientRect().top + scrollY;
  }
  return (
    showcase.getBoundingClientRect().top +
    scrollY +
    showcase.offsetHeight -
    sticky.offsetHeight +
    target.getBoundingClientRect().top -
    sticky.getBoundingClientRect().top
  );
}
function revealSection(target: HTMLElement, behavior: ScrollBehavior = "instant") {
  const headerOffset =
    parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue(
        "--header-offset",
      ),
    ) ||
    (document.querySelector(".header")?.getBoundingClientRect().height ?? 0) +
      16;
  scrollTo({
    top: releasedDocumentY(target) + parseFloat(getComputedStyle(target).paddingTop) - headerOffset,
    behavior,
  });
  synchronizeShowcase();
}
function revealProjects(behavior: ScrollBehavior = "instant") {
  const projects = document.getElementById("projects");
  if (projects) revealSection(projects, behavior);
}
// A link straight to a section is placed by the browser before the title bar has been measured, which
// leaves the heading behind it. Place it again once loaded, unless this is a reload or the reader has moved.
{
  const entry = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  if (location.hash && entry?.type === "navigate" && document.querySelector("[data-case-bar]")) {
    let moved = false;
    const reader = new AbortController();
    for (const type of ["wheel", "touchstart", "keydown", "pointerdown"])
      window.addEventListener(type, () => { moved = true; }, { passive: true, signal: reader.signal });
    const place = () => {
      if (!moved) document.querySelector(":target")?.scrollIntoView({ behavior: "instant" });
    };
    // The browser makes its own final placement just after load, so wait two frames for it.
    const finish = () => document.fonts.ready.then(() =>
      requestAnimationFrame(() => requestAnimationFrame(() => { place(); reader.abort(); })));
    place();
    if (document.readyState === "complete") finish();
    else window.addEventListener("load", finish, { once: true });
  }
}
let projectNavigation = false;
let firstPageLoad = true;
document.addEventListener("astro:page-load", () => {
  if (firstPageLoad && location.hash === "#projects") revealProjects();
  firstPageLoad = false;
}, lifecycleOptions);
const englishPath = (path: string) =>
  path === "/pt/" ? "/" : path.replace(/^\/pt\//, "/");

document.addEventListener("astro:before-swap", (event) => {
  const { from, to, sourceElement, newDocument, navigationType } = event;
  projectNavigation =
    to.hash === "#projects" &&
    navigationType !== "traverse" &&
    !sourceElement?.closest(".language-toggle");
  // Apply the selected theme before the new root is swapped into the document.
  applyTheme(document.documentElement.classList.contains("dark"), newDocument.documentElement);
  // The swap replaces the root's style attribute; carry the measured header height across so the
  // hero's top padding does not fall back to its default (a visible jump) until the header is re-measured.
  const headerHeight = document.documentElement.style.getPropertyValue("--header-height");
  if (headerHeight) newDocument.documentElement.style.setProperty("--header-height", headerHeight);
  readingPosition = undefined;
  if (
    !sourceElement?.closest(".language-toggle") ||
    englishPath(from.pathname) !== englishPath(to.pathname)
  )
    return;
  readingPosition = { x: scrollX, y: scrollY };
  if (homeScrollTarget) {
    readingPosition.homeDestination = homeScrollTarget;
    homeScrollTarget = undefined;
    window.scrollTo({ left: scrollX, top: scrollY, behavior: "instant" });
  }
  newDocument
    .querySelector("[data-listing-bar]")
    ?.classList.toggle("is-compact", readingPosition.y > 64);
  if (newDocument.querySelector("[data-case-bar]"))
    newDocument
      .querySelector(".header")
      ?.classList.toggle("is-compact", readingPosition.y > 64);
  const showcase = document.querySelector<HTMLElement>(".is-scroll-showcase");
  if (showcase) {
    const top = parseFloat(showcase.style.getPropertyValue("--showcase-top"));
    const travel =
      showcase.offsetHeight -
      showcase.querySelector<HTMLElement>(".showcase-sticky")!.offsetHeight;
    const progress = (top - showcase.getBoundingClientRect().top) / travel;
    if (progress >= 0 && progress <= 1)
      readingPosition.showcaseProgress = progress;
  }
  const anchorId = from.hash.slice(1) || (document.querySelector(".portfolio-home") ? activeHomeSection : undefined);
  const anchor = anchorId
    ? document.getElementById(decodeURIComponent(anchorId))
    : null;
  if (anchor && newDocument.getElementById(anchor.id)) {
    readingPosition.anchor = anchor.id;
    readingPosition.offset = scrollY - releasedDocumentY(anchor);
  }
}, lifecycleOptions);

document.addEventListener("astro:after-swap", () => {
  const position = readingPosition;
  readingPosition = undefined;
  if (!position) {
    if (projectNavigation) revealProjects();
    projectNavigation = false;
    return;
  }
  projectNavigation = false;
  if (position.homeDestination) {
    const target = document.getElementById(position.homeDestination);
    if (target) {
      revealSection(target);
      return;
    }
  }
  // Both initializers run earlier in this event, before the transition snapshot.
  {
    let y = position.y;
    const showcase = document.querySelector<HTMLElement>(".is-scroll-showcase");
    const anchor = position.anchor
      ? document.getElementById(position.anchor)
      : null;
    if (showcase && position.showcaseProgress !== undefined) {
      const top = parseFloat(showcase.style.getPropertyValue("--showcase-top"));
      const travel =
        showcase.offsetHeight -
        showcase.querySelector<HTMLElement>(".showcase-sticky")!.offsetHeight;
      y =
        showcase.getBoundingClientRect().top +
        scrollY -
        top +
        travel * position.showcaseProgress;
    } else if (anchor) {
      y = releasedDocumentY(anchor) + (position.offset ?? 0);
    }
    window.scrollTo({ left: position.x, top: y, behavior: "instant" });
    synchronizeShowcase();
  }
}, lifecycleOptions);

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    cleanup();
    lifecycle.abort();
  });
}
