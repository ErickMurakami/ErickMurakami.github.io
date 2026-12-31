# Erick Murakami · Backend Engineering

A static, evidence-based engineering portfolio built with Astro, strict TypeScript, Tailwind CSS (preflight only) and Markdown Content Collections. The visual system keeps the original Econolyze-derived palette: warm paper or near-black, slate ink, muted cobalt, Inter for text, a monospaced voice for metadata, and the cobalt dot in the EM. mark.

## Run locally

Use **Node >=22.23.4** (`.node-version` specifies the minimum), then:

```sh
npm ci
npm run dev
```

Open the Local URL printed by Astro (normally `http://localhost:4321`). No GitHub token or live API access is needed. `npm run build` writes static files to `dist/`; `npm run preview` serves that build.

```sh
npm run verify                 # sync/blog tests, content checks, types, build, static links
npx playwright install chromium
npm run test:browser           # responsive, axe, keyboard, theme, no-JS checks
```

Linux CI uses Ubuntu 24.04's preinstalled Chromium system libraries and downloads the locked browser with `npx playwright install chromium`. This avoids fetching optional font packages from Ubuntu mirrors during validation. Dependency versions are locked; Inter fonts are self-hosted. Runtime JavaScript handles theme behaviour, section navigation, scroll reveals, image enlargement, the compact sticky project heading, the contents rail on case studies and articles, and code-block copy buttons; there is no React hydration, backend or external font request. Page views are measured with Umami Analytics, loaded from `cloud.umami.is` in `src/layouts/Layout.astro`.

## Navigation and reading

Each language has one main page with Projects, About and Contact sections. Case studies keep dedicated URLs alongside two localized error pages. The Blog menu, listing and article routes appear only when there are published articles in that language. A project title and return link stay in the sticky header, with a smaller title after scrolling. Reduced-motion preferences disable the size transition. Technology logos are served locally from Devicon v2.17.0; the upstream license is included in `public/technologies/LICENSE.txt`.

Case studies start with the project's README and business context, then explain verified implementation details and limits. If a future project has no README, use its actual source and technical context and state the documentation gap.

The homepage opens with the name at poster scale over the waveform, which runs behind the copy as a faint texture; a lava-lamp flow in the page colours drifts inside the letters, and as the hero scrolls away the two name lines part sideways and fade. Below, engineering focus, projects, writing, professional background and contact are numbered chapters on their own surfaces (charcoal, slate, deep grey and grey, with contact as an indigo chapter), separated by tone rather than rules. The default scroll effect is a "camera roll": an incoming chapter grows from 94% while the outgoing one shrinks and each chapter tilts into place, combined with a curtain reveal that uncovers it top-down (`data-scroll-effect`, `data-reveal`; `src/scripts/home-motion.ts`). While a chapter is read its title compacts into a sticky bar beneath the header (`src/scripts/chapters.ts`), revealing an existing descriptor and a shortcut link; the bar is hidden from assistive technology and out of the document flow. Starting a scroll pulses the waveform briefly. All motion pauses offscreen and stays static with reduced motion. The waveform DOM and animation times persist across English/Portuguese switches, with reserved text space keeping the hero's size stable. Groq and Spotify technology labels use local SVGs, with sources and licensing recorded in `public/technologies/SOURCES.md`.

Project rows are a tracklist: a cobalt numeral, title and focus, the case study's real reading time, the opening sentence of its own "Problem" section as a pull quote (quoted verbatim at build time by `src/lib/case-study.ts`), stack and links. Hovering or focusing an interactive element reveals the same lava flow (button fills, link and title glyphs; icon controls drift through its colours) and fades out when the pointer or focus leaves. The header floats transparently over the hero until the page moves, slides one indicator to the chapter being read, gives the EM. mark the lava flow, and shows a reading-progress line along its bottom edge on every page (`src/scripts/header-modes.ts`). The footer is a thin animated echo of the waveform over one line with the mark, sign-off, links (including email) and back to top. Case studies and articles share a reading layout: a numbered contents rail that marks the section being read (a collapsible list on narrow screens), a 72-character prose column, flat code panels labelled with their language and a copy action. Page titles open at poster scale and compact on scroll. Wide tables and code become keyboard-focusable only when they overflow. Inter's regular and medium weights are preloaded to avoid heading reflow on font swap.

Normal homepage section clicks scroll without adding a fragment to the URL. Native anchors remain available without JavaScript. All devices use native browser cursors. The whole project card opens its case study; GitHub links remain independent. Borderless language and theme controls retain 44px hit areas and keyboard focus outlines. The light/dark toggle persists across navigation and refresh, with distinct sun and moon icons.

To preview every homepage section locally, run `npm run preview:content`, then `npm run dev`. This creates clearly labelled mock articles, certifications and courses in both languages. The generated Markdown files are ignored by Git and marked `localOnly: true`, so production builds omit them. `npm run preview:content:clear` removes only unchanged generated fixtures.

The technology strip reserves the same space for its heading in both languages and keeps technology names together, so switching between English and Portuguese preserves logo sizes and item positions.

## Languages

English is served at `/`; Brazilian Portuguese is served at `/pt/`. The language control shows one destination flag: the United Kingdom on Portuguese pages, or Brazil on English pages. Clicking it changes language and swaps the flag, preserving the equivalent route, including project case studies and Home sections. Flags are local SVG assets from flag-icons v7.5.0 with their upstream license included. Each page declares its language, canonical URL and alternate-language links. The sitemap includes both language trees. Portuguese writing lives in `src/content/projects-pt/` and `src/content/notes-pt/`; schemas are shared and validation checks case-study parity and identical source evidence. Articles can be published independently in Portuguese or English. Use the same filename in both collections if you later add a translation.

The Home primary resume download follows the current language. The Contact section offers both original PDFs.

## Content and evidence

- `src/content/projects/*.md`: curated case studies. Required frontmatter: `title`, `repo`, `description`, `focus`, `stack`, `order`.
- `src/content/notes/*.md`: genuine technical writing. Required frontmatter: `title`, `description`, `date` (ISO date) and `category`; optional `draft` controls publication. Portuguese articles go in `src/content/notes-pt/`. Published files become `/blog/<filename>/` or `/pt/blog/<filename>/`. Drafts are excluded from navigation, pages and the sitemap. See [how to write and publish an article](docs/writing.md).
- `research/projects.json`: public API metadata and inspected source revisions.
- `research/selection.md`: selection rationale and missing information.
- `research/design-system.md`: audit of the original Econolyze implementation.
- `data/github-projects.json`: validated, generated repository metadata only.

The five curated projects are Econolyze (reactive financial workflows), Logistic (domain transitions and after-commit events), Quarkus Rate Limiter (Redis/Lua window algorithms), Schema per Tenant (JWT-selected PostgreSQL schemas) and RoastMyTaste (Spotify OAuth2 and structured multilingual AI). Claims link to inspected source revisions. Code-level diagrams deliberately show only implemented boundaries. Backend test files were reviewed, not executed here; no benchmarks or production deployment claims are made.

RoastMyTaste is available at `/projects/roast-my-taste/` and `/pt/projects/roast-my-taste/`. Both case studies share three original repository screenshots stored in `public/projects/roast-my-taste/`, copied unchanged from revision `917bcfc` and checked against their Git blob hashes. Images have localized alternative text and captions, explicit dimensions and lazy loading. Content images open in a modal over the current page, without navigation or history changes; outside click, Escape and a close button dismiss it, restoring focus and scroll position. Image dragging is disabled across the site. Without JavaScript the images stay visible. Its publication approval and GitHub `portfolio` topic were already present when the case study was added.

LinkedIn and both original resume PDFs were supplied by the owner on 2026-11-06. The files are served from `public/resume/`, with English and Portuguese downloads. No additional employment or performance claims have been added to the site.

## Add a repository

For an automatic basic listing, make the repository public, owned, non-fork and non-archived; approve its name in `data/publication.json`; add GitHub topic `portfolio`; run `npm run sync`. The weekly/manual workflow can persist the snapshot. Curated studies remain available independently of the metadata snapshot; matching repositories are excluded from the additional-project listing to avoid duplicate cards.

For a substantial case study, review the actual code, write Markdown in `src/content/projects`, add pinned evidence and public research metadata, then run validation. Automation never writes technical explanations or overwrites curated content. See [synchronization details](docs/synchronization.md), including failure and removal behavior.

## GitHub Pages delivery

The owner authorized the first public release and making only this repository public on 2026-11-06. The validation workflow builds and checks the site; it does not deploy. Validation and Pages builds pin Ubuntu 24.04 to keep browser dependencies on a fixed runner release. The Pages workflow has **only `workflow_dispatch`** and requires repository variable **`ENABLE_PAGES_DEPLOYMENT=true`**. Without that explicit opt-in, its jobs are skipped, even when manually triggered. The metadata workflow does not deploy.

For the authorized first release and future updates:

1. Push the reviewed commits to GitHub yourself.
2. In Settings → Pages, select **GitHub Actions** as the build/deployment source. Ensure Pages is available for the repository's chosen visibility; keep it private during development. GitHub's free public Pages option requires an intentionally public source repository.
3. Configure the `github-pages` environment with any desired required reviewers.
4. Add repository Actions variable `ENABLE_PAGES_DEPLOYMENT` with exact value `true`.
5. Manually run **Publish portfolio** from `main`. It verifies and builds before uploading `dist/` and deploying.
6. Confirm the resulting URL is `https://erickmurakami.github.io/`. There is no repository-name base path for this user site.

To prevent future releases, remove/set the variable to `false`. This does not take down a version already published; unpublishing is a separate intentional GitHub Pages setting.

Canonical URLs, Open Graph PNGs, robots.txt, sitemap.xml and `.nojekyll` are included. The Open Graph images are rendered from HTML with the site's Inter font by `node scripts/generate-social-images.mjs`; rerun it when the name, role or current position changes. There are no secrets in the static build. See [verification report](docs/verification.md) for measured results and limits.

Custom domain preparation: see [the manual migration guide](docs/domain-migration.md).
The default origin remains GitHub Pages. No domain cutover is automatic.

Navigation and home listing limits: [navigation guide](docs/navigation.md).
To add a verified certification: [certifications guide](docs/certifications.md). The section stays hidden until a credential is published.

Education and courses from the supplied resumes: [content guide](docs/education.md).

About now brings together resume-backed professional experience, education and certifications. See [content evidence and remaining gaps](docs/about.md). The header About link always opens the full profile; the home keeps backward-compatible anchors and expandable position details.

Technical education and manually approved professional training are documented in [the education guide](docs/education.md). Empty training sections stay hidden.
