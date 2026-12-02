let cleanup = () => {};
let navigated = false; // true once a client-side navigation has happened in this document
const lifecycle = new AbortController();
function initializeEnvironment() {
  cleanup();
  const controller = new AbortController();
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  const targets = document.querySelectorAll<HTMLElement>('.project-card, .expertise-card, .about-introduction, .about-subsection, .education-entry, .home-section-intro');
  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-revealed');
      observer.unobserve(entry.target);
    });
  }, { threshold: 0.06 });
  // After a client-side navigation the page-content entrance (styles/transitions.css) already brings the
  // visible part of the page in; hiding those cards again here made them vanish and fade back. Only content
  // below the fold still reveals as it is scrolled to. A full page load keeps the original behaviour.
  const inView = (target: HTMLElement) => { const box = target.getBoundingClientRect(); return box.top < innerHeight && box.bottom > 0; };
  if (!media.matches) targets.forEach(target => { if (navigated && inView(target)) return; target.classList.add('reveal'); observer.observe(target); });
  const revealAll = () => targets.forEach(target => target.classList.add('is-revealed'));
  media.addEventListener('change', revealAll, { signal: controller.signal });
  const visibility = () => {
    document.documentElement.classList.toggle('page-hidden', document.hidden);
  };
  document.addEventListener('visibilitychange', visibility, { signal: controller.signal });
  visibility();
  cleanup = () => { controller.abort(); observer.disconnect(); };
}
document.addEventListener('astro:before-swap', () => { navigated = true; cleanup(); }, { signal: lifecycle.signal });
document.addEventListener('astro:page-load', initializeEnvironment, { signal: lifecycle.signal });
initializeEnvironment();
if (import.meta.hot) import.meta.hot.dispose(() => { cleanup(); lifecycle.abort(); });
