# Engineering portfolio redesign

## Identity recovery (December 2026)

The first refinement flattened the site into one surface and lost the original contrast. This pass restores the chapter surfaces from the original tokens (softened towards greys stepped from the near-black hero), the slate primary button and the warm foreground, and keeps separation by tone instead of rules.

- Chapter titles compact into a sticky bar while their chapter is read, taking over at the same scale as the in-flow heading; the bar is `aria-hidden`, out of flow and static with reduced motion.
- One motion vocabulary (`--ease`, `--dur-fast/base/slow`) and one hover language: the waveform's colours travelling across buttons, titles and links.
- Removed: eyebrows above headings, the decorative status dot, the header role, the footer bio and colophon, the hover accent bar on project rows, a hidden progress element, a nested labelled section, dead CSS and redundant rules and separators.
- The waveform returns behind the hero copy, faint under the letters.

## Editorial refinement (December 2026)

The previous iteration worked, but its surfaces competed with its content: five tinted chapter bands with gradient fades, content scaled and tilted by scroll position, a waveform drawn behind the hero copy, three equal-weight hero buttons and an article layout whose title, metadata and body sat on different left edges with a large dead gap beneath the header.

This iteration keeps the content, routes, translations, EM. identity, waveform, cobalt accent and every behavioural guarantee, and changes the presentation:

- One surface per theme, hairline structure and a consistent label-rail grid across all homepage sections, About, case studies and articles.
- A compact hero: current position, name and role, one primary action, quiet secondary links; the waveform in its own column or band.
- Project rows that quote each case study's problem statement verbatim, so the index shows the engineering question rather than only a summary.
- A reading layout shared by case studies and articles: contents rail with the current section marked, aligned metadata, flat code panels with language labels and a copy action.
- A link-list contact block and a structured footer (site links, professional links, CV).
- Scroll-linked section scaling and the circuit parallax were removed; reveal motion is shorter. Inter weights used above the fold are preloaded, which removed homepage and case-study layout shift.

No dependencies were added. Existing articles and case-study Markdown are unchanged. `tests/browser/reading.spec.ts` covers the new reading features; `redesign.spec.ts` and `home-motion.spec.ts` now assert the waveform never overlaps the hero copy and that sections keep their natural size while scrolling.

## Earlier iteration

The initial audit found an Astro static site with locally hosted Inter, reusable bilingual content, semantic routes, keyboard controls and a light/dark theme. The visual weaknesses were accumulated, conflicting homepage CSS, repeated rounded cards, weak differentiation between content types and a pinned expertise stack that prolonged mobile scrolling. The stack also required scroll geometry calculations and resize handling.

The redesign keeps Astro, all content collections, SEO, translations, resume and social destinations, and GitHub Pages configuration. It adds no dependencies. `engineering.css` supplies shared tokens, editorial project rows, restrained cobalt accents, responsive typography, a timeline and coherent route styling. Superseded homepage CSS was removed from `global.css`.

`CircuitField.astro` is an abstract SVG decoration, not a claimed production topology. Short CSS dash animations travel intermittently on three paths. Hover highlights nodes without pointer tracking. Supported browsers add a small CSS scroll-linked translation. IntersectionObserver pauses signals offscreen; hidden tabs pause them too. Reduced motion disables signals and reveals; content is available without JavaScript. `environment.ts` cleans up observers and listeners on Astro navigation.

Expertise content now follows the technology strip and remains available in full with native scrolling. The old stack synchronization export remains compatible with navigation code. Browser assertions tied to pinned cards, identical card heights and a fixed initial viewport composition were replaced with responsive, accessibility, content and animation lifecycle coverage in `redesign.spec.ts`.

Run `npm run verify` for content, type, build and generated-site checks, then `npm run test:browser` for Chromium checks. Publication remains the repository's existing GitHub Pages workflow; no alternate hosting was introduced.
