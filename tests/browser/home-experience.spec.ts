import { test, expect } from "@playwright/test";

for (const prefix of ["", "/pt"]) {
  test(`home section navigation keeps URLs clean and survives language switching ${prefix || "en"}`, async ({ page }) => {
    await page.goto(`${prefix}/`);
    for (const section of ["projects", "contact"]) {
      await page.locator(`.primary-nav a[href="${prefix}/#${section}"]`).click();
      await expect(page).toHaveURL(`${prefix}/`);
      await expect(page.locator(`#${section} h2`).first()).toBeInViewport();
      await expect(page.locator(`.primary-nav a[href="${prefix}/#${section}"]`)).toHaveAttribute("aria-current", "location");
    }
    const toggle = (await page.locator('.language-toggle').boundingBox())!;
    await page.mouse.click(toggle.x + toggle.width / 2, toggle.y + toggle.height / 2);
    await expect(page).toHaveURL(prefix ? "/" : "/pt/");
    await expect(page.locator('#contact h2')).toBeInViewport();
  });
}

test("light mode stays selected after refresh, language switches and project navigation", async ({ page }) => {
  await page.addInitScript(() => { if (!localStorage.getItem('theme')) localStorage.setItem('theme', 'light'); });
  await page.goto('/');
  const light = async () => {
    await expect(page.locator('html')).not.toHaveClass(/dark/);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(245, 241, 232)');
    await expect(page.locator('.theme-icon-moon')).toBeVisible();
  };
  await light();
  await page.reload();
  await light();
  await page.locator('.language-toggle').click();
  await light();
  await page.locator('[data-project="RoastMyTaste"] .project-title-link').click();
  await expect(page).toHaveURL('/pt/projects/roast-my-taste/');
  await light();
  await page.locator('.theme').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(13, 15, 20)');
  await expect(page.locator('.theme-icon-sun')).toBeVisible();
  await page.locator('.theme').click();
  await light();
});

for (const route of ['/', '/projects/', '/pt/projects/']) {
  test(`project cards use native pointers and preserve navigation ${route}`, async ({ page }) => {
    await page.goto(route);
    const card = page.locator('[data-project="RoastMyTaste"]');
    await card.scrollIntoViewIfNeeded();
    await expect(card).toHaveCSS('opacity', '1');
    await expect(page.locator('[data-drift-cursor]')).toHaveCount(0);
    await expect(card.locator('.project-title-link')).toHaveCSS('cursor', 'pointer');
    await expect(card.locator('a[target="_blank"]').first()).toHaveCSS('cursor', 'pointer');
    await page.mouse.wheel(0, 30);
    await expect(page.locator('body')).not.toHaveCSS('cursor', 'none');
    await card.locator('.project-title-link').click();
    await expect(page).toHaveURL(`${route.startsWith('/pt/') ? '/pt' : ''}/projects/roast-my-taste/`);
  });
}

test("waveform slightly accentuates on scroll, settles, and respects reduced motion", async ({ page }) => {
  await page.goto('/');
  const wave = page.locator('.circuit-wave');
  const scale = () => wave.evaluate(el => new DOMMatrixReadOnly(getComputedStyle(el).transform).m22);
  await page.mouse.move(1000, 350);
  await page.mouse.wheel(0, 120);
  await expect.poll(scale).toBeGreaterThan(1.005);
  expect(await scale()).toBeLessThanOrEqual(1.15);
  await expect.poll(scale).toBeCloseTo(1, 2);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.mouse.wheel(0, -60);
  await expect(wave).toHaveCSS('transform', 'none');
});

test("scroll reveals finish with readable content and respect a changed motion preference", async ({ page }) => {
  await page.goto('/');
  const card = page.locator('[data-project="RoastMyTaste"]');
  await expect(card).toHaveCSS('opacity', '0');
  await card.scrollIntoViewIfNeeded();
  await expect(card).toHaveCSS('opacity', '1');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const entry of await page.locator('.reveal').all()) await expect(entry).toHaveCSS('opacity', '1');
});
