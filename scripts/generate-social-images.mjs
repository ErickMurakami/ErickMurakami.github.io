// Renders the Open Graph images (public/social.png, public/social-pt.png) from
// HTML with the site's own Inter font, so previews match the portfolio design.
// Usage: node scripts/generate-social-images.mjs   (requires Playwright Chromium)
import { chromium } from "@playwright/test";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const font = (weight) =>
  pathToFileURL(resolve(`node_modules/@fontsource/inter/files/inter-latin-${weight}-normal.woff2`)).href;

const bars = Array.from({ length: 64 }, (_, i) => {
  const envelope = 0.2 + 0.8 * Math.exp(-Math.pow((i / 63 - 0.6) / 0.24, 2));
  const rhythm = 0.42 + 0.58 * Math.pow(Math.sin(i * 0.71 + 0.3), 2);
  return Math.max(6, 120 * envelope * rhythm);
});

const card = ({ lang, role, now }) => `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><style>
  @font-face { font-family: Inter; font-weight: 500; src: url(${font(500)}) format("woff2"); }
  @font-face { font-family: Inter; font-weight: 600; src: url(${font(600)}) format("woff2"); }
  @font-face { font-family: Inter; font-weight: 700; src: url(${font(700)}) format("woff2"); }
  * { margin: 0; box-sizing: border-box; }
  body { width: 1200px; height: 630px; overflow: hidden; background: #0d0f14; color: #fff6e5; font-family: Inter, sans-serif; position: relative; }
  .mark { position: absolute; left: 72px; top: 60px; font-size: 30px; font-weight: 700; letter-spacing: -.07em; }
  .mark span, .dot { color: #315fe9; }
  .now { position: absolute; right: 72px; top: 68px; font: 18px/1 ui-monospace, "DejaVu Sans Mono", monospace; color: #bcbcca; }
  .now b { color: #fff6e5; font-weight: 400; }
  .wave { position: absolute; left: 72px; right: 72px; top: 150px; height: 130px; display: flex; align-items: center; gap: 7px; opacity: .55; }
  .wave i { flex: 1; border-radius: 2px; background: #68748b; }
  .wave i:nth-child(n+30):nth-child(-n+44) { background: #3d6cf0; }
  .name { position: absolute; left: 66px; top: 268px; font-size: 128px; font-weight: 600; line-height: .86; letter-spacing: -.07em;
    background: radial-gradient(circle at 70% 30%, #7f9cff 0 18%, transparent 42%), radial-gradient(circle at 20% 80%, #aab6d4 0 16%, transparent 40%), #fff6e5;
    -webkit-background-clip: text; background-clip: text; color: transparent; }
  .name span { display: block; }
  .name span + span { margin-left: 64px; }
  .role { position: absolute; left: 72px; bottom: 60px; font-size: 34px; font-weight: 500; letter-spacing: -.03em; color: #bcbcca; }
  .url { position: absolute; right: 72px; bottom: 66px; font: 18px/1 ui-monospace, "DejaVu Sans Mono", monospace; color: #9aa9c6; }
</style></head><body>
  <div class="mark">EM<span>.</span></div>
  <div class="now">${now}</div>
  <div class="wave">${bars.map((h) => `<i style="height:${h.toFixed(1)}px"></i>`).join("")}</div>
  <div class="name"><span>Erick</span><span>Murakami</span></div>
  <div class="role">${role}<span class="dot">.</span></div>
  <div class="url">erickmurakami.github.io</div>
</body></html>`;

// Current position mirrors src/data/experience.ts; update both together.
const images = [
  { file: "public/social.png", lang: "en-GB", role: "Backend Software Engineer", now: "Java Backend Developer · <b>Genesys Software</b>" },
  { file: "public/social-pt.png", lang: "pt-BR", role: "Engenheiro de Software Back-end", now: "Desenvolvedor Backend Java · <b>Genesys Software</b>" },
];

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  for (const image of images) {
    await page.setContent(card(image), { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: image.file, type: "png" });
    console.log(`wrote ${image.file}`);
  }
} finally {
  await browser.close();
}
