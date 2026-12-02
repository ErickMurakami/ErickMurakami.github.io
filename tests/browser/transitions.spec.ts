import { test, expect, type Page } from "@playwright/test";

const idle = async (page: Page) => {
  await expect(page.locator("html")).not.toHaveClass(/theme-switching/);
  await expect(page.locator("html")).not.toHaveAttribute("data-lang-switch", /.*/);
};
const errors = (page: Page) => {
  const list: string[] = [];
  page.on("pageerror", (e) => list.push(e.message));
  page.on("console", (m) => m.type() === "error" && list.push(m.text()));
  return list;
};

test("theme toggle runs a radial view transition and persists", async ({ page }) => {
  const errs = errors(page);
  await page.goto("/");
  await page.evaluate(() => {
    (window as any).__vt = 0;
    const orig = document.startViewTransition.bind(document);
    document.startViewTransition = ((cb: any) => { (window as any).__vt++; return orig(cb); }) as any;
  });
  const before = await page.locator("html").getAttribute("data-theme");
  await page.locator(".theme").click();
  await expect(page.locator("html")).toHaveClass(/theme-switching/);
  await expect(page.locator("html")).toHaveAttribute("data-theme-direction", /on|off/);
  await idle(page);
  expect(await page.evaluate(() => (window as any).__vt)).toBe(1);
  const after = await page.locator("html").getAttribute("data-theme");
  expect(after).not.toBe(before);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", after!);
  expect(errs).toEqual([]);
});

test("theme toggle is instant under reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const before = await page.locator("html").getAttribute("data-theme");
  await page.locator(".theme").click();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", before!);
  await expect(page.locator("html")).not.toHaveClass(/theme-switching/);
});

test("rapid theme toggling ends consistent with no leftovers", async ({ page }) => {
  const errs = errors(page);
  await page.goto("/");
  const start = await page.locator("html").getAttribute("data-theme");
  for (let i = 0; i < 5; i++) await page.locator(".theme").click({ force: true, noWaitAfter: true }).catch(() => {});
  await idle(page);
  const now = await page.locator("html").getAttribute("data-theme");
  const stored = await page.evaluate(() => localStorage.getItem("theme"));
  expect(stored ?? "dark").toBe(now);
  expect(["dark", "light"]).toContain(now);
  expect(start === "dark" || start === "light").toBeTruthy();
  expect(errs).toEqual([]);
});

test("page navigation: header persists, content transitions, history works", async ({ page }) => {
  const errs = errors(page);
  await page.goto("/");
  await page.evaluate(() => ((window as any).__same = true));
  const header = await page.locator(".header").evaluate((el) => getComputedStyle(el).viewTransitionName);
  expect(header).toBe("site-header");
  await page.locator('.primary-nav a[href="/about/"]').first().click();
  await expect(page).toHaveURL(/\/about\/$/);
  expect(await page.evaluate(() => (window as any).__same)).toBe(true); // same document: client routed
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await page.goForward();
  await expect(page).toHaveURL(/\/about\/$/);
  const [out, inn] = await page.evaluate(() => {
    const rule = (sel: string) => [...document.styleSheets].flatMap((s) => [...s.cssRules]).map((r) => r.cssText).find((t) => t.startsWith(sel)) ?? "";
    return [rule("::view-transition-old(page-content)"), rule("::view-transition-new(page-content)")];
  });
  expect(out).toMatch(/0\.14s/);
  expect(inn).toMatch(/0\.22s/);
  expect(errs).toEqual([]);
});

test("language switch tags text, keeps scroll and cleans up", async ({ page }) => {
  const errs = errors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.evaluate(() => scrollTo({ top: 160, behavior: "instant" }));
  const y = await page.evaluate(() => scrollY);
  // Mouse click: locator.click() would scroll the sticky control into view first.
  const box = (await page.locator(".language-toggle").boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator("html")).toHaveAttribute("data-lang-switch", "");
  await expect(page).toHaveURL(/\/pt\/$/);
  await idle(page);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(y, 0);
  expect(await page.locator("[style*='view-transition-name']").count()).toBe(0);
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/pt\/$/);
  expect(errs).toEqual([]);
});

test("language switch is skipped under reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.locator(".language-toggle").click();
  await expect(page).toHaveURL(/\/pt\/$/);
  await expect(page.locator("html")).not.toHaveAttribute("data-lang-switch", /.*/);
});

test("theme, language and page transitions coexist; animations survive", async ({ page }) => {
  const errs = errors(page);
  await page.goto("/");
  await page.locator(".theme").click();
  await idle(page);
  await page.locator(".language-toggle").click();
  await expect(page).toHaveURL(/\/pt\/$/);
  await idle(page);
  await page.locator('.primary-nav a[href="/pt/about/"]').first().click();
  await expect(page).toHaveURL(/\/pt\/about\/$/);
  await page.locator(".language-toggle").click();
  await expect(page).toHaveURL(/\/about\/$/);
  await idle(page);
  await page.locator(".language-toggle").click();
  await page.locator(".language-toggle").click({ force: true }).catch(() => {});
  await idle(page);
  await expect(page.locator("html")).toHaveAttribute("data-theme", /dark|light/);
  expect(await page.locator("[style*='view-transition-name']").count()).toBe(0);
  expect(errs).toEqual([]);
});
