// Reading aids for case studies and articles: the contents rail marks the
// section being read, and code blocks gain a copy action. Both are progressive:
// without JavaScript the anchors and code remain fully usable.
let cleanup = () => {};
const lifecycle = new AbortController();

function trackContents(signal: AbortSignal) {
  const toc = document.querySelector<HTMLElement>("[data-toc]");
  const links = [...(toc?.querySelectorAll<HTMLAnchorElement>("a[href^='#']") ?? [])];
  const headings = links
    .map((link) => document.getElementById(decodeURIComponent(link.hash.slice(1))))
    .filter((heading): heading is HTMLElement => Boolean(heading));
  if (!toc || !headings.length) return;
  let frame = 0;
  const update = () => {
    frame = 0;
    const offset = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--header-offset")) || 96;
    const line = offset + Math.min(160, innerHeight * 0.2);
    let active = headings[0];
    for (const heading of headings) if (heading.getBoundingClientRect().top <= line) active = heading;
    if (innerHeight + scrollY >= document.documentElement.scrollHeight - 2) active = headings.at(-1)!;
    for (const link of links) {
      if (link.hash === `#${encodeURIComponent(active.id)}` || link.hash === `#${active.id}`) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    }
  };
  const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
  window.addEventListener("scroll", schedule, { passive: true, signal });
  update();
  signal.addEventListener("abort", () => cancelAnimationFrame(frame));
}

function enhanceCode(signal: AbortSignal) {
  if (!navigator.clipboard) return;
  const pt = document.documentElement.lang === "pt-BR";
  // When copying is blocked the code is selected instead, so the button says what to do next.
  const touch = matchMedia("(hover: none) and (pointer: coarse)").matches;
  const keys = /Mac/.test(navigator.platform) ? "⌘C" : "Ctrl+C";
  const labels = pt
    ? { copy: "Copiar", copied: "Copiado", select: touch ? "Selecionado, copie agora" : `Selecionado, tecle ${keys}`, aria: "Copiar código" }
    : { copy: "Copy", copied: "Copied", select: touch ? "Selected, now copy it" : `Selected, press ${keys}`, aria: "Copy code" };
  document.querySelectorAll<HTMLPreElement>(".prose pre").forEach((pre) => {
    // Initialisation can run again for the same document; reuse the wrapper and rebind.
    let button = pre.parentElement?.classList.contains("code-block")
      ? pre.parentElement.querySelector<HTMLButtonElement>(".code-copy")
      : null;
    if (!button) {
      const wrapper = document.createElement("div");
      wrapper.className = "code-block";
      button = document.createElement("button");
      button.type = "button";
      button.className = "code-copy";
      button.setAttribute("aria-live", "polite");
      button.title = labels.aria;
      pre.before(wrapper);
      wrapper.append(pre, button);
    }
    button.textContent = labels.copy;
    const action = button;
    let timer: ReturnType<typeof setTimeout> | undefined;
    action.addEventListener("click", async () => {
      let shownFor = 1600;
      try {
        await navigator.clipboard.writeText(pre.querySelector("code")?.innerText ?? pre.innerText);
        action.textContent = labels.copied;
      } catch {
        // Clipboard denied: select the code so it can be copied manually.
        getSelection()?.selectAllChildren(pre.querySelector("code") ?? pre);
        action.textContent = labels.select;
        shownFor = 5000;
      }
      clearTimeout(timer);
      timer = setTimeout(() => { action.textContent = labels.copy; }, shownFor);
    }, { signal });
    signal.addEventListener("abort", () => clearTimeout(timer));
  });
}

// Wide tables and long code lines scroll horizontally; keep them keyboard reachable.
function focusableOverflow(signal: AbortSignal) {
  const pt = document.documentElement.lang === "pt-BR";
  const update = () => document.querySelectorAll<HTMLElement>(".prose table, .prose pre").forEach((region) => {
    if (region.scrollWidth > region.clientWidth + 1) {
      region.tabIndex = 0;
      if (region.tagName === "TABLE") return;
      region.setAttribute("role", "region");
      region.setAttribute("aria-label", pt ? "Exemplo de código" : "Code example");
    } else if (region.hasAttribute("tabindex")) {
      region.removeAttribute("tabindex");
      region.removeAttribute("role");
      region.removeAttribute("aria-label");
    }
  });
  update();
  window.addEventListener("resize", update, { passive: true, signal });
}

function initializeReading() {
  cleanup();
  const controller = new AbortController();
  trackContents(controller.signal);
  enhanceCode(controller.signal);
  focusableOverflow(controller.signal);
  cleanup = () => controller.abort();
}

document.addEventListener("astro:before-swap", () => cleanup(), { signal: lifecycle.signal });
document.addEventListener("astro:page-load", initializeReading, { signal: lifecycle.signal });
initializeReading();
if (import.meta.hot) import.meta.hot.dispose(() => { cleanup(); lifecycle.abort(); });
