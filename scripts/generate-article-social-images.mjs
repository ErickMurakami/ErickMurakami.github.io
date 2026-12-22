// Renders the 1200x630 social card of an article, in every language it exists in.
// Title and category come from the article's frontmatter; the PNG is written to
// the path in its `socialImage` field.
// Usage: npm run social:article -- <slug> [<slug>...]   (requires Playwright Chromium)
import { chromium } from "@playwright/test";
import { mkdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";

const key = '<circle cx="8" cy="15" r="5"/><path d="M12 11 21 2M17 6l3 3M14 9l2 2"/>';
const lock = '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>';
const people = '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M16 4a4 4 0 0 1 0 8M18 14a7 7 0 0 1 4 7"/>';
const book = '<path d="M12 6v15M12 6C10 4 7 3 2 3v15c5 0 8 1 10 3 2-2 5-3 10-3V3c-5 0-8 1-10 3"/>';
const table = '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 4v16"/>';
const schemas = '<rect x="3" y="3" width="7" height="18" rx="2"/><rect x="14" y="3" width="7" height="18" rx="2"/><path d="M3 9h7M14 9h7"/>';

// Optional illustration beside the title: two linked boxes. Without an entry
// here, the title uses the full width of the card.
const motifs = {
  "shared-schema-vs-schema-per-tenant": {
    en: { link: "vs.", boxes: [[table, "Shared Schema", "Rows with a tenant_id"], [schemas, "Schema-per-Tenant", "One schema each"]] },
    pt: { link: "vs.", boxes: [[table, "Shared Schema", "Linhas com tenant_id"], [schemas, "Schema-per-Tenant", "Um schema para cada"]] },
  },
  "delegate-authentication-own-authorisation": {
    en: { link: "sub", boxes: [[key, "OIDC provider", "Who is this?"], [lock, "Your database", "What may they do?"]] },
    pt: { link: "sub", boxes: [[key, "Provedor OIDC", "Quem é?"], [lock, "Seu banco", "O que pode fazer?"]] },
  },
  "growth-through-java-communities": {
    en: { boxes: [[people, "Java Noroeste", "Java User Group"], [book, "Quarkus Club", "Book Club"]] },
    pt: { boxes: [[people, "Java Noroeste", "Grupo de usuários Java"], [book, "Quarkus Club", "Book Club"]] },
  },
};

const escape = (text) => text.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const fonts = (
  await Promise.all(
    [500, 600, 700].map(async (weight) => {
      const file = await readFile(`node_modules/@fontsource/inter/files/inter-latin-${weight}-normal.woff2`, "base64");
      return `@font-face { font-family: Inter; font-weight: ${weight}; src: url(data:font/woff2;base64,${file}) format("woff2"); }`;
    }),
  )
).join("\n");

const box = ([icon, title, text]) => `<div class="box">
  <svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="#8daaff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${icon}</svg>
  <div><b>${escape(title)}</b><span>${escape(text)}</span></div></div>`;

// "Title: subtitle" is set as two levels; hyphenated terms never break across lines.
const heading = (title) => {
  const [main, ...rest] = title.split(": ");
  const html = (text) => escape(text).replace(/\S+-\S+/g, '<span class="term">$&</span>');
  return `<h1>${html(main)}</h1>${rest.length ? `<p>${html(rest.join(": "))}</p>` : ""}`;
};

const card = ({ lang, title, category, motif }) => `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><style>
  ${fonts}
  * { margin: 0; box-sizing: border-box; }
  body { width: 1200px; height: 630px; overflow: hidden; background: #0d0f14; color: #fff6e5; font-family: Inter, sans-serif; position: relative; }
  .mono { font: 20px/1 ui-monospace, "DejaVu Sans Mono", monospace; }
  .mark { position: absolute; left: 72px; top: 60px; font-size: 34px; font-weight: 700; letter-spacing: -.07em; }
  .mark span { color: #315fe9; }
  .category { position: absolute; right: 72px; top: 72px; color: #8daaff; }
  .main { position: absolute; left: 72px; right: 72px; top: 140px; height: 350px; display: flex; align-items: center; gap: 56px; }
  .title { flex: 1; min-width: 0; }
  .term { white-space: nowrap; }
  h1 { font-size: 80px; font-weight: 600; line-height: 1.06; letter-spacing: -.045em; text-wrap: balance; }
  .title p { margin-top: 24px; font-size: 34px; font-weight: 500; line-height: 1.25; letter-spacing: -.02em; color: #bcbcca; text-wrap: balance; }
  .motif { width: 390px; flex: none; }
  .box { display: flex; align-items: center; gap: 20px; height: 126px; padding: 0 24px; border: 1px solid #454c63; border-radius: 8px; background: #191d30; }
  .box b { display: block; font-size: 27px; font-weight: 600; letter-spacing: -.02em; }
  .box span { display: block; margin-top: 8px; font-size: 21px; font-weight: 500; color: #bcbcca; white-space: nowrap; }
  .link { height: 62px; margin-left: 45px; padding-left: 20px; border-left: 3px solid #315fe9; display: flex; align-items: center; color: #8daaff; }
  .author { position: absolute; left: 72px; bottom: 60px; font-size: 28px; font-weight: 500; letter-spacing: -.02em; color: #bcbcca; }
  .url { position: absolute; right: 72px; bottom: 64px; color: #9aa9c6; }
</style></head><body>
  <div class="mark">EM<span>.</span></div>
  <div class="category mono">${escape(category)}</div>
  <div class="main"><div class="title">${heading(title)}</div>${motif ? `<div class="motif">${box(motif.boxes[0])}<div class="link mono">${escape(motif.link ?? "")}</div>${box(motif.boxes[1])}</div>` : ""}</div>
  <div class="author">Erick Murakami</div>
  <div class="url mono">erickmurakami.github.io</div>
</body></html>`;

const slugs = process.argv.slice(2);
if (!slugs.length) throw new Error("Usage: npm run social:article -- <slug> [<slug>...]");

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  for (const slug of slugs) {
    let found = false;
    for (const [locale, lang, folder] of [["en", "en-GB", "notes"], ["pt", "pt-BR", "notes-pt"]]) {
      const source = `src/content/${folder}/${slug}.md`;
      const text = await readFile(source, "utf8").catch(() => null);
      if (text === null) continue;
      found = true;
      const field = (name) =>
        text.split(/^---$/m)[1].match(new RegExp(`^${name}: *(.+)$`, "m"))?.[1].trim().replace(/^"(.*)"$/, "$1");
      const image = field("socialImage");
      if (!image) throw new Error(`Set socialImage in ${source} first`);
      await page.setContent(card({ lang, title: field("title"), category: field("category"), motif: motifs[slug]?.[locale] }));
      await page.evaluate(async () => {
        await document.fonts.ready;
        // Long titles shrink until they fit the space between the header and the footer.
        const block = document.querySelector(".title");
        const title = document.querySelector("h1");
        for (let size = 80; size > 36 && (block.offsetHeight > 350 || title.scrollWidth > title.clientWidth); size -= 2)
          title.style.fontSize = `${size}px`;
      });
      const output = join("public", image);
      await mkdir(dirname(output), { recursive: true });
      await page.screenshot({ path: output, type: "png" });
      console.log(`wrote ${output}`);
    }
    if (!found) throw new Error(`No article named ${slug}`);
  }
} finally {
  await browser.close();
}
