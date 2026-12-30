import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import { readingTime } from "../../src/lib/reading-time.mjs";

const slug = "shared-schema-vs-schema-per-tenant";
for (const locale of ["en", "pt"] as const) {
  const home = locale === "pt" ? "/pt/" : "/";
  const other = locale === "pt" ? "/" : "/pt/";
  test(`${locale}: published article, diagrams, metadata and translated navigation`, async ({ page, request }) => {
    await page.goto(home);
    await expect(page.locator('.primary-nav a[href$="#blog"]')).toBeVisible();
    // The home page only previews the newest articles, so older ones are reached through the full listing.
    await page.locator(`#blog a.text-link[href="${home}blog/"]`).click();
    await expect(page).toHaveURL(`${home}blog/`);
    await page.locator(`.listing-page a[href="${home}blog/${slug}/"]`).click();
    await expect(page).toHaveURL(`${home}blog/${slug}/`);
    const minutes = readingTime(readFileSync(`src/content/${locale === "pt" ? "notes-pt" : "notes"}/${slug}.md`, "utf8")).minutes;
    await expect(page.locator('.reading-time')).toHaveText(`· ${minutes} ${locale === 'pt' ? 'min de leitura' : 'min read'}`);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", new RegExp(`/articles/schema-per-tenant/social-card-${locale}\\.png$`));
    await expect(page.locator(".language-toggle")).toHaveAttribute("href", `${other}blog/${slug}/`);
    expect((await request.get("/sitemap.xml")).ok()).toBeTruthy();
    expect(await (await request.get("/sitemap.xml")).text()).toContain(`${home}blog/${slug}/`);
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const theme of ["dark", "light"]) {
        await page.evaluate(value => document.documentElement.classList.toggle("dark", value === "dark"), theme);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        const images = page.locator(".note img");
        await expect(images).toHaveCount(4);
        for (const image of await images.all()) {
          await image.scrollIntoViewIfNeeded();
          await expect(image).toBeVisible();
          await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
        }
        expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
      }
    }
    await page.locator(".language-toggle").click();
    await expect(page).toHaveURL(`${other}blog/${slug}/`);
    await expect(page.locator(".note img")).toHaveCount(4);
  });

  test(`${locale}: native cursors and enlarged diagrams preserve focus and scroll across transitions`, async ({ page }) => {
    await page.goto(`${home}blog/${slug}/`);
    await expect(page.locator("body")).not.toHaveCSS("cursor", "none");
    expect(await page.locator("body").evaluate(el => getComputedStyle(el).cursor)).not.toMatch(/url\(/);
    const diagram = page.locator(".article-diagram").first();
    await expect(diagram).toHaveCSS("cursor", "pointer");
    await diagram.scrollIntoViewIfNeeded();
    await diagram.focus();
    await page.evaluate(async () => {
      await document.fonts.ready;
      // Let the existing compact-header transition and scroll anchoring settle.
      let previous = "";
      let stableFrames = 0;
      while (stableFrames < 5) {
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        const current = `${scrollY}:${document.querySelector(".header")?.getBoundingClientRect().height}`;
        stableFrames = current === previous ? stableFrames + 1 : 0;
        previous = current;
      }
    });
    const y = await page.evaluate(() => scrollY);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByRole("dialog").locator("img")).toHaveAttribute("src", /architecture-comparison.svg$/);
    await expect(page.getByRole("dialog").getByRole("button")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).not.toBeVisible();
    await expect(diagram).toBeFocused();
    expect(Math.abs(await page.evaluate(() => scrollY) - y)).toBeLessThan(3);
    expect(await page.locator("body").evaluate(el => el.style.overflow)).toBe("");
    await diagram.click();
    await page.getByRole("dialog").getByRole("button").click();
    await page.locator(".case-back").click();
    await expect(page).toHaveURL(`${home}blog/`);
    await page.locator(`.post-list a[href="${home}blog/${slug}/"]`).click();
    await expect(page).toHaveURL(`${home}blog/${slug}/`);
    await page.locator(".article-diagram").first().click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
  });
}

test("diagram enlargement has a native link fallback without JavaScript", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(`/blog/${slug}/`);
  await page.locator(".article-diagram").first().click();
  await expect(page).toHaveURL(/architecture-comparison.svg$/);
  await context.close();
});
