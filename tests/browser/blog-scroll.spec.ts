import { test, expect } from '@playwright/test';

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
