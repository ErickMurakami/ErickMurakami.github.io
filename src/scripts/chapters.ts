// Homepage chapter headings compact into a sticky bar while their section is read.
// The bar takes over exactly where the in-flow <h2> sits, at the same scale, then
// shrinks to the compact size used by case-study titles; a short descriptor is
// revealed beside it. Everything derives from scroll position, so reversing the
// scroll reverses the motion. The bar is out of flow, so nothing shifts.
let cleanup = () => {};
const lifecycle = new AbortController();
const COMPACT_DISTANCE = 120; // px of scrolling over which the heading compacts
const clamp = (value: number) => Math.min(1, Math.max(0, value));

interface Chapter {
  band: HTMLElement;
  bar: HTMLElement;
  inner: HTMLElement;
  heading: HTMLElement;
  title: HTMLElement;
  scale: number;
  titleOffset: number;
  height: number;
}

function initializeChapters() {
  cleanup();
  const home = document.querySelector(".portfolio-home");
  const header = document.querySelector<HTMLElement>(".header");
  if (!home || !header) return;
  const chapters: Chapter[] = [];
  home.querySelectorAll<HTMLElement>(".home-band").forEach((band) => {
    const bar = band.querySelector<HTMLElement>(":scope > [data-chapter-bar]");
    const inner = bar?.querySelector<HTMLElement>(".chapter-bar-inner");
    const heading = band.querySelector<HTMLElement>("[data-chapter-heading]");
    const title = bar?.querySelector<HTMLElement>("[data-chapter-title]");
    if (bar && inner && heading && title)
      chapters.push({ band, bar, inner, heading, title, scale: 1, titleOffset: 0, height: 0 });
  });
  if (!chapters.length) return;
  const controller = new AbortController();
  const { signal } = controller;
  const root = document.documentElement;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  root.classList.add("has-chapter-bars");
  let frame = 0;

  const measure = () => {
    for (const chapter of chapters) {
      chapter.height = chapter.inner.offsetHeight;
      chapter.titleOffset = chapter.title.getBoundingClientRect().top - chapter.inner.getBoundingClientRect().top;
      const full = parseFloat(getComputedStyle(chapter.heading).fontSize);
      const compact = parseFloat(getComputedStyle(chapter.title).fontSize);
      chapter.scale = compact > 0 ? Math.max(1, full / compact) : 1;
    }
  };

  const update = () => {
    frame = 0;
    const top = header.getBoundingClientRect().bottom;
    // Read every rectangle first, then write, to avoid forced layouts.
    const states = chapters.map((chapter) => {
      const heading = chapter.heading.getBoundingClientRect();
      const band = chapter.band.getBoundingClientRect();
      const travelled = top + chapter.titleOffset - heading.top;
      const active = travelled > 0 && band.bottom > top;
      let progress = clamp(travelled / COMPACT_DISTANCE);
      if (reduced.matches) progress = active ? 1 : 0;
      const visible = Math.min(chapter.height, Math.max(0, band.bottom - top));
      return { active, progress, clip: chapter.height - visible };
    });
    chapters.forEach((chapter, index) => {
      const state = states[index];
      chapter.band.classList.toggle("is-compact", state.active);
      // The bar's shortcut link only accepts pointer input once it is legible.
      chapter.band.classList.toggle("is-settled", state.active && state.progress > 0.8);
      if (!state.active) return;
      const { style } = chapter.bar;
      style.setProperty("--chapter-scale", String(1 + (chapter.scale - 1) * (1 - state.progress)));
      style.setProperty("--chapter-progress", state.progress.toFixed(3));
      style.setProperty("--chapter-reveal", clamp((state.progress - 0.55) / 0.45).toFixed(3));
      style.setProperty("--chapter-clip", `${state.clip.toFixed(1)}px`);
    });
  };
  const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
  const remeasure = () => { measure(); schedule(); };

  measure();
  update();
  window.addEventListener("scroll", schedule, { passive: true, signal });
  window.addEventListener("resize", remeasure, { passive: true, signal });
  reduced.addEventListener("change", schedule, { signal });
  document.fonts.ready.then(() => { if (!signal.aborted) remeasure(); });
  cleanup = () => {
    controller.abort();
    cancelAnimationFrame(frame);
    root.classList.remove("has-chapter-bars");
    for (const chapter of chapters) chapter.band.classList.remove("is-compact", "is-settled");
  };
}

document.addEventListener("astro:before-swap", () => cleanup(), { signal: lifecycle.signal });
document.addEventListener("astro:page-load", initializeChapters, { signal: lifecycle.signal });
initializeChapters();
if (import.meta.hot) import.meta.hot.dispose(() => { cleanup(); lifecycle.abort(); });
