import { test, expect, type Page } from '@playwright/test';

const article = '/blog/shared-schema-vs-schema-per-tenant/';

for (const prefix of ['', '/pt']) {
  for (const width of [390, 1440]) {
    for (const theme of ['dark', 'light']) {
      test(`article header settles without scroll feedback: ${prefix || 'en'} ${width}px ${theme}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.addInitScript(value => localStorage.setItem('theme', value), theme);
        await page.goto(`${prefix}/blog/shared-schema-vs-schema-per-tenant/`);
        await page.evaluate(() => document.fonts.ready);
        await expect(page.locator('.header')).toHaveCSS('position', 'sticky');
        for (const target of [70, 1400, 0]) {
          const result = await page.evaluate(async target => {
            const header = document.querySelector<HTMLElement>('.header')!;
            const states: boolean[] = [];
            const frames: { y: number; height: number }[] = [];
            const observer = new MutationObserver(() => states.push(header.classList.contains('is-compact')));
            observer.observe(header, { attributes: true, attributeFilter: ['class'] });
            scrollTo({ top: target, behavior: 'instant' });
            // Observe through and beyond the 220ms size transition. The regression
            // previously toggled the class dozens of times without further input.
            for (let i = 0; i < 60; i++) {
              await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
              frames.push({ y: scrollY, height: header.getBoundingClientRect().height });
            }
            observer.disconnect();
            return { states, frames, compact: header.classList.contains('is-compact') };
          }, target);
          expect(result.states.length).toBeLessThanOrEqual(1);
          expect(result.compact).toBe(target > 64);
          expect(result.frames.every(frame => Math.abs(frame.y - target) <= 1)).toBe(true);
          const settled = result.frames.slice(-10).map(frame => frame.height);
          expect(Math.max(...settled) - Math.min(...settled)).toBeLessThan(1);
          await expect(page.locator('.note')).toBeVisible();
          expect(await page.locator('.note').evaluate(el => getComputedStyle(el).transform)).toBe('none');
        }
      });
    }
  }
}

// Document position of the content, sampled on every frame while the title bar shrinks and grows back.
async function contentDrift(page: Page, selector: string) {
  return page.evaluate(async (selector) => {
    const content = document.querySelector<HTMLElement>(selector)!;
    const bar = document.querySelector<HTMLElement>("[data-listing-bar]") ?? document.querySelector<HTMLElement>(".header")!;
    const start = content.getBoundingClientRect().top + scrollY;
    const heights: number[] = [];
    let drift = 0;
    for (const y of [80, 160, 0]) {
      scrollTo({ top: y, behavior: "instant" });
      for (let i = 0; i < 40; i++) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        drift = Math.max(drift, Math.abs(content.getBoundingClientRect().top + scrollY - start));
        heights.push(bar.getBoundingClientRect().height);
      }
    }
    return { drift, shrunkBy: Math.max(...heights) - Math.min(...heights) };
  }, selector);
}

for (const width of [390, 1440]) {
  test(`content stays still while the title bar shrinks at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const [route, selector] of [
      [article, ".note"],
      [`/pt${article}`, ".note"],
      ["/projects/econolyze/", "main > *"],
      ["/blog/", ".listing-page"],
    ]) {
      await page.goto(route);
      await page.evaluate(() => document.fonts.ready);
      const { drift, shrunkBy } = await contentDrift(page, selector);
      expect(shrunkBy, route).toBeGreaterThan(20);
      expect(drift, route).toBeLessThan(1);
    }
  });

  test(`contents links land just below the compact title at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(article);
    const hash = await page.locator("[data-toc] a").nth(3).getAttribute("href");
    for (const direct of [false, true]) {
      if (direct) {
        await page.goto("/");
        await page.goto(article + hash);
      } else await page.evaluate((hash) => { location.hash = hash; }, hash!);
      await expect
        .poll(() =>
          page.evaluate((id) => {
            const gap = document.getElementById(id)!.getBoundingClientRect().top - document.querySelector(".header")!.getBoundingClientRect().bottom;
            return gap >= 0 && gap <= 40;
          }, decodeURIComponent(hash!.slice(1))),
        )
        .toBe(true);
    }
  });
}

test("a malformed section link does not break the page", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${article}#%`);
  await page.locator(".theme").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(errors).toEqual([]);
});

test("the phone menu folds away while reading and returns at the top", async ({ page }) => {
  for (const [width, folds] of [[390, true], [1440, false]] as const) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(article);
    const menu = page.locator(".primary-nav a").first();
    await expect(menu).toBeVisible();
    await page.evaluate(() => scrollTo({ top: 900, behavior: "instant" }));
    await expect(menu).toBeVisible({ visible: !folds });
    await expect(page.locator(".case-back")).toBeVisible();
    await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
    await expect(menu).toBeVisible();
  }
});
